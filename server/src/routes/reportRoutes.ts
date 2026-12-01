import { Router, Request, Response } from 'express'
import { requireAdmin } from '../middleware/adminAuth'
import {
  formatReportAsCsv,
  formatReportAsPdfBuffer,
  generateReportData,
  ReportFilter,
  ReportValidationError
} from '../services/reportService'

const router = Router()

function parseFilters(query: Request['query']): ReportFilter {
  const filter: ReportFilter = {}
  if (typeof query.startDate === 'string' && query.startDate.trim()) {
    filter.startDate = query.startDate.trim()
  }
  if (typeof query.endDate === 'string' && query.endDate.trim()) {
    filter.endDate = query.endDate.trim()
  }
  if (typeof query.serviceId === 'string' && query.serviceId.trim()) {
    const parsed = Number(query.serviceId.trim())
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new ReportValidationError('serviceId must be a positive integer.')
    }
    filter.serviceId = parsed
  }
  if (typeof query.status === 'string' && query.status.trim() && query.status !== 'all') {
    filter.status = query.status.trim()
  }
  return filter
}

// GET /api/reports/summary - Admin-only report metrics and participation records
router.get('/summary', requireAdmin, (req: Request, res: Response) => {
  try {
    const filters = parseFilters(req.query)
    const report = generateReportData(filters)
    res.status(200).json({
      success: true,
      data: report
    })
  } catch (err) {
    if (err instanceof ReportValidationError) {
      res.status(400).json({ success: false, error: err.message })
      return
    }
    res.status(500).json({ success: false, error: 'Failed to generate report summary.' })
  }
})

// GET /api/reports/export?format=csv|pdf - Admin-only CSV/PDF report download
router.get('/export', requireAdmin, async (req: Request, res: Response) => {
  const format = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'csv'
  if (format !== 'csv' && format !== 'pdf') {
    res.status(400).json({
      success: false,
      error: 'Unsupported export format. Use "csv" or "pdf".'
    })
    return
  }

  try {
    const filters = parseFilters(req.query)
    const report = generateReportData(filters)

    if (format === 'csv') {
      const csvContent = formatReportAsCsv(report)
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="queuesmart-report.csv"')
      res.status(200).send(csvContent)
      return
    }

    const pdfBuffer = await formatReportAsPdfBuffer(report)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="queuesmart-report.pdf"')
    res.status(200).send(pdfBuffer)
  } catch (err) {
    if (err instanceof ReportValidationError) {
      res.status(400).json({ success: false, error: err.message })
      return
    }
    res.status(500).json({ success: false, error: 'Failed to export report.' })
  }
})

export default router
