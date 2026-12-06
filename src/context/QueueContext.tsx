import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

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

export interface ApiMutationResult {
  success: boolean
  error?: string
  details?: Record<string, string>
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
  authToken: string | null
  setCurrentUser: (user: AuthUser | null, token?: string | null) => void
  logout: () => void
  addNotification: (message: string, type?: NotificationItem['type']) => void
  removeNotification: (id: string) => void
  refreshData: () => Promise<void>
  toggleServiceStatus: (id: number) => Promise<void>
  addService: (service: Omit<Service, 'id' | 'isOpen'>) => Promise<ApiMutationResult>
  updateService: (id: number, service: Omit<Service, 'id' | 'isOpen'>) => Promise<ApiMutationResult>
  deleteService: (id: number) => Promise<ApiMutationResult>
  joinQueue: (
    serviceId: number,
    userName: string,
    studentId: string,
    notes: string,
    priority?: Priority
  ) => Promise<Ticket | null>
  leaveQueue: (ticketId: string) => Promise<boolean>
  serveNextUser: (serviceId: number) => Promise<Ticket | null>
  reorderQueue: (serviceId: number, ticketId: string, direction: 'up' | 'down') => Promise<void>
  removeUserFromQueue: (ticketId: string, reason: string) => Promise<void>
  advanceQueueState: (targetServiceId?: number) => Promise<void>
}

const USER_STORAGE_KEY = 'queuesmart_current_user'
const ROLE_STORAGE_KEY = 'queuesmart_current_role'
const TOKEN_STORAGE_KEY = 'queuesmart_auth_token'

function loadStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (raw) return JSON.parse(raw) as AuthUser
  } catch {
    // ignore storage errors
  }
  return null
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

function loadStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

const QueueContext = createContext<QueueContextType | undefined>(undefined)

