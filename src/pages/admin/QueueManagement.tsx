/* ==========================================================================
   QUEUE MANAGEMENT (ADMIN VIEW)
   --------------------------------------------------------------------------
   Lets an admin pick a service/department, serve the next student,
   reorder the waiting list, and remove tickets with a reason.

   Sections:
     1. Imports
     2. Component: state & derived data
     3. Component: event handlers
     4. Render: header
     5. Render: service tabs
     6. Render: queue control card (header, serving banner, queue table)
     7. Render: remove-user modal
   ========================================================================== */


/* ==========================================================================
   1. IMPORTS
   ========================================================================== */

import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQueue } from '../../context/QueueContext'
import './QueueManagement.css'

const DEFAULT_REMOVE_REASON = 'No Show / Did not respond when called'

export const QueueManagement: React.FC = () => {

  /* ========================================================================
     2. STATE & DERIVED DATA
     ======================================================================== */

  // Read/sync the optional ?service=<id> query param from the URL
  const [searchParams, setSearchParams] = useSearchParams()

  // Queue data and actions from the shared QueueContext
  const {
    services,
    tickets,
    serveNextUser,
    reorderQueue,
    removeUserFromQueue,
  } = useQueue()

  const urlServiceId = Number(searchParams.get('service'))

  // --- Action & Remove Modal State ---
  const [isMutating, setIsMutating] = useState(false)
  // ID of the ticket being removed (null = modal is closed)
  const [removeTicketId, setRemoveTicketId] = useState<string | null>(null)
  // Reason chosen in the modal's dropdown
  const [removeReason, setRemoveReason] = useState(DEFAULT_REMOVE_REASON)

  // The full service object for the selected tab (falls back to the first service)
  const selectedService =
    services.find((s) => s.id === urlServiceId) || services[0]
  const activeServiceId = selectedService ? selectedService.id : 1

  // Active tickets (waiting or being served) for the selected service, in queue order
  const serviceTickets = tickets
    .filter(
      (t) =>
        t.serviceId === activeServiceId &&
        (t.status === 'waiting' || t.status === 'in_progress')
    )
    .sort((a, b) => a.position - b.position)

  // The ticket currently at the counter (if any)
  const currentServing = serviceTickets.find((t) => t.status === 'in_progress')

  // Tickets still waiting to be called
  const waitingList = serviceTickets.filter((t) => t.status === 'waiting')


  /* ========================================================================
     3. EVENT HANDLERS
     ======================================================================== */

  const closeRemoveModal = () => {
    setRemoveTicketId(null)
    setRemoveReason(DEFAULT_REMOVE_REASON)
  }

  useEffect(() => {
    if (!removeTicketId) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRemoveTicketId(null)
        setRemoveReason(DEFAULT_REMOVE_REASON)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [removeTicketId])

  const handleServeNext = async () => {
    if (isMutating || !selectedService?.isOpen) return
    setIsMutating(true)
    try {
      await Promise.resolve(serveNextUser(activeServiceId))
    } finally {
      setIsMutating(false)
    }
  }

  const handleReorder = async (ticketId: string, direction: 'up' | 'down') => {
    if (isMutating) return
    setIsMutating(true)
    try {
      await Promise.resolve(reorderQueue(activeServiceId, ticketId, direction))
    } finally {
      setIsMutating(false)
    }
  }

  // Confirm the removal: remove the ticket with the chosen reason, then close the modal
  const handleRemoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!removeTicketId || isMutating) return

    setIsMutating(true)
    try {
      await Promise.resolve(removeUserFromQueue(removeTicketId, removeReason))
      closeRemoveModal()
    } finally {
      setIsMutating(false)
    }
  }


  return (
    <div className="queue-management">

      {/* ====================================================================
          4. HEADER
          ==================================================================== */}
      <div className="queue-management-header">
        <div>
          <h1>Administrative Queue Control</h1>
          <p>Serve next students, reorder queue positions, or remove tickets with reasons.</p>
        </div>

        <Link to="/admin" className="back-button">
          ← Back to Overview
        </Link>
      </div>


      {/* ====================================================================
          5. DEPARTMENT TABS
          One tab per service, with a badge showing its active ticket count
          ==================================================================== */}
      <div className="service-tabs">
        {services.map((service) => {
          // Number of active (waiting or in-progress) tickets for this service
          const queueCount = tickets.filter(
            (t) =>
              t.serviceId === service.id &&
              (t.status === 'waiting' || t.status === 'in_progress')
          ).length

          return (
            <button
              key={service.id}
              type="button"
              className={`tab-btn ${service.id === activeServiceId ? 'tab-btn--active' : ''}`}
              onClick={() => setSearchParams({ service: String(service.id) })}
            >
              <span className="tab-name">{service.name}</span>
              <span className="tab-badge">{queueCount}</span>
            </button>
          )
        })}
      </div>


      {/* ====================================================================
          6. MAIN QUEUE CONTROL PANEL
          ==================================================================== */}
      <div className="queue-control-card">

        {/* --- Card header: service info + "Serve Next" button --- */}
        <div className="control-card-header">
          <div>
            <h2>{selectedService ? selectedService.name : 'Queue Management'}</h2>
            <p className="service-subtext">
              Status:{' '}
              <strong>{selectedService?.isOpen ? '🟢 Queue Open' : '🔴 Queue Closed'}</strong>
              {' '}| Avg Duration: {selectedService?.duration} mins
            </p>
          </div>

          {/* Disabled when the queue is empty, closed, or updating */}
          <button
            type="button"
            className="btn-serve-next"
            disabled={isMutating || serviceTickets.length === 0 || !selectedService?.isOpen}
            onClick={handleServeNext}
          >
            {isMutating ? 'Updating...' : '🔔 Serve Next Student'}
          </button>
        </div>


        {/* --- Currently serving banner (only shown when someone is at the counter) --- */}
        {currentServing && (
          <div className="currently-serving-banner">
            <div className="serving-tag">Currently Serving at Counter</div>

            <div className="serving-details">
              <div className="serving-main">
                <span className="serving-id">Ticket #{currentServing.id}</span>
                <span className="serving-name">{currentServing.userName}</span>
                <span className="serving-idnum">ID: {currentServing.studentId}</span>
              </div>
              <p className="serving-notes">
                <strong>Reason:</strong> {currentServing.notes}
              </p>
            </div>

            {/* Finishes the current student and calls the next one */}
            <button
              type="button"
              className="btn-complete-service"
              disabled={isMutating || !selectedService?.isOpen}
              title={!selectedService?.isOpen ? 'Reopen the queue to complete & serve next' : undefined}
              onClick={handleServeNext}
            >
              {isMutating ? 'Updating...' : '✓ Complete & Next'}
            </button>
          </div>
        )}


        {/* --- Queue table (or empty-state message) --- */}
        {waitingList.length === 0 ? (

          // Empty state: nobody waiting
          <div className="empty-queue-msg">
            <p>No students currently waiting in this service queue.</p>
          </div>

        ) : (

          <div className="queue-table-wrapper">
            <table className="admin-queue-table">

              {/* Column headers */}
              <thead>
                <tr>
                  <th>Pos #</th>
                  <th>Ticket</th>
                  <th>Student Name</th>
                  <th>Student ID</th>
                  <th>Reason / Notes</th>
                  <th>Est. Wait</th>
                  <th>Reorder</th>
                  <th>Actions</th>
                </tr>
              </thead>

              {/* One row per waiting ticket */}
              <tbody>
                {waitingList.map((ticket, idx) => (
                  <tr key={ticket.id}>

                    {/* Position in line */}
                    <td className="pos-cell">
                      <span className="pos-badge">#{ticket.position}</span>
                    </td>

                    {/* Ticket number */}
                    <td className="ticket-cell">
                      <strong>#{ticket.id}</strong>
                    </td>

                    {/* Student details */}
                    <td className="name-cell">{ticket.userName}</td>
                    <td className="id-cell">{ticket.studentId}</td>
                    <td className="notes-cell">{ticket.notes}</td>

                    {/* Estimated wait time */}
                    <td className="wait-cell">~{ticket.estimatedWait} min</td>

                    {/* Reorder buttons: first row can't go up, last row can't go down */}
                    <td className="reorder-cell">
                      <div className="reorder-actions">
                        <button
                          type="button"
                          className="btn-reorder"
                          disabled={isMutating || idx === 0}
                          onClick={() => handleReorder(ticket.id, 'up')}
                          title="Move Up in Queue"
                          aria-label={`Move ticket ${ticket.id} up in queue`}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="btn-reorder"
                          disabled={isMutating || idx === waitingList.length - 1}
                          onClick={() => handleReorder(ticket.id, 'down')}
                          title="Move Down in Queue"
                          aria-label={`Move ticket ${ticket.id} down in queue`}
                        >
                          ▼
                        </button>
                      </div>
                    </td>

                    {/* Opens the remove modal for this ticket */}
                    <td className="actions-cell">
                      <button
                        type="button"
                        className="btn-remove-user"
                        disabled={isMutating}
                        onClick={() => {
                          setRemoveReason(DEFAULT_REMOVE_REASON)
                          setRemoveTicketId(ticket.id)
                        }}
                      >
                        Remove
                      </button>
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>
          </div>

        )}
      </div>


      {/* ====================================================================
          7. REMOVE USER MODAL
          Only rendered while a ticket is selected for removal
          ==================================================================== */}
      {removeTicketId && (
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeRemoveModal()
          }}
        >
          <div
            className="modal-content"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-modal-title"
          >
            <h3 id="remove-modal-title">Remove Student from Queue</h3>
            <p>Select a removal reason for ticket <strong>#{removeTicketId}</strong>:</p>

            <form onSubmit={handleRemoveSubmit}>

              {/* Reason dropdown (option values are what get passed to removeUserFromQueue) */}
              <div className="form-group">
                <label htmlFor="remove-reason-select">Removal Reason</label>
                <select
                  id="remove-reason-select"
                  value={removeReason}
                  onChange={(e) => setRemoveReason(e.target.value)}
                >
                  <option value="No Show / Did not respond when called">No Show / Did not respond</option>
                  <option value="Cancelled by request">Student requested cancellation</option>
                  <option value="Issue resolved out of line">Issue resolved out of line</option>
                  <option value="Incorrect department selection">Redirected to different department</option>
                </select>
              </div>

              {/* Confirm submits the form; Cancel just closes the modal */}
              <div className="modal-actions">
                <button type="submit" className="btn-modal-confirm" disabled={isMutating}>
                  {isMutating ? 'Removing...' : 'Confirm Removal'}
                </button>
                <button
                  type="button"
                  className="btn-modal-cancel"
                  disabled={isMutating}
                  onClick={closeRemoveModal}
                >
                  Cancel
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  )
}

export default QueueManagement
