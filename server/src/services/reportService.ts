import PDFDocument from 'pdfkit'
import { getDb, Db } from '../db/database'

export interface ReportFilter {
  startDate?: string
  endDate?: string
  serviceId?: number
  status?: string
}

export interface ReportSummaryKPIs {
  totalEntries: number
  servedCount: number
  waitingCount: number
  inProgressCount: number
  canceledCount: number
  averageWaitMinutes: number
  completionRate: number
  priorityBreakdown: {
    high: number
    medium: number
    low: number
  }
}

export interface ServiceActivityStat {
  serviceId: number
  serviceName: string
  priority: string
  duration: number
  isOpen: boolean
  totalEntries: number
  servedCount: number
  activeCount: number
  canceledCount: number
  averageWaitMinutes: number
}

export interface UserParticipationRecord {
  ticketId: string
  userId: string | null
  userName: string
  userEmail: string | null
  studentId: string
  serviceId: number
  serviceName: string
  priority: string
  status: string
  estimatedWait: number
  joinTime: string
  notes: string
}

export interface GeneratedReport {
  generatedAt: string
  filters: ReportFilter
  summary: ReportSummaryKPIs
  serviceActivity: ServiceActivityStat[]
  userParticipation: UserParticipationRecord[]
}

const STATUS_MAP: Record<string, string> = {
  waiting: 'waiting',
  in_progress: 'in_progress',
  served: 'served',
  completed: 'served',
  canceled: 'canceled',
  cancelled: 'canceled'
}

export class ReportValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReportValidationError'
  }
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d))
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  )
}

function buildWhereClause(filter: ReportFilter): { sql: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []

  if (filter.startDate) {
    if (!isValidCalendarDate(filter.startDate)) {
      throw new ReportValidationError('startDate must be a valid YYYY-MM-DD calendar date.')
    }
    clauses.push('date(e.join_time) >= date(?)')
    params.push(filter.startDate)
  }

  if (filter.endDate) {
    if (!isValidCalendarDate(filter.endDate)) {
      throw new ReportValidationError('endDate must be a valid YYYY-MM-DD calendar date.')
    }
    clauses.push('date(e.join_time) <= date(?)')
    params.push(filter.endDate)
  }

  if (filter.startDate && filter.endDate && filter.startDate > filter.endDate) {
    throw new ReportValidationError('startDate cannot be later than endDate.')
  }

  if (filter.serviceId !== undefined) {
    if (!Number.isInteger(filter.serviceId) || filter.serviceId < 1) {
      throw new ReportValidationError('serviceId must be a positive integer.')
    }
    clauses.push('e.service_id = ?')
    params.push(filter.serviceId)
  }

  if (filter.status) {
    const statusKey = filter.status.toLowerCase()
    const mapped = Object.hasOwn(STATUS_MAP, statusKey) ? STATUS_MAP[statusKey] : undefined
    if (!mapped) {
      throw new ReportValidationError('status must be one of: waiting, in_progress, served, canceled.')
    }
    clauses.push('e.status = ?')
    params.push(mapped)
  }

  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params
  }
}