export const QueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [services, setServices] = useState<Service[]>([])
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [history, setHistory] = useState<Ticket[]>([])
  const [dbNotifications, setDbNotifications] = useState<NotificationItem[]>([])
  const [hiddenDbNotifIds, setHiddenDbNotifIds] = useState<string[]>([])
  const scheduledDbNotifIdsRef = useRef<Set<string>>(new Set())
  const [localToasts, setLocalToasts] = useState<NotificationItem[]>([])
  const [apiConnected, setApiConnected] = useState<boolean>(true)
  const [currentRole, setCurrentRoleState] = useState<UserRole>(loadStoredRole)
  const [currentUser, setCurrentUserState] = useState<AuthUser | null>(loadStoredUser)
  const [authToken, setAuthTokenState] = useState<string | null>(loadStoredToken)

  const setCurrentRole = useCallback((role: UserRole) => {
    setCurrentRoleState(role)
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role)
    } catch {
      // ignore storage errors
    }
  }, [])

  const setCurrentUser = useCallback((user: AuthUser | null, token?: string | null) => {
    setCurrentUserState(user)
    if (token !== undefined) {
      setAuthTokenState(token)
    }
    try {
      if (user) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
        if (token) {
          localStorage.setItem(TOKEN_STORAGE_KEY, token)
        } else if (token === null) {
          localStorage.removeItem(TOKEN_STORAGE_KEY)
        }
      } else {
        localStorage.removeItem(USER_STORAGE_KEY)
        localStorage.removeItem(TOKEN_STORAGE_KEY)
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  const logout = useCallback(() => {
    setCurrentUser(null, null)
    setCurrentRole('user')
    setHistory([])
    setDbNotifications([])
    setHiddenDbNotifIds([])
    scheduledDbNotifIdsRef.current.clear()
    setLocalToasts([])
  }, [setCurrentRole, setCurrentUser])

  useEffect(() => {
    const timers: number[] = []
    for (const notif of dbNotifications) {
      if (!scheduledDbNotifIdsRef.current.has(notif.id)) {
        scheduledDbNotifIdsRef.current.add(notif.id)
        const timerId = window.setTimeout(() => {
          setHiddenDbNotifIds((prev) => (prev.includes(notif.id) ? prev : [...prev, notif.id]))
        }, 4500)
        timers.push(timerId)
      }
    }
    return () => {
      for (const timerId of timers) {
        window.clearTimeout(timerId)
      }
    }
  }, [dbNotifications])

  const addNotification = useCallback((message: string, type: NotificationItem['type'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    const newNotif: NotificationItem = {
      id,
      message,
      type,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }
    setLocalToasts((prev) => [newNotif, ...prev.slice(0, 1)])
    // Auto-dismiss transient local toasts after 3.8 seconds so they stay crisp and unobstructed
    setTimeout(() => {
      setLocalToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3800)
  }, [])

  const notifications = useMemo(() => {
    // Combine latest transient UI toasts with recent unhidden persisted DB notifications (max 2)
    const visibleDb = dbNotifications.filter((n) => !hiddenDbNotifIds.includes(n.id)).slice(0, 2)
    const toastMsgs = new Set(localToasts.map((t) => t.message))
    const dedupedDb = visibleDb.filter((n) => !toastMsgs.has(n.message))
    return [...localToasts, ...dedupedDb].slice(0, 2)
  }, [localToasts, dbNotifications, hiddenDbNotifIds])

  const currentUserId = currentUser?.id
  const refreshData = useCallback(async () => {
    try {
      const servicesRes = await fetch('/api/services')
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

      if (!currentUserId) {
        setTickets([])
        setHistory([])
        setDbNotifications([])
        return
      }

      const userFilter =
        currentRole === 'user' ? `?userId=${encodeURIComponent(currentUserId)}` : ''

      const [queueRes, historyRes, notifRes] = await Promise.all([
        fetch('/api/queue'),
        fetch(`/api/history${userFilter}`),
        fetch(`/api/notifications${userFilter}`),
      ])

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
        if (nJson.success) setDbNotifications(nJson.data)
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

    // Background polling every 8s when signed in so multi-tab Admin/User demos stay in sync
    const timer = window.setInterval(() => {
      if (mounted && currentUserId && document.visibilityState === 'visible') {
        void refreshData()
      }
    }, 8000)

    return () => {
      mounted = false
      window.clearInterval(timer)
    }
  }, [refreshData, currentUserId])

  const removeNotification = async (id: string) => {
    if (id.startsWith('toast-')) {
      setLocalToasts((prev) => prev.filter((n) => n.id !== id))
      return
    }
    setDbNotifications((prev) => prev.filter((n) => n.id !== id))
    try {
      await fetch(`/api/notifications/${id}/view`, { method: 'PATCH' })
    } catch {
      // ignore offline error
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

  const addService = async (data: Omit<Service, 'id' | 'isOpen'>): Promise<ApiMutationResult> => {
    try {
      const response = await fetch('/api/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        const msg = result.error || 'Failed to create service'
        addNotification(msg, 'alert')
        return { success: false, error: msg, details: result.details }
      }
      await refreshData()
      addNotification(`New service "${result.data.name}" added successfully.`, 'success')
      return { success: true }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to reach service API.'
      addNotification(msg, 'alert')
      return { success: false, error: msg }
    }
  }

  const updateService = async (
    id: number,
    data: Omit<Service, 'id' | 'isOpen'>
  ): Promise<ApiMutationResult> => {
    try {
      const response = await fetch(`/api/services/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        const msg = result.error || 'Failed to update service'
        addNotification(msg, 'alert')
        return { success: false, error: msg, details: result.details }
      }
      await refreshData()
      addNotification(`Service "${result.data.name}" updated successfully.`, 'success')
      return { success: true }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to reach service API.'
      addNotification(msg, 'alert')
      return { success: false, error: msg }
    }
  }

  const deleteService = async (id: number): Promise<ApiMutationResult> => {
    try {
      const deletedService = services.find((service) => service.id === id)
      const response = await fetch(`/api/services/${id}`, { method: 'DELETE' })
      const result = await response.json()
      if (!response.ok || !result.success) {
        const msg = result.error || 'Failed to delete service'
        addNotification(msg, 'alert')
        return { success: false, error: msg }
      }
      await refreshData()
      addNotification(
        `Service "${deletedService?.name || 'Unknown'}" deleted successfully.`,
        'success'
      )
      return { success: true }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to delete service.'
      addNotification(msg, 'alert')
      return { success: false, error: msg }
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
        const detailMsg = result.details
          ? Object.values(result.details as Record<string, string>).join(' ')
          : ''
        addNotification(detailMsg || result.error || 'Failed to join queue.', 'alert')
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

  const leaveQueue = async (ticketId: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/queue/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        addNotification(result.error || 'Failed to leave queue.', 'alert')
        return false
      }
      await refreshData()
      addNotification(`Left queue for ticket #${ticketId}.`, 'info')
      return true
    } catch (error) {
      console.error('Error leaving queue:', error)
      addNotification('Failed to leave queue.', 'alert')
      return false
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
      if (result.data) {
        addNotification(
          `Now serving ${result.data.userName} (Ticket #${result.data.id})!`,
          'success'
        )
      } else {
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
      addNotification(`Removed ticket #${ticketId} (${reason}).`, 'warning')
    } catch (error) {
      console.error('Error removing user from queue:', error)
      addNotification('Failed to remove ticket.', 'alert')
    }
  }

  const advanceQueueState = async (targetServiceId?: number) => {
    if (targetServiceId !== undefined) {
      const hasActive = tickets.some(
        (t) =>
          t.serviceId === targetServiceId &&
          (t.status === 'in_progress' || t.status === 'waiting')
      )
      if (!hasActive) {
        addNotification('No active tickets in this queue.', 'info')
        return
      }
      await serveNextUser(targetServiceId)
      return
    }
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
        authToken,
        setCurrentUser,
        logout,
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
