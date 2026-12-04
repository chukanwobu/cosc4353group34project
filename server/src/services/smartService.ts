import { getDb, Db } from '../db/database'
import { PriorityLevel } from '../types/queue'

export interface AlternativeRecommendation {
  serviceId: number
  serviceName: string
  activeLength: number
  estimatedWait: number
  minutesSaved: number
  priority: PriorityLevel
}

export interface SmartWaitInsights {
  serviceId: number
  serviceName: string
  isOpen: boolean
  activeQueueLength: number
  baselineEstimatedWait: number
  smartEstimatedWait: number
  historicalAvgWait: number | null
  congestionLevel: 'low' | 'moderate' | 'high'
  bestTimeWindow: string
  notificationLeadMinutes: number
  alternativeServices: AlternativeRecommendation[]
  recommendationText: string
}

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 3,
  medium: 2,
  low: 1
}

function formatHourRange(hour: number): string {
  const formatHr = (h: number) => {
    const normalized = ((h % 24) + 24) % 24
    const period = normalized >= 12 ? 'PM' : 'AM'
    const twelveHr = normalized % 12 === 0 ? 12 : normalized % 12
    return `${twelveHr}:00 ${period}`
  }
  return `${formatHr(hour)} – ${formatHr(hour + 1)}`
}

/**
 * Smart Wait-Time Prediction & Alternative Service Recommender:
 * 1. Computes priority-aware effective queue position (only tickets ahead with >= priority rank count immediately).
 * 2. Blends live queue wait with historical QueueEntry wait averages for the service when history exists.
 * 3. Identifies congestion level ('low' | 'moderate' | 'high') and recommends faster open alternatives.
 * 4. Computes optimal low-traffic join window from historical QueueEntry timestamps.
 */
