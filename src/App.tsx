import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { QueueProvider, useQueue } from './context/QueueContext'
import Navbar from './components/Navbar'
import Notification from './components/Notification'

import Login from './pages/auth/Login'
import Register from './pages/auth/Register'

import UserDashboard from './pages/user/UserDashboard'
import JoinQueue from './pages/user/JoinQueue'
import QueueStatus from './pages/user/QueueStatus'
import History from './pages/user/History'

import AdminDashboard from './pages/admin/AdminDashboard'
import ServiceManagement from './pages/admin/ServiceManagement'
import QueueManagement from './pages/admin/QueueManagement'
import Reports from './pages/admin/Reports'

const RequireAuth: React.FC<{ adminOnly?: boolean; children: React.ReactElement }> = ({
  adminOnly = false,
  children,
}) => {
  const { currentUser } = useQueue()
  if (!currentUser) {
    return <Navigate to="/login" replace />
  }
  if (adminOnly && currentUser.role !== 'admin') {
    return <Navigate to="/dashboard" replace />
  }
  return children
}

function App() {
  return (
    <QueueProvider>
      <div className="app-layout">
        <Navbar />
        <Notification />
        <main className="app-content">
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            <Route
              path="/dashboard"
              element={
                <RequireAuth>
                  <UserDashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/join-queue"
              element={
                <RequireAuth>
                  <JoinQueue />
                </RequireAuth>
              }
            />
            <Route
              path="/queue-status"
              element={
                <RequireAuth>
                  <QueueStatus />
                </RequireAuth>
              }
            />
            <Route
              path="/history"
              element={
                <RequireAuth>
                  <History />
                </RequireAuth>
              }
            />

            <Route
              path="/admin"
              element={
                <RequireAuth adminOnly>
                  <AdminDashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/services"
              element={
                <RequireAuth adminOnly>
                  <ServiceManagement />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/queue"
              element={
                <RequireAuth adminOnly>
                  <QueueManagement />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <RequireAuth adminOnly>
                  <Reports />
                </RequireAuth>
              }
            />

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </main>
      </div>
    </QueueProvider>
  )
}

export default App
