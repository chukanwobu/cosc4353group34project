import { Request, Response, NextFunction } from 'express'
import { getDb } from '../db/database'

/**
 * Middleware enforcing Administrator access by verifying the authenticated user's role
 * directly against UserCredentials in SQLite.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const headerId = req.headers['x-user-id']
  const queryId = req.query.userId
  const userId =
    typeof headerId === 'string' && headerId.trim()
      ? headerId.trim()
      : typeof queryId === 'string' && queryId.trim()
        ? queryId.trim()
        : undefined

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
