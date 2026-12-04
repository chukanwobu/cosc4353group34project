import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import { app } from '../src/app'
import { resetDatabase } from '../src/db/database'

describe('Administrator Reporting Module (/api/reports)', () => {
  beforeEach(() => {
    resetDatabase()
  })

  describe('Role-Based Access Control (requireAdmin)', () => {
    it('should return 401 Unauthorized when x-user-id header is missing', async () => {
      const res = await request(app).get('/api/reports/summary')
      expect(res.status).toBe(401)
      expect(res.body.success).toBe(false)
    })

    it('should return 401 Unauthorized for an unknown user ID', async () => {
      const res = await request(app)
        .get('/api/reports/summary')
        .set('x-user-id', 'non-existent-admin')
      expect(res.status).toBe(401)
      expect(res.body.success).toBe(false)
    })

    it('should return 403 Forbidden when accessed by a non-admin student account', async () => {
      const res = await request(app)
        .get('/api/reports/summary')
        .set('x-user-id', 'usr-1') // seeded student
      expect(res.status).toBe(403)
      expect(res.body.success).toBe(false)
      expect(res.body.error).toMatch(/Administrator/i)
    })

    it('should allow access using a signed Bearer token returned by /api/auth/login', async () => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email: 'admin@queuesmart.com',
        password: 'admin1234'
      })
      const token = loginRes.body.data.token
      const res = await request(app)
        .get('/api/reports/summary')
        .set('Authorization', `Bearer ${token}`)
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
    })

    it('should allow access for seeded Administrator account (usr-2)', async () => {
      const res = await request(app)
        .get('/api/reports/summary')
        .set('x-user-id', 'usr-2')
      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(res.body.data.summary).toBeDefined()
    })
  })

  describe('Report Data, Metrics & Filtering', () => {
    it('should compute accurate KPIs, service activity, and user participation history', async () => {
      // Join a new ticket in service 2
      await request(app).post('/api/queue/join').send({
        serviceId: 2,
        userName: 'Elena Brooks',
        studentId: '2091112',
        notes: 'Scholarship documentation',
        priority: 'high'
      })

      const res = await request(app)
        .get('/api/reports/summary')
        .set('x-user-id', 'usr-2')

      expect(res.status).toBe(200)
      const report = res.body.data
      // Seeded TICK-098 (served), TICK-101 (in_progress), TICK-102 (waiting) + Elena (waiting) = 4 total
      expect(report.summary.totalEntries).toBe(4)
      expect(report.summary.servedCount).toBe(1)
      expect(report.summary.waitingCount).toBe(2)
      expect(report.summary.inProgressCount).toBe(1)
      expect(report.serviceActivity.length).toBe(4)
      expect(report.userParticipation.some((u: { userName: string }) => u.userName === 'Elena Brooks')).toBe(true)
    })

    it('should filter report results by serviceId and status', async () => {
      const res = await request(app)
        .get('/api/reports/summary?serviceId=3&status=completed')
        .set('x-user-id', 'usr-2')

      expect(res.status).toBe(200)
      const report = res.body.data
      expect(report.summary.totalEntries).toBe(1)
      expect(report.userParticipation[0].ticketId).toBe('TICK-098')
      expect(report.serviceActivity).toHaveLength(1)
      expect(report.serviceActivity[0].serviceId).toBe(3)
    })

    it('should reject invalid date, prototype status keys, inverted ranges, or serviceId with 400 Bad Request', async () => {
      const badDate = await request(app)
        .get('/api/reports/summary?startDate=12-01-2026')
        .set('x-user-id', 'usr-2')
      expect(badDate.status).toBe(400)

      const nonexistentCalendarDate = await request(app)
        .get('/api/reports/summary?startDate=2026-02-31')
        .set('x-user-id', 'usr-2')
      expect(nonexistentCalendarDate.status).toBe(400)

      const invertedRange = await request(app)
        .get('/api/reports/summary?startDate=2026-12-10&endDate=2026-12-01')
        .set('x-user-id', 'usr-2')
      expect(invertedRange.status).toBe(400)

      const badSvc = await request(app)
        .get('/api/reports/summary?serviceId=abc')
        .set('x-user-id', 'usr-2')
      expect(badSvc.status).toBe(400)

      const badStatus = await request(app)
        .get('/api/reports/summary?status=constructor')
        .set('x-user-id', 'usr-2')
      expect(badStatus.status).toBe(400)
    })

    it('should neutralize potential CSV formula injection payloads', async () => {
      await request(app).post('/api/queue/join').send({
        serviceId: 2,
        userName: '=CMD()',
        studentId: '+123',
        notes: '@SUM(1+1)'
      })
      const res = await request(app)
        .get('/api/reports/export?format=csv')
        .set('x-user-id', 'usr-2')
      expect(res.status).toBe(200)
      expect(res.text).toContain("'=CMD()")
      expect(res.text).toContain("'+123")
      expect(res.text).toContain("'@SUM(1+1)")
    })
  })

  describe('Report Exports (CSV & PDF)', () => {
    it('should export a valid RFC-4180 CSV file via GET /api/reports/export?format=csv', async () => {
      const res = await request(app)
        .get('/api/reports/export?format=csv')
        .set('x-user-id', 'usr-2')

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toContain('text/csv')
      expect(res.headers['content-disposition']).toContain('queuesmart-report.csv')
      expect(res.text).toContain('QueueSmart Queue & Participation Report')
      expect(res.text).toContain('SERVICE ACTIVITY SUMMARY')
      expect(res.text).toContain('USER QUEUE PARTICIPATION HISTORY')
      expect(res.text).toContain('TICK-101')
    })

    it('should export a valid binary PDF document via GET /api/reports/export?format=pdf', async () => {
      const res = await request(app)
        .get('/api/reports/export?format=pdf')
        .set('x-user-id', 'usr-2')
        .buffer(true)
        .parse((resStream, callback) => {
          const chunks: Buffer[] = []
          resStream.on('data', (chunk: Buffer) => chunks.push(chunk))
          resStream.on('end', () => callback(null, Buffer.concat(chunks)))
        })

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toContain('application/pdf')
      expect(res.headers['content-disposition']).toContain('queuesmart-report.pdf')
      const pdfHeader = (res.body as Buffer).subarray(0, 5).toString('ascii')
      expect(pdfHeader).toBe('%PDF-')
      expect((res.body as Buffer).length).toBeGreaterThan(800)
    })

    it('should reject unsupported export format with 400 Bad Request', async () => {
      const res = await request(app)
        .get('/api/reports/export?format=xlsx')
        .set('x-user-id', 'usr-2')
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/Unsupported export format/i)
    })
  })
})
