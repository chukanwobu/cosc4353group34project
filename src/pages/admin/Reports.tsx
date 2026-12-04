import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueue } from '../../context/QueueContext'
import './Reports.css'

interface ReportSummaryKPIs {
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

interface ServiceActivityStat {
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

interface UserParticipationRecord {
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

interface ReportResponseData {
  generatedAt: string
  summary: ReportSummaryKPIs
  serviceActivity: ServiceActivityStat[]
  userParticipation: UserParticipationRecord[]
}

export const Reports: React.FC = () => {
  const navigate = useNavigate()
  const { services, currentUser, authToken, addNotification } = useQueue()

  const [serviceId, setServiceId] = useState<string>('')
  const [status, setStatus] = useState<string>('all')
  const [startDate, setStartDate] = useState<string>('')
  const [endDate, setEndDate] = useState<string>('')
  const [report, setReport] = useState<ReportResponseData | null>(null)
  const [loadedKey, setLoadedKey] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null)

  const queryString = useCallback(() => {
    const params = new URLSearchParams()
    if (serviceId) params.set('serviceId', serviceId)
    if (status && status !== 'all') params.set('status', status)
    if (startDate) params.set('startDate', startDate)
    if (endDate) params.set('endDate', endDate)
    return params.toString()
  }, [serviceId, status, startDate, endDate])()

  const requestKey = `${currentUser?.id || ''}|${authToken || ''}|${queryString}`
  const loading = loadedKey !== requestKey

  const buildAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'x-user-id': currentUser?.id || '',
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`
    }
    return headers
  }, [currentUser?.id, authToken])

  useEffect(() => {
    let active = true
    const loadReport = async () => {
      try {
        const res = await fetch(`/api/reports/summary${queryString ? `?${queryString}` : ''}`, {
          headers: buildAuthHeaders(),
        })
        const json = await res.json()
        if (!active) return
        if (!res.ok || !json.success) {
          setError(json.error || 'Failed to load administrative report.')
          setReport(null)
        } else {
          setError('')
          setReport(json.data)
        }
      } catch {
        if (!active) return
        setError('Unable to reach backend reporting API.')
        setReport(null)
      } finally {
        if (active) setLoadedKey(requestKey)
      }
    }
    void loadReport()
    return () => {
      active = false
    }
  }, [queryString, requestKey, buildAuthHeaders])

  const handleExport = async (format: 'csv' | 'pdf') => {
    setExporting(format)
    try {
      const res = await fetch(`/api/reports/export?format=${format}${queryString ? `&${queryString}` : ''}`, {
        headers: buildAuthHeaders(),
      })

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({ error: 'Export failed.' }))
        addNotification(errJson.error || `Failed to export ${format.toUpperCase()} report.`, 'alert')
        return
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `queuesmart-report.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.URL.revokeObjectURL(url)
      addNotification(`Exported QueueSmart report as ${format.toUpperCase()}.`, 'success')
    } catch {
      addNotification(`Error exporting ${format.toUpperCase()} report.`, 'alert')
    } finally {
      setExporting(null)
    }
  }

  const resetFilters = () => {
    setServiceId('')
    setStatus('all')
    setStartDate('')
    setEndDate('')
  }

