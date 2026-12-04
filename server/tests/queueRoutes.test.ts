import { describe, it, expect, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { store } from '../src/data/memoryStore'
import { getDb } from '../src/db/database'
import queueRoutes from '../src/routes/queueRoutes'
import historyRoutes from '../src/routes/historyRoutes'
import serviceRoutes from '../src/routes/serviceRoutes'

const app = express()
app.use(express.json())
app.use('/api/queue', queueRoutes)
app.use('/api/history', historyRoutes)
app.use('/api/services', serviceRoutes)

// Seed data (memoryStore.ts): service 1 has TICK-101 in_progress + TICK-102 waiting.
// Service 2 (duration 20, medium) and service 3 (duration 10, medium) are empty. Service 4 is closed.
const base = { serviceId: 2, userName: 'Test User', studentId: 'S100', notes: 'Need help' }
const join = (body: object) => request(app).post('/api/queue/join').send(body)
const queueOf = async (serviceId: number) => (await request(app).get(`/api/queue/${serviceId}`)).body.data

beforeEach(() => {
  store.reset() // also resets the SQLite database
})

const historyOf = async () => (await request(app).get('/api/history')).body.data
const ticketOf = async (id: string) => (await request(app).get(`/api/queue/status/${id}`)).body.data

describe('GET queue lists', () => {
  it('GET / returns every active ticket', async () => {
    const res = await request(app).get('/api/queue')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(2)
  })
  it('GET /:serviceId returns that service queue in position order', async () => {
    expect((await queueOf(1)).map((t: { id: string }) => t.id)).toEqual(['TICK-101', 'TICK-102'])
    expect(await queueOf(2)).toEqual([])
  })
})

describe('POST /join validation', () => {
  it('returns 400 with details for missing fields', async () => {
    const res = await join({})
    expect(res.status).toBe(400)
    expect(Object.keys(res.body.details).sort()).toEqual(['notes', 'serviceId', 'studentId', 'userName'])
  })
  it('rejects notes over 200 characters', async () => {
    const res = await join({ ...base, notes: 'x'.repeat(201) })
    expect(res.status).toBe(400)
    expect(res.body.details.notes).toMatch(/200/)
  })
  it('rejects names over 100 characters and student IDs over 20', async () => {
    const res = await join({ ...base, userName: 'a'.repeat(101), studentId: 's'.repeat(21) })
    expect(res.status).toBe(400)
    expect(res.body.details.userName).toBeDefined()
    expect(res.body.details.studentId).toBeDefined()
  })
  it('rejects a non-numeric or boolean service ID', async () => {
    expect((await join({ ...base, serviceId: 'abc' })).status).toBe(400)
    expect((await join({ ...base, serviceId: true })).status).toBe(400)
    expect((await join({ ...base, serviceId: '   ' })).status).toBe(400)
  })
  it('rejects an invalid priority', async () => {
    const res = await join({ ...base, priority: 'urgent' })
    expect(res.status).toBe(400)
    expect(res.body.details.priority).toBeDefined()
  })
  it('returns 404 for an unknown service', async () => {
    expect((await join({ ...base, serviceId: 99 })).status).toBe(404)
  })
  it('returns 400 when the service is closed', async () => {
    const res = await join({ ...base, serviceId: 4 })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/closed/i)
  })
})

describe('POST /join behaviour', () => {
  it('creates a ticket at position 1 with 0 wait and sends a notification', async () => {
    const res = await join(base)
    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ position: 1, estimatedWait: 0, status: 'waiting' })
    expect(store.notifications[0].message).toMatch(/You joined queue/)
  })
  it('uses wait = (position - 1) x duration', async () => {
    const res = await join({ ...base, serviceId: 1 }) // behind 101 and 102, duration 15
    expect(res.body.data.position).toBe(3)
    expect(res.body.data.estimatedWait).toBe(30)
  })
  it('keeps first-come-first-served order at equal priority', async () => {
    const a = await join({ ...base, serviceId: 3, studentId: 'S1' })
    const b = await join({ ...base, serviceId: 3, studentId: 'S2' })
    expect([a.body.data.position, b.body.data.position]).toEqual([1, 2])
    expect(b.body.data.estimatedWait).toBe(10)
  })
  it('puts a higher-priority ticket ahead of a lower-priority one', async () => {
    const low = await join({ ...base, studentId: 'S1', priority: 'low' })
    const high = await join({ ...base, studentId: 'S2', priority: 'high' })
    expect(high.body.data.position).toBe(1)
    const order = await queueOf(2)
    expect(order.map((t: { id: string }) => t.id)).toEqual([high.body.data.id, low.body.data.id])
    expect(order[1].position).toBe(2)
    expect(order[1].estimatedWait).toBe(20)
  })
  it('generates unique ticket IDs', async () => {
    const ids = new Set<string>()
    for (let i = 0; i < 6; i++) ids.add((await join({ ...base, studentId: `S${i}` })).body.data.id)
    expect(ids.size).toBe(6)
  })
})

