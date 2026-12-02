import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type Priority = 'low' | 'medium' | 'high'

export type Service = {
  id: number
  name: string
  description: string
  duration: number // in minutes
  priority: Priority
  isOpen: boolean
}

export type TicketStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled'

export type Ticket = {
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
  priority?: Priority
  createdAt: string
}

export type NotificationItem = {
  id: string
  message: string
  type: 'info' | 'success' | 'warning' | 'alert'
  timestamp: string
}

export type UserRole = 'user' | 'admin'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: UserRole
  studentId?: string
}

interface QueueContextType {
  services: Service[]
  tickets: Ticket[]
  history: Ticket[]
  notifications: NotificationItem[]
  apiConnected: boolean
  currentRole: UserRole
  setCurrentRole: (role: UserRole) => void
  currentUser: AuthUser | null
  setCurrentUser: (user: AuthUser | null) => void
  addNotification: (message: string, type?: NotificationItem['type']) => void
  removeNotification: (id: string) => void
  refreshData: () => Promise<void>
  toggleServiceStatus: (id: number) => Promise<void>
  addService: (service: Omit<Service, 'id' | 'isOpen'>) => Promise<void>
  updateService: (id: number, service: Omit<Service, 'id' | 'isOpen'>) => Promise<void>
  deleteService: (id: number) => Promise<void>
  joinQueue: (
    serviceId: number,
    userName: string,
    studentId: string,
    notes: string,
    priority?: Priority
  ) => Promise<Ticket | null>
  leaveQueue: (ticketId: string) => Promise<void>
  serveNextUser: (serviceId: number) => Promise<Ticket | null>
  reorderQueue: (serviceId: number, ticketId: string, direction: 'up' | 'down') => Promise<void>
  removeUserFromQueue: (ticketId: string, reason: string) => Promise<void>
  advanceQueueState: () => Promise<void>
}

const USER_STORAGE_KEY = 'queuesmart_current_user'
const ROLE_STORAGE_KEY = 'queuesmart_current_role'

const DEFAULT_USER: AuthUser = {
  id: 'usr-1',
  email: 'user@queuesmart.com',
  name: 'Samuel Sabu',
  role: 'user',
  studentId: '1984203',
}

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as AuthUser
  } catch {
    // ignore storage errors
  }
  return DEFAULT_USER
}

function loadStoredRole(): UserRole {
  try {
    const raw = localStorage.getItem(ROLE_STORAGE_KEY)
    if (raw === 'admin' || raw === 'user') return raw
  } catch {
    // ignore storage errors
  }
  return 'user'
}

const QueueContext = createContext<QueueContextType | undefined>(undefined)

