import { Router, Request, Response } from 'express'
import { store } from '../data/memoryStore'
import { JoinQueueDTO } from '../types/queue'
import * as queueRepo from '../db/queueRepository'
import { QueueError } from '../db/queueRepository'
import { getServiceById } from '../db/serviceRepository'
import { createNotification } from '../db/notificationRepository'

const router = Router()

const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 }
const MAX_NAME_LENGTH = 100
const MAX_STUDENT_ID_LENGTH = 20
const MAX_NOTES_LENGTH = 200

const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function sendQueueError(res: Response, err: unknown): boolean {
  if (!(err instanceof QueueError)) return false
  const status: Record<QueueError['code'], number> = {
    SERVICE_NOT_FOUND: 404,
    TICKET_NOT_FOUND: 404,
    UNKNOWN_USER: 400,
    SERVICE_CLOSED: 400,
    EMPTY_QUEUE: 400,
    INVALID_REORDER: 400,
    DUPLICATE_ACTIVE_TICKET: 409
  }
  res.status(status[err.code]).json({ success: false, error: err.message })
  return true
}

function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 ? raw : null
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim())
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : null
  }
  return null
}

function dispatchNotification(opts: {
  userId?: string
  ticketId?: string
  serviceName: string
  message: string
  type: 'info' | 'success' | 'warning' | 'alert'
}) {
  const saved = createNotification(opts)
  store.notifications.unshift({
    id: saved.id,
    message: saved.message,
    type: saved.type,
    timestamp: saved.timestamp || nowTime()
  })
  if (store.notifications.length > 20) {
    store.notifications.length = 20
  }
  return saved
}

// GET /api/queue - List all active tickets
router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: queueRepo.listActiveTickets()
  })
})

// GET /api/queue/status/:ticketId - Look up one ticket
router.get('/status/:ticketId', (req: Request, res: Response) => {
  const ticket = queueRepo.getTicket(req.params.ticketId)
  if (!ticket) {
    res.status(404).json({ success: false, error: 'Ticket not found.' })
    return
  }
  res.status(200).json({ success: true, data: ticket })
})

// GET /api/queue/:serviceId - Get queue for specific service
router.get('/:serviceId', (req: Request, res: Response) => {
  const serviceId = Number(req.params.serviceId)
  if (!Number.isInteger(serviceId) || serviceId < 1) {
    res.status(400).json({ success: false, error: 'Service ID must be a positive integer.' })
    return
  }
  const serviceQueue = queueRepo.listQueueForService(serviceId)

  res.status(200).json({
    success: true,
    data: serviceQueue
  })
})

