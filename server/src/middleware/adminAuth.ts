import { Request, Response, NextFunction } from 'express'
import { getDb } from '../db/database'
import { verifyAuthToken } from '../services/authService'

/**
 * Middleware enforcing Administrator access by verifying a signed Bearer token
 * (or x-user-id header for internal/test requests) against UserCredentials in SQLite.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  let userId: string | undefined

  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const claims = verifyAuthToken(authHeader.slice(7).trim())
    if (!claims) {
      res.status(401).json({
        success: false,
        error: 'Invalid or expired authentication token.'
      })
      return
    }
    userId = claims.sub
  } else if (typeof req.headers['x-user-id'] === 'string' && req.headers['x-user-id'].trim()) {
    userId = req.headers['x-user-id'].trim()
  }

  if (!userId) {
    res.status(401).json({
      success: false,
      error: 'Authentication required. Please log in as an Administrator.'
    })
    return
  }

  const db = getDb()
  const record = db
    .prepare('SELECT user_id, role FROM UserCredentials WHERE user_id = ?')
    .get(userId) as { user_id: string; role: string } | undefined

  if (!record) {
    res.status(401).json({
      success: false,
      error: 'Invalid or unknown user credentials.'
    })
    return
  }

  if (record.role !== 'admin') {
    res.status(403).json({
      success: false,
      error: 'Forbidden: Administrator role is required to access reports.'
    })
    return
  }

  next()
}