export function generateReportData(filter: ReportFilter = {}, db: Db = getDb()): GeneratedReport {
  const { sql, params } = buildWhereClause(filter)

  const participationRows = db
    .prepare(
      `SELECT e.entry_id, e.user_id, e.user_name,
              COALESCE(u.email, up.email) AS user_email,
              e.student_id, e.service_id, s.name AS service_name,
              e.priority, e.status, e.estimated_wait, e.join_time, COALESCE(e.notes, '') AS notes
       FROM QueueEntry e
       JOIN Service s ON s.service_id = e.service_id
       LEFT JOIN UserCredentials u ON u.user_id = e.user_id
       LEFT JOIN UserProfile up ON up.user_id = e.user_id
       ${sql}
       ORDER BY e.join_time DESC, e.rowid DESC`
    )
    .all(...params) as Array<{
    entry_id: string
    user_id: string | null
    user_name: string
    user_email: string | null
    student_id: string
    service_id: number
    service_name: string
    priority: string
    status: string
    estimated_wait: number
    join_time: string
    notes: string
  }>

  const userParticipation: UserParticipationRecord[] = participationRows.map((r) => ({
    ticketId: r.entry_id,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    studentId: r.student_id,
    serviceId: r.service_id,
    serviceName: r.service_name,
    priority: r.priority,
    status: r.status === 'served' ? 'completed' : r.status === 'canceled' ? 'cancelled' : r.status,
    estimatedWait: r.estimated_wait,
    joinTime: r.join_time,
    notes: r.notes
  }))

  const totalEntries = participationRows.length
  const servedCount = participationRows.filter((r) => r.status === 'served').length
  const waitingCount = participationRows.filter((r) => r.status === 'waiting').length
  const inProgressCount = participationRows.filter((r) => r.status === 'in_progress').length
  const canceledCount = participationRows.filter((r) => r.status === 'canceled').length

  const totalWait = participationRows.reduce((sum, r) => sum + (r.estimated_wait || 0), 0)
  const averageWaitMinutes = totalEntries > 0 ? Math.round((totalWait / totalEntries) * 10) / 10 : 0
  const finishedCount = servedCount + canceledCount
  const completionRate = finishedCount > 0 ? Math.round((servedCount / finishedCount) * 100) : 0

  const priorityBreakdown = {
    high: participationRows.filter((r) => r.priority === 'high').length,
    medium: participationRows.filter((r) => r.priority === 'medium').length,
    low: participationRows.filter((r) => r.priority === 'low').length
  }

  const serviceRows = db
    .prepare(
      `SELECT service_id, name, duration, priority, is_open
       FROM Service
       ${filter.serviceId !== undefined ? 'WHERE service_id = ?' : ''}
       ORDER BY service_id ASC`
    )
    .all(...(filter.serviceId !== undefined ? [filter.serviceId] : [])) as Array<{
    service_id: number
    name: string
    duration: number
    priority: string
    is_open: number
  }>

  const serviceActivity: ServiceActivityStat[] = serviceRows.map((svc) => {
    const entries = participationRows.filter((p) => p.service_id === svc.service_id)
    const svcServed = entries.filter((p) => p.status === 'served').length
    const svcActive = entries.filter((p) => p.status === 'waiting' || p.status === 'in_progress').length
    const svcCanceled = entries.filter((p) => p.status === 'canceled').length
    const svcWaitSum = entries.reduce((acc, p) => acc + (p.estimated_wait || 0), 0)
    const avgWait = entries.length > 0 ? Math.round((svcWaitSum / entries.length) * 10) / 10 : 0

    return {
      serviceId: svc.service_id,
      serviceName: svc.name,
      priority: svc.priority,
      duration: svc.duration,
      isOpen: svc.is_open === 1,
      totalEntries: entries.length,
      servedCount: svcServed,
      activeCount: svcActive,
      canceledCount: svcCanceled,
      averageWaitMinutes: avgWait
    }
  })

  return {
    generatedAt: new Date().toISOString(),
    filters: filter,
    summary: {
      totalEntries,
      servedCount,
      waitingCount,
      inProgressCount,
      canceledCount,
      averageWaitMinutes,
      completionRate,
      priorityBreakdown
    },
    serviceActivity,
    userParticipation
  }
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '')
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatReportAsCsv(report: GeneratedReport): string {
  const lines: string[] = []

  lines.push('QueueSmart Queue & Participation Report')
  lines.push(`Generated At,${escapeCsvCell(report.generatedAt)}`)
  lines.push(
    `Summary KPIs,Total Tickets: ${report.summary.totalEntries},Served: ${report.summary.servedCount},Waiting: ${report.summary.waitingCount},In Progress: ${report.summary.inProgressCount},Cancelled: ${report.summary.canceledCount},Avg Wait (min): ${report.summary.averageWaitMinutes},Completion Rate (%): ${report.summary.completionRate}`
  )
  lines.push('')

  lines.push('SERVICE ACTIVITY SUMMARY')
  lines.push('Service ID,Service Name,Status,Duration (min),Priority,Total Tickets,Served,Active,Cancelled,Avg Wait (min)')
  for (const s of report.serviceActivity) {
    lines.push(
      [
        s.serviceId,
        escapeCsvCell(s.serviceName),
        s.isOpen ? 'Open' : 'Closed',
        s.duration,
        s.priority.toUpperCase(),
        s.totalEntries,
        s.servedCount,
        s.activeCount,
        s.canceledCount,
        s.averageWaitMinutes
      ].join(',')
    )
  }
  lines.push('')

  lines.push('USER QUEUE PARTICIPATION HISTORY')
  lines.push('Ticket ID,User Name,Email,Student ID,Service Name,Priority,Status,Est. Wait (min),Join Time,Notes')
  for (const u of report.userParticipation) {
    lines.push(
      [
        escapeCsvCell(u.ticketId),
        escapeCsvCell(u.userName),
        escapeCsvCell(u.userEmail ?? 'Guest'),
        escapeCsvCell(u.studentId),
        escapeCsvCell(u.serviceName),
        u.priority.toUpperCase(),
        u.status.toUpperCase(),
        u.estimatedWait,
        escapeCsvCell(u.joinTime),
        escapeCsvCell(u.notes)
      ].join(',')
    )
  }

  return lines.join('\r\n')
}

