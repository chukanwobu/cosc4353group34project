import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { app } from '../src/app'
import { resetDatabase } from '../src/db/database'

describe('Smart Wait-Time Predictor & Alternative Service Recommender (/api/smart)', () => {
  beforeEach(() => {
    resetDatabase()
  })

  it('should return campus-wide smart overview with fastest open service', async () => {
    const res = await request(app).get('/api/smart/overview')
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.services).toHaveLength(4)
    expect(res.body.data.fastestService).toBeDefined()
    expect(res.body.data.fastestService.estimatedWait).toBe(0)
  })

  it('should estimate lower wait time for high-priority vs low-priority requests on a mixed queue', async () => {
    // Join two low-priority students into Service 2 (20 min duration)
    await request(app).post('/api/queue/join').send({
      serviceId: 2,
      userName: 'Low Student 1',
      studentId: 'L1',
      notes: 'General question',
      priority: 'low'
    })
    await request(app).post('/api/queue/join').send({
      serviceId: 2,
      userName: 'Low Student 2',
      studentId: 'L2',
      notes: 'General question',
      priority: 'low'
    })

    const lowRes = await request(app).get('/api/smart/insights?serviceId=2&priority=low')
    const highRes = await request(app).get('/api/smart/insights?serviceId=2&priority=high')

    expect(lowRes.status).toBe(200)
    expect(highRes.status).toBe(200)
    expect(lowRes.body.data.smartEstimatedWait).toBeGreaterThan(highRes.body.data.smartEstimatedWait)
    expect(highRes.body.data.smartEstimatedWait).toBe(0) // jumps ahead of low-priority waiting entries
  })

  it('should detect high congestion and recommend faster alternative open services', async () => {
    // Load Service 2 with 3 entries -> 60 min baseline wait
    for (let i = 1; i <= 3; i++) {
      await request(app).post('/api/queue/join').send({
        serviceId: 2,
        userName: `Student ${i}`,
        studentId: `S10${i}`,
        notes: 'Financial aid check',
        priority: 'high'
      })
    }

    const res = await request(app).get('/api/smart/insights?serviceId=2&priority=medium')
    expect(res.status).toBe(200)
    expect(res.body.data.congestionLevel).toBe('high')
    expect(res.body.data.alternativeServices.length).toBeGreaterThan(0)
    expect(res.body.data.alternativeServices[0].minutesSaved).toBeGreaterThanOrEqual(5)
    expect(res.body.data.recommendationText).toContain('High wait detected')
    expect(res.body.data.bestTimeWindow).toMatch(/AM|PM/)
  })

  it('should recommend open alternatives when the selected service is closed with non-negative minutesSaved', async () => {
    // Service 4 (Campus IT Help Desk) is closed by default
    const res = await request(app).get('/api/smart/insights?serviceId=4')
    expect(res.status).toBe(200)
    expect(res.body.data.isOpen).toBe(false)
    expect(res.body.data.congestionLevel).toBe('high')
    expect(res.body.data.recommendationText).toContain('currently closed')
    expect(res.body.data.alternativeServices.length).toBeGreaterThan(0)
    expect(
      res.body.data.alternativeServices.every((a: { minutesSaved: number }) => a.minutesSaved >= 0)
    ).toBe(true)
  })

  it('should output High congestion text even when no faster alternative exists', async () => {
    // Close all other open services (2 and 3), leaving only Service 1 with high congestion
    await request(app).patch('/api/services/2/toggle')
    await request(app).patch('/api/services/3/toggle')
    await request(app).post('/api/queue/join').send({
      serviceId: 1,
      userName: 'Third Waiting',
      studentId: 'S999',
      notes: 'Grad check',
      priority: 'high'
    })

    const res = await request(app).get('/api/smart/insights?serviceId=1&priority=low')
    expect(res.status).toBe(200)
    expect(res.body.data.congestionLevel).toBe('high')
    expect(res.body.data.alternativeServices).toHaveLength(0)
    expect(res.body.data.recommendationText).toContain('High congestion detected')
  })

  it('should validate query parameters and return 400 or 404 appropriately', async () => {
    const missing = await request(app).get('/api/smart/insights')
    expect(missing.status).toBe(400)

    const badPriority = await request(app).get('/api/smart/insights?serviceId=1&priority=urgent')
    expect(badPriority.status).toBe(400)

    const notFound = await request(app).get('/api/smart/insights?serviceId=9999')
    expect(notFound.status).toBe(404)
  })
})