describe('GET /status/:ticketId', () => {
  it('returns one ticket', async () => {
    const created = await join(base)
    const res = await request(app).get(`/api/queue/status/${created.body.data.id}`)
    expect(res.status).toBe(200)
    expect(res.body.data.id).toBe(created.body.data.id)
  })
  it('returns 404 for an unknown ticket', async () => {
    expect((await request(app).get('/api/queue/status/NOPE')).status).toBe(404)
  })
})

describe('POST /leave', () => {
  it('requires a ticket ID', async () => {
    expect((await request(app).post('/api/queue/leave').send({})).status).toBe(400)
  })
  it('returns 404 for an unknown ticket', async () => {
    expect((await request(app).post('/api/queue/leave').send({ ticketId: 'NOPE' })).status).toBe(404)
  })
  it('cancels the ticket, archives it, and moves the line up', async () => {
    const res = await request(app).post('/api/queue/leave').send({ ticketId: 'TICK-101' })
    expect(res.status).toBe(200)
    expect((await historyOf())[0]).toMatchObject({ id: 'TICK-101', status: 'cancelled' })
    const t102 = await ticketOf('TICK-102')
    expect(t102.position).toBe(1)
    expect(t102.estimatedWait).toBe(0)
  })
  it('recalculates waits for people behind the one who left', async () => {
    await join({ ...base, studentId: 'A' })
    const b = await join({ ...base, studentId: 'B' })
    const c = await join({ ...base, studentId: 'C' })
    await request(app).post('/api/queue/leave').send({ ticketId: b.body.data.id })
    const ticketC = await ticketOf(c.body.data.id)
    expect(ticketC.position).toBe(2)
    expect(ticketC.estimatedWait).toBe(20)
  })
})

describe('POST /serve-next', () => {
  const serve = (serviceId?: number) => request(app).post('/api/queue/serve-next').send({ serviceId })

  it('completes the current ticket and starts the next one', async () => {
    const res = await serve(1)
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ id: 'TICK-102', status: 'in_progress', position: 1, estimatedWait: 0 })
    expect((await historyOf())[0]).toMatchObject({ id: 'TICK-101', status: 'completed' })
  })
  it('keeps positions unique when nobody is in progress yet', async () => {
    await join({ ...base, studentId: 'A' })
    await join({ ...base, studentId: 'B' })
    await join({ ...base, studentId: 'C' })
    await serve(2)
    const positions = (await queueOf(2)).map((t: { position: number }) => t.position)
    expect(positions).toEqual([1, 2, 3])
  })
  it('serves the highest-priority waiting ticket first', async () => {
    await join({ ...base, studentId: 'A', priority: 'low' })
    const high = await join({ ...base, studentId: 'B', priority: 'high' })
    const res = await serve(2)
    expect(res.body.data.id).toBe(high.body.data.id)
  })
  it('finishes the queue and then reports it empty', async () => {
    await serve(1) // 101 done, 102 in progress
    const last = await serve(1) // 102 done, nobody left
    expect(last.status).toBe(200)
    expect(last.body.data).toBeNull()
    expect((await serve(1)).status).toBe(400)
  })
  it('returns 400 for an empty queue or a missing service ID', async () => {
    expect((await serve(2)).status).toBe(400)
    expect((await serve()).status).toBe(400)
  })
})