export async function formatReportAsPdfBuffer(report: GeneratedReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'LETTER' })
    const chunks: Buffer[] = []

    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    // Header
    doc.fontSize(20).fillColor('#0f172a').text('QueueSmart — Administrative Queue Report', { align: 'left' })
    doc.moveDown(0.3)
    doc
      .fontSize(10)
      .fillColor('#475569')
      .text(`Generated: ${new Date(report.generatedAt).toLocaleString()} | COSC 4353 Group 34`)

    const activeFilters = [
      report.filters.serviceId ? `Service ID: ${report.filters.serviceId}` : 'Service: All',
      report.filters.status ? `Status: ${report.filters.status}` : 'Status: All',
      report.filters.startDate ? `From: ${report.filters.startDate}` : null,
      report.filters.endDate ? `To: ${report.filters.endDate}` : null
    ]
      .filter(Boolean)
      .join('  |  ')
    doc.text(`Applied Filters: ${activeFilters}`)
    doc.moveDown(1)

    // Section 1: Summary KPIs
    doc.fontSize(13).fillColor('#1d4ed8').text('1. Queue Usage Statistics')
    doc.moveDown(0.3)
    doc.fontSize(10).fillColor('#1e293b')
    doc.text(
      `Total Entries: ${report.summary.totalEntries}    |    Served: ${report.summary.servedCount}    |    Waiting: ${report.summary.waitingCount}    |    In Progress: ${report.summary.inProgressCount}    |    Cancelled: ${report.summary.canceledCount}`
    )
    doc.text(
      `Average Estimated Wait: ${report.summary.averageWaitMinutes} min    |    Completion Rate: ${report.summary.completionRate}%    |    Priority Mix (H/M/L): ${report.summary.priorityBreakdown.high}/${report.summary.priorityBreakdown.medium}/${report.summary.priorityBreakdown.low}`
    )
    doc.moveDown(1)

    // Section 2: Service Activity
    doc.fontSize(13).fillColor('#1d4ed8').text('2. Service Details & Queue Activity')
    doc.moveDown(0.4)
    doc.fontSize(9.5).fillColor('#1e293b')

    if (report.serviceActivity.length === 0) {
      doc.text('No matching services found.')
    } else {
      for (const s of report.serviceActivity) {
        doc.text(
          `• ${s.serviceName} [${s.isOpen ? 'OPEN' : 'CLOSED'} | ${s.priority.toUpperCase()} | ${s.duration}m avg] — Total: ${s.totalEntries}, Served: ${s.servedCount}, Active: ${s.activeCount}, Cancelled: ${s.canceledCount}, Avg Wait: ${s.averageWaitMinutes} min`
        )
      }
    }
    doc.moveDown(1)

    // Section 3: User Participation History
    doc.fontSize(13).fillColor('#1d4ed8').text('3. User Queue Participation History')
    doc.moveDown(0.4)
    doc.fontSize(9).fillColor('#1e293b')

    if (report.userParticipation.length === 0) {
      doc.text('No queue participation records match the selected filters.')
    } else {
      for (const u of report.userParticipation) {
        doc.text(
          `[${u.ticketId}] ${u.userName} (ID: ${u.studentId}${u.userEmail ? `, ${u.userEmail}` : ''}) — ${u.serviceName} | Priority: ${u.priority.toUpperCase()} | Status: ${u.status.toUpperCase()} | Wait: ${u.estimatedWait}m | Joined: ${u.joinTime}`
        )
        if (u.notes) {
          doc.fillColor('#64748b').text(`   Notes: ${u.notes}`)
          doc.fillColor('#1e293b')
        }
        doc.moveDown(0.25)
      }
    }

    doc.end()
  })
}