export const QueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [services, setServices] = useState<Service[]>([])
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [history, setHistory] = useState<Ticket[]>([])
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [apiConnected, setApiConnected] = useState<boolean>(true)
  const [currentRole, setCurrentRoleState] = useState<UserRole>(loadStoredRole)
  const [currentUser, setCurrentUserState] = useState<AuthUser | null>(loadStoredUser)

  const setCurrentRole = useCallback((role: UserRole) => {
    setCurrentRoleState(role)
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role)
    } catch {
      // ignore storage errors
    }
  }, [])

  const setCurrentUser = useCallback((user: AuthUser | null) => {
    setCurrentUserState(user)
    try {
      if (user) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
      } else {
        localStorage.removeItem(USER_STORAGE_KEY)
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const addNotification = useCallback((message: string, type: NotificationItem['type'] = 'info') => {
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      message,
      type,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
    setNotifications((prev) => [newNotif, ...prev.slice(0, 5)])
  }, [])

  const currentUserId = currentUser?.id
  const refreshData = useCallback(async () => {
    try {
      const userFilter =
        currentRole === 'user' && currentUserId
          ? `?userId=${encodeURIComponent(currentUserId)}`
          : ''

      const [servicesRes, queueRes, historyRes, notifRes] = await Promise.all([
        fetch('/api/services'),
        fetch('/api/queue'),
        fetch(`/api/history${userFilter}`),
        fetch(`/api/notifications${userFilter}`),
      ])

      if (servicesRes.ok) {
        const sJson = await servicesRes.json()
        if (sJson.success) {
          setServices(sJson.data)
          setApiConnected(true)
        } else {
          setApiConnected(false)
        }
      } else {
        setApiConnected(false)
      }
      if (queueRes.ok) {
        const qJson = await queueRes.json()
        if (qJson.success) setTickets(qJson.data)
      }
      if (historyRes.ok) {
        const hJson = await historyRes.json()
        if (hJson.success) setHistory(hJson.data)
      }
      if (notifRes.ok) {
        const nJson = await notifRes.json()
        if (nJson.success) setNotifications(nJson.data)
      }
    } catch (error) {
      console.error('Error hydrating data from QueueSmart API:', error)
      setApiConnected(false)
    }
  }, [currentRole, currentUserId])

  useEffect(() => {
    let mounted = true
    const loadInitial = async () => {
      if (mounted) {
        await refreshData()
      }
    }
    void loadInitial()
    return () => {
      mounted = false
    }
  }, [refreshData])

  const removeNotification = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    if (!id.startsWith('notif-')) return
    try {
      await fetch(`/api/notifications/${id}/view`, { method: 'PATCH' })
    } catch {
      // ignore if local-only toast
    }
  }

  const toggleServiceStatus = async (id: number) => {
    try {
      const response = await fetch(`/api/services/${id}/toggle`, {
        method: 'PATCH',
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to toggle service')
      }
      await refreshData()
      addNotification(result.message, result.data?.isOpen ? 'success' : 'warning')
    } catch (error) {
      console.error('Error toggling service:', error)
      addNotification('Failed to toggle service status.', 'alert')
    }
  }

  const addService = async (data: Omit<Service, 'id' | 'isOpen'>) => {
    try {
      const response = await fetch('/api/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to create service')
      }
      await refreshData()
      addNotification(`New service "${result.data.name}" added successfully.`, 'success')
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create service.'
      addNotification(msg, 'alert')
    }
  }

  const updateService = async (id: number, data: Omit<Service, 'id' | 'isOpen'>) => {
    try {
      const response = await fetch(`/api/services/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to update service')
      }
      await refreshData()
      addNotification(`Service "${result.data.name}" updated successfully.`, 'success')
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update service.'
      addNotification(msg, 'alert')
    }
  }

  const deleteService = async (id: number) => {
    try {
      const deletedService = services.find((service) => service.id === id)
      const response = await fetch(`/api/services/${id}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Failed to delete service')
      }
      await refreshData()
      addNotification(
        `Service "${deletedService?.name || 'Unknown'}" deleted successfully.`,
        'success'
      )
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to delete service.'
      addNotification(msg, 'alert')
    }
  }

  const joinQueue = async (
    serviceId: number,
    userName: string,
    studentId: string,
    notes: string,
    priority?: Priority
  ): Promise<Ticket | null> => {
    try {
      const response = await fetch('/api/queue/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId,
          userName,
          studentId,
          notes,
          priority,
          userId: currentUser?.id,
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'Failed to join queue.', 'alert')
        return null
      }
      await refreshData()
      return result.data as Ticket
    } catch (error) {
      console.error('Error joining queue:', error)
      addNotification('Unable to connect to queue server.', 'alert')
      return null
    }
  }

  const leaveQueue = async (ticketId: string) => {
    try {
      const response = await fetch('/api/queue/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'Failed to leave queue.', 'alert')
        return
      }
      await refreshData()
    } catch (error) {
      console.error('Error leaving queue:', error)
      addNotification('Failed to leave queue.', 'alert')
    }
  }

  const serveNextUser = async (serviceId: number): Promise<Ticket | null> => {
    try {
      const response = await fetch('/api/queue/serve-next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceId }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'No users currently waiting in this queue.', 'info')
        return null
      }
      await refreshData()
      if (!result.data) {
        addNotification(result.message || 'All tickets for this service completed.', 'success')
      }
      return (result.data as Ticket | null) ?? null
    } catch (error) {
      console.error('Error serving next user:', error)
      addNotification('Failed to serve next user.', 'alert')
      return null
    }
  }

  const reorderQueue = async (_serviceId: number, ticketId: string, direction: 'up' | 'down') => {
    try {
      const response = await fetch('/api/queue/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId, direction }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'Failed to reorder queue.', 'alert')
        return
      }
      await refreshData()
      addNotification(`Reordered queue position for Ticket #${ticketId}.`, 'info')
    } catch (error) {
      console.error('Error reordering queue:', error)
      addNotification('Failed to reorder queue.', 'alert')
    }
  }

  const removeUserFromQueue = async (ticketId: string, reason: string) => {
    try {
      const response = await fetch('/api/queue/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId, reason }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'Failed to remove ticket.', 'alert')
        return
      }
      await refreshData()
    } catch (error) {
      console.error('Error removing user from queue:', error)
      addNotification('Failed to remove ticket.', 'alert')
    }
  }

  const advanceQueueState = async () => {
    const activeTicket = tickets.find((t) => t.status === 'in_progress' || t.status === 'waiting')
    if (!activeTicket) {
      addNotification('All active tickets processed!', 'info')
      return
    }
    await serveNextUser(activeTicket.serviceId)
  }

  return (
    <QueueContext.Provider
      value={{
        services,
        tickets,
        history,
        notifications,
        apiConnected,
        currentRole,
        setCurrentRole,
        currentUser,
        setCurrentUser,
        addNotification,
        removeNotification,
        refreshData,
        toggleServiceStatus,
        addService,
        updateService,
        deleteService,
        joinQueue,
        leaveQueue,
        serveNextUser,
        reorderQueue,
        removeUserFromQueue,
        advanceQueueState,
      }}
    >
      {children}
    </QueueContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useQueue = () => {
  const context = useContext(QueueContext)
  if (!context) {
    throw new Error('useQueue must be used within a QueueProvider')
  }
  return context
}
