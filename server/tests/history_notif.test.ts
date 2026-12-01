import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { app } from '../src/app'
import { store } from '../src/data/memoryStore'

describe('History, Notification, and Health Endpoints', () => {
  beforeEach(() => {
    store.reset()
  })

  it('should return health status 200 OK from /api/health', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
  })

  it('should list past queue history from SQLite via /api/history', async () => {
    const res = await request(app).get('/api/history')
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(Array.isArray(res.body.data)).toBe(true)
    expect(res.body.data.some((t: { id: string }) => t.id === 'TICK-098')).toBe(true)
  })

  it('should list persisted notifications from SQLite via /api/notifications and allow marking viewed', async () => {
    const res = await request(app).get('/api/notifications')
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.length).toBeGreaterThan(0)

    const firstId = res.body.data[0].id
    const viewRes = await request(app).patch(`/api/notifications/${firstId}/view`)
    expect(viewRes.status).toBe(200)

    const after = await request(app).get('/api/notifications')
    expect(after.body.data.some((n: { id: string }) => n.id === firstId)).toBe(false)
  })

  it('should trigger smart "Almost ready!" notification when serving next student', async () => {
    // Join a second waiting ticket to Service 1 (15 min duration)
    await request(app).post('/api/queue/join').send({
      serviceId: 1,
      userName: 'Waiting Student',
      studentId: '1888111',
      notes: 'Advising check',
      priority: 'high'
    })

    const res = await request(app)
      .post('/api/queue/serve-next')
      .send({ serviceId: 1 })

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)

    const notifs = await request(app).get('/api/notifications')
    expect(notifs.body.data.some((n: { message: string }) => n.message.includes('Almost ready!'))).toBe(true)
  })

  it('should delete a service from /api/services/:id', async () => {
    const res = await request(app).delete('/api/services/4')
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
  })
})
