import { Router, Request, Response } from 'express'
import { listNotifications, markNotificationViewed } from '../db/notificationRepository'

const router = Router()

// GET /api/notifications - List persisted notifications from SQLite
router.get('/', (req: Request, res: Response) => {
  const userId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined
  res.status(200).json({
    success: true,
    data: listNotifications(userId)
  })
})

// PATCH /api/notifications/:id/view - Mark a notification as viewed
router.patch('/:id/view', (req: Request, res: Response) => {
  const updated = markNotificationViewed(req.params.id)
  if (!updated) {
    res.status(404).json({ success: false, error: 'Notification not found.' })
    return
  }
  res.status(200).json({ success: true, message: 'Notification marked as viewed.' })
})

export default router
