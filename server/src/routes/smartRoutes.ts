import { Router, Request, Response } from 'express'
import { getCampusSmartOverview, getSmartInsights } from '../services/smartService'
import { PriorityLevel } from '../types/queue'

const router = Router()

// GET /api/smart/overview - Campus-wide smart queue summary for User Dashboard
router.get('/overview', (_req: Request, res: Response) => {
  const overview = getCampusSmartOverview()
  res.status(200).json({
    success: true,
    data: overview
  })
})

// GET /api/smart/insights?serviceId=1&priority=medium - Service-specific wait & alternative recommender
router.get('/insights', (req: Request, res: Response) => {
  const rawId = req.query.serviceId
  const serviceId = Number(rawId)
  if (!rawId || !Number.isInteger(serviceId) || serviceId < 1) {
    res.status(400).json({
      success: false,
      error: 'A valid positive integer serviceId query parameter is required.'
    })
    return
  }

  const rawPriority = req.query.priority
  let priority: PriorityLevel | undefined
  if (typeof rawPriority === 'string' && rawPriority.trim()) {
    if (!['low', 'medium', 'high'].includes(rawPriority)) {
      res.status(400).json({
        success: false,
        error: 'priority must be "low", "medium", or "high".'
      })
      return
    }
    priority = rawPriority as PriorityLevel
  }

  const insights = getSmartInsights(serviceId, priority)
  if (!insights) {
    res.status(404).json({
      success: false,
      error: 'Service not found.'
    })
    return
  }

  res.status(200).json({
    success: true,
    data: insights
  })
})

export default router
