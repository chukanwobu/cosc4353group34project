import { getDb, Db } from './database'
import { NotificationItem } from '../types/queue'

interface NotificationRow {
  notification_id: string
  user_id: string | null
  ticket_id: string | null
  service_name: string
  message: string
  type: NotificationItem['type']
  timestamp: string
  status: 'sent' | 'viewed'
}

function displayTime(ts: string): string {
  const d = new Date(ts.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return ts
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function toNotification(row: NotificationRow): NotificationItem {
  return {
    id: row.notification_id,
    userId: row.user_id ?? undefined,
    ticketId: row.ticket_id ?? undefined,
    serviceName: row.service_name,
    message: row.message,
    type: row.type,
    timestamp: displayTime(row.timestamp),
    status: row.status
  }
}

export function listNotifications(userId?: string, db: Db = getDb()): NotificationItem[] {
  const sql = userId
    ? `SELECT * FROM NotificationHistory WHERE (user_id = ? OR user_id IS NULL) AND status = 'sent' ORDER BY rowid DESC LIMIT 20`
    : `SELECT * FROM NotificationHistory WHERE status = 'sent' ORDER BY rowid DESC LIMIT 20`
  const rows = (userId ? db.prepare(sql).all(userId) : db.prepare(sql).all()) as NotificationRow[]
  return rows.map(toNotification)
}

export function createNotification(
  input: {
    userId?: string
    ticketId?: string
    serviceName: string
    message: string
    type?: NotificationItem['type']
  },
  db: Db = getDb()
): NotificationItem {
  const id = `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
  const type = input.type ?? 'info'

  let validUserId: string | null = null
  if (input.userId !== undefined) {
    const exists = db.prepare('SELECT 1 FROM UserCredentials WHERE user_id = ?').get(input.userId)
    if (!exists) {
      // Never downgrade a user-targeted notification into a global broadcast
      return {
        id,
        userId: input.userId,
        ticketId: input.ticketId,
        serviceName: input.serviceName,
        message: input.message,
        type,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        status: 'sent'
      }
    }
    validUserId = input.userId
  }

  db.prepare(
    `INSERT INTO NotificationHistory (notification_id, user_id, ticket_id, service_name, message, type, status)
     VALUES (?, ?, ?, ?, ?, ?, 'sent')`
  ).run(id, validUserId, input.ticketId ?? null, input.serviceName, input.message, type)

  const row = db.prepare('SELECT * FROM NotificationHistory WHERE notification_id = ?').get(id) as NotificationRow
  return toNotification(row)
}

export function markNotificationViewed(notificationId: string, db: Db = getDb()): boolean {
  const result = db
    .prepare(`UPDATE NotificationHistory SET status = 'viewed' WHERE notification_id = ?`)
    .run(notificationId)
  return result.changes > 0
}
