export type TicketStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled'

export type PriorityLevel = 'low' | 'medium' | 'high'

export interface Ticket {
  id: string
  serviceId: number
  serviceName: string
  userId?: string
  userName: string
  studentId: string
  notes: string
  position: number
  status: TicketStatus
  estimatedWait: number // in minutes
  priority?: PriorityLevel
  createdAt: string
  completedAt?: string
}

export interface JoinQueueDTO {
  serviceId: number
  userName: string
  studentId: string
  notes: string
  priority?: PriorityLevel
  userId?: string
}

export interface NotificationItem {
  id: string
  message: string
  type: 'info' | 'success' | 'warning' | 'alert'
  timestamp: string
  userId?: string
  ticketId?: string
  serviceName?: string
  status?: 'sent' | 'viewed'
}