describe('user-linked tickets and history filter', () => {
  it('rejects prototype keys as a priority instead of failing in the database', async () => {
    const res = await join({ ...base, priority: 'constructor' })
    expect(res.status).toBe(400)
    expect(res.body.details.priority).toBeDefined()
  })
  it('returns 400 for a userId that does not exist', async () => {
    const res = await join({ ...base, userId: 'ghost' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/user/i)
  })
  it('links a ticket to a user and filters /api/history by that user', async () => {
    getDb().prepare(`INSERT INTO UserCredentials (user_id, email, password_hash, role) VALUES ('u-7', 'a@b.com', 'h', 'user')`).run()
    const mine = await join({ ...base, userId: 'u-7' })
    await request(app).post('/api/queue/leave').send({ ticketId: mine.body.data.id })
    const filtered = (await request(app).get('/api/history?userId=u-7')).body.data
    expect(filtered.map((t: { id: string }) => t.id)).toEqual([mine.body.data.id])
    expect(await historyOf()).toHaveLength(2) // TICK-098 from the seed + the cancelled one
  })
})

describe('SQLite service integration & admin queue controls', () => {
  it('lets people join a service created via POST /api/services', async () => {
    const createdSvc = await request(app)
      .post('/api/services')
      .send({ name: 'Tutoring', description: 'Peer tutoring', duration: 25, priority: 'low' })
    expect(createdSvc.status).toBe(201)
    const serviceId = createdSvc.body.data.id

    const a = await join({ ...base, serviceId })
    const b = await join({ ...base, serviceId, studentId: 'S2' })
    expect(a.status).toBe(201)
    expect(b.body.data).toMatchObject({ position: 2, estimatedWait: 25, serviceName: 'Tutoring' })
  })

  it('uses current open/closed toggle and updated duration from SQLite', async () => {
    await request(app).patch('/api/services/2/toggle')
    expect((await join(base)).status).toBe(400)

    await request(app)
      .put('/api/services/3')
      .send({ name: 'Registrar & Records', description: 'Updated', duration: 7, priority: 'medium' })
    await join({ ...base, serviceId: 3 })
    expect((await join({ ...base, serviceId: 3, studentId: 'S2' })).body.data.estimatedWait).toBe(7)
  })

  it('returns 404 for a service deleted via DELETE /api/services/:id', async () => {
    await request(app).delete('/api/services/2')
    expect((await join(base)).status).toBe(404)
  })

  it('allows admin to reorder waiting tickets via POST /api/queue/reorder and preserves order on serve-next', async () => {
    const t1 = await join({ ...base, studentId: 'A', priority: 'medium' })
    const t2 = await join({ ...base, studentId: 'B', priority: 'medium' })
    const res = await request(app)
      .post('/api/queue/reorder')
      .send({ ticketId: t2.body.data.id, direction: 'up' })

    expect(res.status).toBe(200)
    expect(res.body.data.map((t: { id: string }) => t.id)).toEqual([t2.body.data.id, t1.body.data.id])

    // Serving next MUST serve the reordered #1 waiting ticket (t2), not revert to arrival order (t1)
    const servedRes = await request(app).post('/api/queue/serve-next').send({ serviceId: 2 })
    expect(servedRes.status).toBe(200)
    expect(servedRes.body.data.id).toBe(t2.body.data.id)
  })

  it('allows admin to remove a waiting ticket with reason via POST /api/queue/remove', async () => {
    const t1 = await join({ ...base, studentId: 'A' })
    const res = await request(app)
      .post('/api/queue/remove')
      .send({ ticketId: t1.body.data.id, reason: 'No show at counter' })

    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('cancelled')
  })

  it('returns 409 Conflict when a signed-in user tries to join the same queue twice (waiting or in_progress)', async () => {
    // usr-1 already has TICK-101 in_progress in Service 1
    const dupInProgress = await join({ ...base, serviceId: 1, userId: 'usr-1' })
    expect(dupInProgress.status).toBe(409)
    expect(dupInProgress.body.error).toMatch(/already have an active ticket/i)

    // Join Service 2 once, then attempt duplicate join while waiting
    const first = await join({ ...base, serviceId: 2, userId: 'usr-1' })
    expect(first.status).toBe(201)
    const dupWaiting = await join({ ...base, serviceId: 2, userId: 'usr-1' })
    expect(dupWaiting.status).toBe(409)
  })

  it('allows higher-priority newcomers to jump ahead of lower-priority tickets even after admin reorder', async () => {
    const low1 = await join({ ...base, serviceId: 2, studentId: 'L1', priority: 'low' })
    const low2 = await join({ ...base, serviceId: 2, studentId: 'L2', priority: 'low' })
    await request(app)
      .post('/api/queue/reorder')
      .send({ ticketId: low2.body.data.id, direction: 'up' })

    const highNew = await join({ ...base, serviceId: 2, studentId: 'H1', priority: 'high' })
    expect(highNew.body.data.position).toBe(1)
    const order = await queueOf(2)
    expect(order.map((t: { id: string }) => t.id)).toEqual([
      highNew.body.data.id,
      low2.body.data.id,
      low1.body.data.id
    ])
  })

  it('recalculates active ticket wait times when admin updates service duration', async () => {
    // TICK-102 is waiting at position 2 in Service 1 (initially 15 min -> 15 min wait)
    const updateRes = await request(app)
      .put('/api/services/1')
      .send({
        name: 'Academic Advising',
        description: 'Degree planning',
        duration: 30,
        priority: 'high'
      })
    expect(updateRes.status).toBe(200)
    const ticketRes = await ticketOf('TICK-102')
    expect(ticketRes.estimatedWait).toBe(30)
  })
})