export function getSmartInsights(
  serviceId: number,
  requestedPriority?: PriorityLevel,
  db: Db = getDb()
): SmartWaitInsights | null {
  const service = db
    .prepare('SELECT service_id, name, duration, priority, is_open FROM Service WHERE service_id = ?')
    .get(serviceId) as
    | {
        service_id: number
        name: string
        duration: number
        priority: PriorityLevel
        is_open: number
      }
    | undefined

  if (!service) return null

  const effectivePriority: PriorityLevel = requestedPriority ?? service.priority
  const userRank = PRIORITY_RANK[effectivePriority] ?? 2

  // Active entries for target service
  const activeEntries = db
    .prepare(
      `SELECT entry_id, priority, status
       FROM QueueEntry
       WHERE service_id = ? AND status IN ('waiting', 'in_progress')`
    )
    .all(serviceId) as Array<{ entry_id: string; priority: PriorityLevel; status: string }>

  const activeQueueLength = activeEntries.length
  const baselineEstimatedWait = activeQueueLength * service.duration

  // Priority-aware wait: in_progress stays ahead, plus waiting tickets with priority >= user's priority
  const aheadCount = activeEntries.filter((entry) => {
    if (entry.status === 'in_progress') return true
    return (PRIORITY_RANK[entry.priority] ?? 2) >= userRank
  }).length

  const priorityWait = aheadCount * service.duration

  // Historical served wait average for calibration
  const histRow = db
    .prepare(
      `SELECT COUNT(*) AS count, AVG(estimated_wait) AS avg_wait
       FROM QueueEntry
       WHERE service_id = ? AND status IN ('served', 'canceled')`
    )
    .get(serviceId) as { count: number; avg_wait: number | null }

  const historicalAvgWait =
    histRow && histRow.count > 0 && histRow.avg_wait !== null ? Math.round(histRow.avg_wait) : null

  // Blend 75% live priority-adjusted wait + 25% historical signal only when entries are ahead
  const smartEstimatedWait =
    aheadCount === 0
      ? 0
      : historicalAvgWait !== null
        ? Math.max(0, Math.round(priorityWait * 0.75 + historicalAvgWait * 0.25))
        : priorityWait

  const congestionLevel: 'low' | 'moderate' | 'high' =
    service.is_open === 0 || smartEstimatedWait >= 30 || activeQueueLength >= 3
      ? 'high'
      : smartEstimatedWait >= 15 || activeQueueLength >= 1
        ? 'moderate'
        : 'low'

  // Find least-busy historical hour across local campus hours (8 AM - 5 PM)
  const hourRows = db
    .prepare(
      `SELECT CAST(strftime('%H', join_time, 'localtime') AS INTEGER) AS hr, COUNT(*) AS cnt
       FROM QueueEntry
       WHERE service_id = ?
       GROUP BY hr`
    )
    .all(serviceId) as Array<{ hr: number; cnt: number }>

  const hourCounts = new Map<number, number>()
  for (const r of hourRows) {
    hourCounts.set(r.hr, r.cnt)
  }

  let bestHour = 9 // Default 9:00 AM - 10:00 AM
  let lowestTraffic = Number.MAX_SAFE_INTEGER
  for (const candidateHour of [9, 10, 11, 14, 15, 16]) {
    const count = hourCounts.get(candidateHour) ?? 0
    if (count < lowestTraffic) {
      lowestTraffic = count
      bestHour = candidateHour
    }
  }
  const bestTimeWindow = formatHourRange(bestHour)

  // Alternative open services with strictly shorter wait
  const otherOpenServices = db
    .prepare(
      `SELECT s.service_id, s.name, s.duration, s.priority,
              (SELECT COUNT(*) FROM QueueEntry e WHERE e.service_id = s.service_id AND e.status IN ('waiting', 'in_progress')) AS active_len
       FROM Service s
       WHERE s.is_open = 1 AND s.service_id != ?`
    )
    .all(serviceId) as Array<{
    service_id: number
    name: string
    duration: number
    priority: PriorityLevel
    active_len: number
  }>

  const alternativeServices: AlternativeRecommendation[] = otherOpenServices
    .map((other) => {
      const otherWait = other.active_len * other.duration
      return {
        serviceId: other.service_id,
        serviceName: other.name,
        activeLength: other.active_len,
        estimatedWait: otherWait,
        minutesSaved: service.is_open === 0 ? 0 : Math.max(0, smartEstimatedWait - otherWait),
        priority: other.priority
      }
    })
    .filter((alt) => (service.is_open === 0 ? true : alt.minutesSaved >= 5))
    .sort((a, b) => a.estimatedWait - b.estimatedWait)

  let recommendationText: string
  if (service.is_open === 0) {
    recommendationText =
      alternativeServices.length > 0
        ? `${service.name} is currently closed. Switch to ${alternativeServices[0].serviceName} (~${alternativeServices[0].estimatedWait} min wait).`
        : `${service.name} is currently closed. Recommended off-peak window when open: ${bestTimeWindow}.`
  } else if (congestionLevel === 'high') {
    if (alternativeServices.length > 0) {
      const topAlt = alternativeServices[0]
      recommendationText = `High wait detected (~${smartEstimatedWait} min). ${topAlt.serviceName} currently has ~${topAlt.estimatedWait} min wait (saves ~${topAlt.minutesSaved} min), or join during off-peak hours (${bestTimeWindow}).`
    } else {
      recommendationText = `High congestion detected (~${smartEstimatedWait} min wait, ${activeQueueLength} in line). Recommended off-peak window: ${bestTimeWindow}.`
    }
  } else if (congestionLevel === 'low') {
    recommendationText = `Great time to join! ${service.name} has low congestion with minimal wait.`
  } else {
    recommendationText =
      alternativeServices.length > 0
        ? `Moderate wait (~${smartEstimatedWait} min). Fastest open alternative: ${alternativeServices[0].serviceName} (~${alternativeServices[0].estimatedWait} min).`
        : `Moderate wait (~${smartEstimatedWait} min). Historical low-traffic window: ${bestTimeWindow}.`
  }

  return {
    serviceId: service.service_id,
    serviceName: service.name,
    isOpen: service.is_open === 1,
    activeQueueLength,
    baselineEstimatedWait,
    smartEstimatedWait,
    historicalAvgWait,
    congestionLevel,
    bestTimeWindow,
    notificationLeadMinutes: Math.min(15, Math.max(5, service.duration)),
    alternativeServices,
    recommendationText
  }
}

/**
 * Returns quick smart summary across all open services for the User Dashboard.
 */
export function getCampusSmartOverview(db: Db = getDb()): {
  fastestService: AlternativeRecommendation | null
  busiestServiceName: string | null
  services: SmartWaitInsights[]
} {
  const all = db
    .prepare('SELECT service_id, priority FROM Service ORDER BY service_id ASC')
    .all() as Array<{
    service_id: number
    priority: PriorityLevel
  }>

  const priorityMap = new Map(all.map((s) => [s.service_id, s.priority]))

  const insights = all
    .map((s) => getSmartInsights(s.service_id, undefined, db))
    .filter((item): item is SmartWaitInsights => item !== null)

  const openOnes = insights.filter((s) => s.isOpen)
  const fastest =
    openOnes.length > 0
      ? [...openOnes].sort((a, b) => a.smartEstimatedWait - b.smartEstimatedWait)[0]
      : null

  const busiest =
    openOnes.length > 0
      ? [...openOnes].sort((a, b) => b.smartEstimatedWait - a.smartEstimatedWait)[0]
      : null

  return {
    fastestService: fastest
      ? {
          serviceId: fastest.serviceId,
          serviceName: fastest.serviceName,
          activeLength: fastest.activeQueueLength,
          estimatedWait: fastest.smartEstimatedWait,
          minutesSaved: 0,
          priority: priorityMap.get(fastest.serviceId) ?? 'medium'
        }
      : null,
    busiestServiceName: busiest && busiest.smartEstimatedWait > 0 ? busiest.serviceName : null,
    services: insights
  }
}