  return (
    <div className="reports-page">
      <div className="reports-header">
        <div>
          <h1>Administrative Queue Reports & Analytics</h1>
          <p>Analyze service activity, user participation history, and export official CSV or PDF reports.</p>
        </div>

        <div className="reports-header-actions">
          <button
            type="button"
            className="btn-export btn-export-csv"
            disabled={!report || loading || exporting !== null}
            onClick={() => handleExport('csv')}
          >
            {exporting === 'csv' ? 'Exporting...' : '📄 Export CSV'}
          </button>
          <button
            type="button"
            className="btn-export btn-export-pdf"
            disabled={!report || loading || exporting !== null}
            onClick={() => handleExport('pdf')}
          >
            {exporting === 'pdf' ? 'Generating PDF...' : '📑 Export PDF'}
          </button>
          <Link to="/admin" className="btn-back-admin">
            ← Back to Overview
          </Link>
        </div>
      </div>

      {/* Filters Bar */}
      <section className="reports-filters-card">
        <div className="filter-group">
          <label htmlFor="filter-service">Service</label>
          <select
            id="filter-service"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
          >
            <option value="">All Services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="filter-status">Ticket Status</label>
          <select
            id="filter-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="waiting">Waiting</option>
            <option value="in_progress">Being Served</option>
            <option value="completed">Completed / Served</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="filter-start">Start Date</label>
          <input
            id="filter-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="filter-group">
          <label htmlFor="filter-end">End Date</label>
          <input
            id="filter-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        <div className="filter-actions">
          <button className="btn-reset-filters" onClick={resetFilters}>
            Reset
          </button>
        </div>
      </section>

      {loading && <div className="reports-status-box">Loading persisted database report...</div>}

      {!loading && error && (
        <div className="reports-error-box">
          <h3>🔒 Administrator Access Required</h3>
          <p>{error}</p>
          <button className="btn-export btn-export-pdf" onClick={() => navigate('/login')}>
            Go to Login (Sign in as admin@queuesmart.com)
          </button>
        </div>
      )}

      {!loading && !error && report && (
        <>
          {/* KPI Cards */}
          <section className="reports-kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Total Queue Tickets</span>
              <strong className="kpi-value">{report.summary.totalEntries}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Users Served</span>
              <strong className="kpi-value kpi-green">{report.summary.servedCount}</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Active (Waiting / Serving)</span>
              <strong className="kpi-value kpi-blue">
                {report.summary.waitingCount + report.summary.inProgressCount}
              </strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Avg Wait Time</span>
              <strong className="kpi-value">{report.summary.averageWaitMinutes} min</strong>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Completion Rate</span>
              <strong className="kpi-value">{report.summary.completionRate}%</strong>
            </div>
          </section>

          {/* Service Activity Summary */}
          <section className="reports-table-card">
            <div className="table-card-header">
              <h2>Service Details & Queue Activity</h2>
              <span className="meta-timestamp">
                Generated {new Date(report.generatedAt).toLocaleString()}
              </span>
            </div>
            <div className="table-scroll">
              <table className="reports-table">
                <thead>
                  <tr>
                    <th>Service Name</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Avg Duration</th>
                    <th>Total Entries</th>
                    <th>Served</th>
                    <th>Active</th>
                    <th>Cancelled</th>
                    <th>Avg Wait</th>
                  </tr>
                </thead>
                <tbody>
                  {report.serviceActivity.map((s) => (
                    <tr key={s.serviceId}>
                      <td><strong>{s.serviceName}</strong></td>
                      <td>
                        <span className={`pill ${s.isOpen ? 'pill-open' : 'pill-closed'}`}>
                          {s.isOpen ? 'Open' : 'Closed'}
                        </span>
                      </td>
                      <td>{s.priority.toUpperCase()}</td>
                      <td>{s.duration} min</td>
                      <td>{s.totalEntries}</td>
                      <td>{s.servedCount}</td>
                      <td>{s.activeCount}</td>
                      <td>{s.canceledCount}</td>
                      <td>{s.averageWaitMinutes} min</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* User Participation History */}
          <section className="reports-table-card">
            <div className="table-card-header">
              <h2>User Queue Participation History ({report.userParticipation.length})</h2>
            </div>
            {report.userParticipation.length === 0 ? (
              <p className="empty-rows">No queue records match the selected filters.</p>
            ) : (
              <div className="table-scroll">
                <table className="reports-table">
                  <thead>
                    <tr>
                      <th>Ticket ID</th>
                      <th>User Name</th>
                      <th>Student ID</th>
                      <th>Service</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Est. Wait</th>
                      <th>Join Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.userParticipation.map((u) => (
                      <tr key={u.ticketId}>
                        <td><strong>#{u.ticketId}</strong></td>
                        <td>
                          {u.userName}
                          {u.userEmail && <div className="sub-email">{u.userEmail}</div>}
                        </td>
                        <td>{u.studentId}</td>
                        <td>{u.serviceName}</td>
                        <td>{u.priority.toUpperCase()}</td>
                        <td>
                          <span className={`pill pill-status-${u.status}`}>
                            {u.status.toUpperCase()}
                          </span>
                        </td>
                        <td>{u.estimatedWait} min</td>
                        <td>{u.joinTime}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export default Reports
