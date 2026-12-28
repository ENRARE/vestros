import { db, auditLog } from '../db'
import { requireAuth } from '../auth'
import { limitRead, limitWrite, tooManyRequests } from '../rate-limit'
import { circleFinancialWritesEnabled, rejectCircleFinancialWrite } from '../circleFinancialPolicy'
import { createCircleDraft, deleteCircleDraft, getCircleDraft, listCircleDrafts, updateCircleDraft } from '../circlesStorage'
import { validateCircleDraftInput, type CircleDraftInput } from '../circlesValidation'
import { invalidateInvitationVersions } from '../circleInvitationStorage'

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Content-Type': 'application/json' } })
const draftMatch = (pathname: string) => pathname.match(/^\/api\/circles\/drafts\/([^/]+)$/)

export async function handleCircles(req: Request, url: URL): Promise<Response | null> {
  if (url.pathname.startsWith('/api/circles/financial')) return rejectCircleFinancialWrite()
  if (req.method === 'GET' && url.pathname === '/api/circles/backend-status') {
    const rl = limitRead(req.headers.get('x-forwarded-for') ?? 'unknown'); if (!rl.allowed) return tooManyRequests(rl.retryAfter)
    return json({ available: true, financialWritesEnabled: circleFinancialWritesEnabled(), capabilities: { drafts: true, invitations: true, indexing: true, notifications: false } })
  }
  const isDraftCollection = url.pathname === '/api/circles/drafts'
  const match = draftMatch(url.pathname)
  if (!isDraftCollection && !match) return null
  const session = requireAuth(req)
  if (!session) return json({ error: 'Authentication required.', code: 'UNAUTHORIZED' }, 401)
  const write = req.method !== 'GET'
  const rl = write ? limitWrite(session.address) : limitRead(session.address)
  if (!rl.allowed) return tooManyRequests(rl.retryAfter)
  const owner = session.address

  if (isDraftCollection && req.method === 'GET') return json(listCircleDrafts(db, owner))
  if (isDraftCollection && req.method === 'POST') {
    let body: CircleDraftInput & { idempotencyKey?: string }
    try { body = await req.json() as typeof body } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) }
    const validation = validateCircleDraftInput(body)
    if (!validation.ok) return json({ error: 'Draft validation failed.', code: 'VALIDATION_ERROR', details: validation.errors }, 400)
    try {
      const record = createCircleDraft(db, owner, validation.value, body.idempotencyKey ?? req.headers.get('Idempotency-Key') ?? undefined)
      auditLog(owner, 'circle.draft.created', 'circle_draft', record.id)
      return json(record, 201)
    } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to create draft.', code: 'CREATE_FAILED' }, 400) }
  }
  if (!match) return json({ error: 'Not found.', code: 'NOT_FOUND' }, 404)
  const id = decodeURIComponent(match[1])
  if (req.method === 'GET') {
    const record = getCircleDraft(db, id, owner)
    return record ? json(record) : json({ error: 'Draft not found.', code: 'NOT_FOUND' }, 404)
  }
  if (req.method === 'DELETE') {
    const deleted = deleteCircleDraft(db, owner, id)
    if (!deleted) return json({ error: 'Draft not found.', code: 'NOT_FOUND' }, 404)
    auditLog(owner, 'circle.draft.deleted', 'circle_draft', id)
    return json({ ok: true })
  }
  if (req.method === 'PUT') {
    let body: CircleDraftInput & { expectedVersion?: number }
    try { body = await req.json() as typeof body } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) }
    if (!Number.isInteger(body.expectedVersion)) return json({ error: 'expectedVersion is required.', code: 'VERSION_REQUIRED' }, 400)
    const validation = validateCircleDraftInput(body)
    if (!validation.ok) return json({ error: 'Draft validation failed.', code: 'VALIDATION_ERROR', details: validation.errors }, 400)
    try {
      const record = updateCircleDraft(db, owner, id, validation.value, body.expectedVersion)
      invalidateInvitationVersions(db, record)
      auditLog(owner, 'circle.draft.updated', 'circle_draft', id)
      return json(record)
    } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to update draft.', code: 'VERSION_CONFLICT' }, 409) }
  }
  if (url.pathname.endsWith('/financial')) return rejectCircleFinancialWrite()
  return json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }, 405)
}
