import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueue } from '../../context/QueueContext'
import type { Priority } from '../../context/QueueContext'
import './JoinQueue.css'

interface SmartInsights {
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
  alternativeServices: Array<{
    serviceId: number
    serviceName: string
    activeLength: number
    estimatedWait: number
    minutesSaved: number
    priority: Priority
  }>
  recommendationText: string
}

export const JoinQueue: React.FC = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { services, tickets, currentUser, apiConnected, refreshData, joinQueue } = useQueue()

  const preselectedServiceId = Number(searchParams.get('service')) || (services[0] ? services[0].id : 1)

  const [selectedServiceId, setSelectedServiceId] = useState<number>(preselectedServiceId)
  const [customUserName, setCustomUserName] = useState<string | null>(null)
  const [customStudentId, setCustomStudentId] = useState<string | null>(null)
  const [priorityOverride, setPriorityOverride] = useState<Priority | null>(null)
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState<{ userName?: string; studentId?: string; notes?: string }>({})
  const [smartInsights, setSmartInsights] = useState<SmartInsights | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const userName = customUserName !== null ? customUserName : (currentUser?.name || '')
  const studentId = customStudentId !== null ? customStudentId : (currentUser?.studentId || '')
  const selectedService = services.find((s) => s.id === selectedServiceId) || services[0]
  const activeServiceId = selectedService ? selectedService.id : selectedServiceId
  const priority: Priority = priorityOverride ?? selectedService?.priority ?? 'medium'

  const MAX_NAME_LEN = 100
  const MAX_STUDENT_ID_LEN = 20
  const MAX_NOTES_LEN = 200

  const handleSelectService = (id: number) => {
    setSelectedServiceId(id)
    setPriorityOverride(null)
  }

  useEffect(() => {
    let active = true
    const loadInsights = async () => {
      if (!activeServiceId || services.length === 0) return
      try {
        const res = await fetch(`/api/smart/insights?serviceId=${activeServiceId}&priority=${priority}`)
        if (!res.ok) return
        const json = await res.json()
        if (active && json.success) {
          setSmartInsights(json.data)
        }
      } catch {
        // ignore network errors silently
      }
    }
    loadInsights()
    return () => {
      active = false
    }
  }, [activeServiceId, priority, tickets.length, services])

  const serviceQueue = tickets.filter(
    (t) => t.serviceId === activeServiceId && (t.status === 'waiting' || t.status === 'in_progress')
  )
  const currentQueueLength = serviceQueue.length
  const estimatedWaitTime = currentQueueLength * (selectedService ? selectedService.duration : 15)

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value
    if (val.length <= MAX_NOTES_LEN) {
      setNotes(val)
      if (errors.notes) setErrors((prev) => ({ ...prev, notes: undefined }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const newErrors: typeof errors = {}
    if (!userName.trim()) newErrors.userName = 'Please enter your full name.'
    else if (userName.trim().length > MAX_NAME_LEN) newErrors.userName = `Full name cannot exceed ${MAX_NAME_LEN} characters.`
    if (!studentId.trim()) newErrors.studentId = 'Please enter your Student ID.'
    else if (studentId.trim().length > MAX_STUDENT_ID_LEN) newErrors.studentId = `Student ID cannot exceed ${MAX_STUDENT_ID_LEN} characters.`
    if (!notes.trim()) newErrors.notes = 'Please provide a brief reason for your visit.'
    else if (notes.length > MAX_NOTES_LEN) newErrors.notes = `Notes cannot exceed ${MAX_NOTES_LEN} characters.`

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }

    setIsSubmitting(true)
    const createdTicket = await joinQueue(activeServiceId, userName, studentId, notes, priority)
    setIsSubmitting(false)
    if (createdTicket) {
      navigate('/queue-status')
    }
  }

  return (
    <div className="join-queue-container">
      <header className="join-queue-header">
        <h1>Join a Service Queue</h1>
        <p>Select a department, review Smart Wait Insights, and reserve your place in line.</p>
      </header>

      <div className="join-queue-layout">
        {/* Left Side: Department & Service Selection */}
        <section className="service-picker-section">
          <h2>1. Select Campus Service</h2>
          {!apiConnected && services.length === 0 && (
            <div className="smart-advisor-card smart-advisor--high">
              <div className="smart-advisor-header">
                <span className="smart-advisor-title">⚠️ Backend API Not Connected</span>
              </div>
              <p className="smart-advisor-msg">
                Could not load services from <code>http://localhost:5001</code>. Start both servers using{' '}
                <code>npm run dev:all</code> in the project root, then click Retry.
              </p>
              <button type="button" className="btn-switch-alt" onClick={() => void refreshData()}>
                🔄 Retry Connection
              </button>
            </div>
          )}
          <div className="service-options-list">
            {services.map((service) => {
              const queueCount = tickets.filter(
                (t) => t.serviceId === service.id && (t.status === 'waiting' || t.status === 'in_progress')
              ).length
              const wait = queueCount * service.duration
              const isSelected = service.id === activeServiceId

              return (
                <div
                  key={service.id}
                  className={`service-option-card ${isSelected ? 'service-option-card--selected' : ''} ${
                    !service.isOpen ? 'service-option-card--disabled' : ''
                  }`}
                  onClick={() => handleSelectService(service.id)}
                >
                  <div className="option-radio">
                    <input
                      type="radio"
                      name="serviceSelect"
                      aria-label={`Select ${service.name}`}
                      checked={isSelected}
                      onChange={() => handleSelectService(service.id)}
                    />
                  </div>

                  <div className="option-content">
                    <div className="option-title-row">
                      <h3>{service.name}</h3>
                      <span className={`badge ${service.isOpen ? 'badge-open' : 'badge-closed'}`}>
                        {service.isOpen ? 'Available' : 'Closed'}
                      </span>
                    </div>

                    <p>{service.description}</p>

                    <div className="option-meta-row">
                      <span>👥 {queueCount} in line</span>
                      <span>⏱️ ~{wait} min estimated wait</span>
                      <span>🏷️ Priority: {service.priority.toUpperCase()}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Right Side: Smart Advisor + Form */}
        <section className="queue-form-section">
          <div className="form-card">
            <h2>2. Queue Entry Details</h2>

            {/* Service Summary Callout */}
            {selectedService && (
              <div className="selected-service-banner">
                <div className="banner-title">Selected Department</div>
                <div className="banner-name">{selectedService.name}</div>
                <div className="banner-stats">
                  <div className="b-stat">
                    <span>Current Queue:</span>
                    <strong>{currentQueueLength} people</strong>
                  </div>
                  <div className="b-stat">
                    <span>Smart Est. Wait:</span>
                    <strong>~{smartInsights ? smartInsights.smartEstimatedWait : estimatedWaitTime} mins</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Smart Wait Predictor & Alternative Service Advisor */}
            {smartInsights && (
              <div className={`smart-advisor-card smart-advisor--${smartInsights.congestionLevel}`}>
                <div className="smart-advisor-header">
                  <span className="smart-advisor-title">✨ Smart Queue Advisor</span>
                  <span className={`congestion-pill congestion--${smartInsights.congestionLevel}`}>
                    {smartInsights.congestionLevel.toUpperCase()} CONGESTION
                  </span>
                </div>
                <p className="smart-advisor-msg">{smartInsights.recommendationText}</p>
                <div className="smart-advisor-meta">
                  <span>🕒 Best Time to Join: <strong>{smartInsights.bestTimeWindow}</strong></span>
                  <span>🔔 Alert Lead Time: <strong>~{smartInsights.notificationLeadMinutes} min prior</strong></span>
                </div>

                {smartInsights.alternativeServices.length > 0 && (
                  <div className="smart-alt-actions">
                    {smartInsights.alternativeServices.slice(0, 2).map((alt) => (
                      <button
                        key={alt.serviceId}
                        type="button"
                        className="btn-switch-alt"
                        onClick={() => handleSelectService(alt.serviceId)}
                      >
                        ⚡ Switch to {alt.serviceName} (~{alt.estimatedWait}m wait
                        {alt.minutesSaved > 0 ? `, saves ${alt.minutesSaved}m` : ''})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="userName">Full Name *</label>
                <input
                  id="userName"
                  type="text"
                  maxLength={MAX_NAME_LEN}
                  value={userName}
                  onChange={(e) => {
                    setCustomUserName(e.target.value)
                    if (errors.userName) setErrors((prev) => ({ ...prev, userName: undefined }))
                  }}
                  className={errors.userName ? 'input-error' : ''}
                />
                {errors.userName && <span className="field-error-msg">{errors.userName}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="studentId">Student ID Number *</label>
                <input
                  id="studentId"
                  type="text"
                  maxLength={MAX_STUDENT_ID_LEN}
                  value={studentId}
                  onChange={(e) => {
                    setCustomStudentId(e.target.value)
                    if (errors.studentId) setErrors((prev) => ({ ...prev, studentId: undefined }))
                  }}
                  className={errors.studentId ? 'input-error' : ''}
                />
                {errors.studentId && <span className="field-error-msg">{errors.studentId}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="ticketPriority">Request Urgency / Priority</label>
                <select
                  id="ticketPriority"
                  value={priority}
                  onChange={(e) => setPriorityOverride(e.target.value as Priority)}
                >
                  <option value="low">Low — General / Non-urgent Inquiry</option>
                  <option value="medium">Medium — Standard Advising / Support</option>
                  <option value="high">High — Urgent Deadline / Override</option>
                </select>
              </div>

              <div className="form-field">
                <div className="label-with-counter">
                  <label htmlFor="notes">Reason for Visit / Special Notes *</label>
                  <span className={`char-counter ${notes.length >= MAX_NOTES_LEN ? 'char-counter--limit' : ''}`}>
                    {notes.length} / {MAX_NOTES_LEN} chars
                  </span>
                </div>
                <textarea
                  id="notes"
                  rows={3}
                  placeholder="E.g., Need degree audit check for graduation clearance."
                  value={notes}
                  onChange={handleNotesChange}
                  className={errors.notes ? 'input-error' : ''}
                ></textarea>
                {errors.notes && <span className="field-error-msg">{errors.notes}</span>}
              </div>

              <div className="form-actions">
                <button
                  type="submit"
                  className="btn-submit-queue"
                  disabled={!selectedService || !selectedService.isOpen || isSubmitting}
                >
                  {isSubmitting ? 'Joining Queue...' : '🚀 Confirm & Join Queue'}
                </button>
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => navigate('/dashboard')}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  )
}

export default JoinQueue