// POST /api/queue/join - Join a service queue
router.post('/join', (req: Request, res: Response) => {
  const { serviceId, userName, studentId, notes, priority }: JoinQueueDTO = req.body ?? {}

  const parsedServiceId = parsePositiveIntId(serviceId)
  const errors: Record<string, string> = {}
  if (serviceId === undefined || serviceId === null || (serviceId as unknown) === '') {
    errors.serviceId = 'Service ID is required.'
  } else if (parsedServiceId === null) {
    errors.serviceId = 'Service ID must be a positive whole number.'
  }

  if (!userName || typeof userName !== 'string' || !userName.trim()) {
    errors.userName = 'Full name is required.'
  } else if (userName.trim().length > MAX_NAME_LENGTH) {
    errors.userName = `Full name must not exceed ${MAX_NAME_LENGTH} characters.`
  }

  if (!studentId || typeof studentId !== 'string' || !studentId.trim()) {
    errors.studentId = 'Student ID is required.'
  } else if (studentId.trim().length > MAX_STUDENT_ID_LENGTH) {
    errors.studentId = `Student ID must not exceed ${MAX_STUDENT_ID_LENGTH} characters.`
  }

  if (!notes || typeof notes !== 'string' || !notes.trim()) {
    errors.notes = 'Reason for visit is required.'
  } else if (notes.trim().length > MAX_NOTES_LENGTH) {
    errors.notes = `Reason for visit must not exceed ${MAX_NOTES_LENGTH} characters.`
  }

  if (priority !== undefined && !(typeof priority === 'string' && Object.hasOwn(PRIORITY_RANK, priority))) {
    errors.priority = 'Priority must be "low", "medium", or "high".'
  }

  if (Object.keys(errors).length > 0) {
    res.status(400).json({ success: false, error: 'Validation failed.', details: errors })
    return
  }

  const targetService = getServiceById(parsedServiceId!)
  if (!targetService) {
    res.status(404).json({ success: false, error: 'Service not found.' })
    return
  }

  const userId = typeof req.body.userId === 'string' && req.body.userId.trim() ? req.body.userId.trim() : undefined

  let newTicket
  try {
    newTicket = queueRepo.joinQueue({
      serviceId: parsedServiceId!,
      userName,
      studentId,
      notes,
      priority,
      userId
    })
  } catch (err) {
    if (sendQueueError(res, err)) return
    if (
      err instanceof Error &&
      (err.message.includes('QueueEntry.queue_id, QueueEntry.user_id') ||
        (err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE')
    ) {
      res.status(409).json({
        success: false,
        error: 'You already have an active ticket in this service queue.'
      })
      return
    }
    throw err
  }

  dispatchNotification({
    userId,
    ticketId: newTicket.id,
    serviceName: newTicket.serviceName,
    message: `You joined queue for ${newTicket.serviceName}! Ticket #${newTicket.id} (Position #${newTicket.position}).`,
    type: 'success'
  })

  res.status(201).json({
    success: true,
    message: 'Successfully joined queue.',
    data: newTicket
  })
})

// POST /api/queue/leave - Leave a queue line
router.post('/leave', (req: Request, res: Response) => {
  const { ticketId } = req.body ?? {}

  if (!ticketId) {
    res.status(400).json({ success: false, error: 'Ticket ID is required.' })
    return
  }

  let removed
  try {
    removed = queueRepo.leaveQueue(String(ticketId))
  } catch (err) {
    if (sendQueueError(res, err)) return
    throw err
  }

  dispatchNotification({
    userId: removed.userId,
    ticketId: removed.id,
    serviceName: removed.serviceName,
    message: `Left queue for ticket #${ticketId}.`,
    type: 'info'
  })

  res.status(200).json({
    success: true,
    message: `Left queue for ticket #${ticketId}.`,
    data: removed
  })
})

// POST /api/queue/remove - Admin removes a ticket with reason
router.post('/remove', (req: Request, res: Response) => {
  const { ticketId, reason } = req.body ?? {}
  if (!ticketId) {
    res.status(400).json({ success: false, error: 'Ticket ID is required.' })
    return
  }

  let removed
  try {
    removed = queueRepo.removeTicket(String(ticketId))
  } catch (err) {
    if (sendQueueError(res, err)) return
    throw err
  }

  const reasonText = typeof reason === 'string' && reason.trim() ? reason.trim() : 'Removed by administrator'
  dispatchNotification({
    userId: removed.userId,
    ticketId: removed.id,
    serviceName: removed.serviceName,
    message: `Ticket #${removed.id} (${removed.userName}) was removed by Admin: ${reasonText}`,
    type: 'alert'
  })

  res.status(200).json({
    success: true,
    message: `Ticket #${removed.id} removed from queue.`,
    data: removed
  })
})

// POST /api/queue/reorder - Admin moves waiting ticket up or down
router.post('/reorder', (req: Request, res: Response) => {
  const { ticketId, direction } = req.body ?? {}
  if (!ticketId || (direction !== 'up' && direction !== 'down')) {
    res.status(400).json({
      success: false,
      error: 'Valid ticketId and direction ("up" or "down") are required.'
    })
    return
  }

  try {
    const updatedQueue = queueRepo.reorderTicket(String(ticketId), direction)
    res.status(200).json({
      success: true,
      message: `Ticket #${ticketId} moved ${direction}.`,
      data: updatedQueue
    })
  } catch (err) {
    if (sendQueueError(res, err)) return
    throw err
  }
})

// POST /api/queue/serve-next - Serve next waiting student
router.post('/serve-next', (req: Request, res: Response) => {
  const { serviceId } = req.body ?? {}
  const sId = parsePositiveIntId(serviceId)
  if (sId === null) {
    res.status(400).json({ success: false, error: 'A valid positive integer serviceId is required.' })
    return
  }

  let result
  try {
    result = queueRepo.serveNext(sId)
  } catch (err) {
    if (sendQueueError(res, err)) return
    throw err
  }

  if (result.serving) {
    dispatchNotification({
      userId: result.serving.userId,
      ticketId: result.serving.id,
      serviceName: result.serving.serviceName,
      message: `Now serving ${result.serving.userName} (Ticket #${result.serving.id})!`,
      type: 'info'
    })

    // Smart notification lead-time check: notify next waiting student when wait <= 15 min or next up (pos <= 2)
    const remaining = queueRepo.listQueueForService(sId).filter((t) => t.status === 'waiting')
    const nextUp = remaining[0]
    if (nextUp && (nextUp.estimatedWait <= 15 || nextUp.position <= 2)) {
      dispatchNotification({
        userId: nextUp.userId,
        ticketId: nextUp.id,
        serviceName: nextUp.serviceName,
        message: `Almost ready! ${nextUp.userName} (Ticket #${nextUp.id}) is next in ${nextUp.serviceName} (~${nextUp.estimatedWait} min).`,
        type: 'warning'
      })
    }

    res.status(200).json({
      success: true,
      message: `Now serving ${result.serving.userName}.`,
      data: result.serving
    })
    return
  }

  res.status(200).json({
    success: true,
    message: 'All tickets for this service completed.',
    data: null
  })
})

export default router
