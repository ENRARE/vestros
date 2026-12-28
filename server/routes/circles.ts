import { db, auditLog } from '../db'
import { requireAuth } from '../auth'
import { limitRead, limitWrite, tooManyRequests } from '../rate-limit'
import { circleFinancialWritesEnabled, rejectCircleFinancialWrite } from '../circleFinancialPolicy'
import { createCircleDraft, deleteCircleDraft, getCircleDraft, getCircleDraftById, listCircleDrafts, updateCircleDraft } from '../circlesStorage'
import { validateCircleDraftInput, type CircleDraftInput } from '../circlesValidation'
import { invalidateInvitationVersions } from '../circleInvitationStorage'
import { agreementReadiness, getCurrentCircleAgreement, recordAgreementAcceptance, upsertCircleAgreement } from '../circleRotationStorage'
import { assessFactoryCompatibility, buildAgreementInputFromDraft, type CircleSignerRole } from '../../src/circles/circleRotation'

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Content-Type': 'application/json' } })
const draftMatch = (pathname: string) => pathname.match(/^\/api\/circles\/drafts\/([^/]+)(?:\/(agreement|rotation-preview|readiness))?$/)
const agreementActionMatch = (pathname: string) => pathname.match(/^\/api\/circles\/drafts\/([^/]+)\/agreement\/(validate|accept)$/)

type AgreementRequest = {
  chainId?: number
  usdcAddress?: string
  rotationRecipients?: string[]
  signerRoles?: CircleSignerRole[]
  proposalLifetimeSeconds?: number
  expectedDraftVersion?: number
}

function agreementPayload(draftId: string, draftVersion: number) {
  const stored = getCurrentCircleAgreement(db, draftId)
  if (!stored) return null
  const compatibility = assessFactoryCompatibility(stored.agreement)
  const draft = getCircleDraftById(db, draftId)
  return {
    draftId,
    version: stored.version,
    draftVersion: stored.draftVersion,
    currentDraftVersion: draft?.version ?? draftVersion,
    hash: stored.hash,
    canonicalJson: stored.canonicalJson,
    agreement: stored.agreement,
    compatibility,
    readiness: draft ? agreementReadiness(db, draft) : null,
  }
}

export async function handleCircles(req: Request, url: URL): Promise<Response | null> {
  if (url.pathname.startsWith('/api/circles/financial')) return rejectCircleFinancialWrite()
  if (req.method === 'GET' && url.pathname === '/api/circles/backend-status') {
    const rl = limitRead(req.headers.get('x-forwarded-for') ?? 'unknown'); if (!rl.allowed) return tooManyRequests(rl.retryAfter)
    return json({ available: true, financialWritesEnabled: circleFinancialWritesEnabled(), capabilities: { drafts: true, invitations: true, indexing: true, notifications: false } })
  }
  const agreementAction = agreementActionMatch(url.pathname)
  const match = draftMatch(url.pathname)
  const isDraftCollection = url.pathname === '/api/circles/drafts'
  if (!isDraftCollection && !match && !agreementAction) return null
  const session = requireAuth(req)
  if (!session) return json({ error: 'Authentication required.', code: 'UNAUTHORIZED' }, 401)
  const write = req.method !== 'GET'
  const rl = write ? limitWrite(session.address) : limitRead(session.address)
  if (!rl.allowed) return tooManyRequests(rl.retryAfter)
  const owner = session.address

  if (agreementAction) {
    const id = decodeURIComponent(agreementAction[1])
    const action = agreementAction[2]
    const draft = getCircleDraftById(db, id)
    if (!draft) return json({ error: 'Draft not found.', code: 'NOT_FOUND' }, 404)
    if (action === 'validate' && req.method === 'POST') {
      if (draft.ownerAddress !== owner.toLowerCase()) return json({ error: 'Only the draft owner can validate this agreement.', code: 'FORBIDDEN' }, 403)
      let body: AgreementRequest
      try { body = await req.json() as AgreementRequest } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) }
      if (!Number.isInteger(body.chainId) || typeof body.usdcAddress !== 'string') return json({ error: 'chainId and usdcAddress are required.', code: 'VALIDATION_ERROR' }, 400)
      if (body.expectedDraftVersion !== undefined && body.expectedDraftVersion !== draft.version) return json({ error: 'Draft version conflict.', code: 'VERSION_CONFLICT', currentVersion: draft.version }, 409)
      const input = buildAgreementInputFromDraft({ ...draft, creatorAddress: draft.ownerAddress }, {
        chainId: body.chainId,
        usdcAddress: body.usdcAddress,
        rotationRecipients: body.rotationRecipients,
        signerRoles: body.signerRoles,
        proposalLifetimeSeconds: body.proposalLifetimeSeconds,
      })
      const evaluation = upsertCircleAgreement(db, draft, input, owner)
      if (!evaluation.validation.ok) return json({ error: 'Agreement validation failed.', code: 'AGREEMENT_VALIDATION_FAILED', details: evaluation.validation.errors, warnings: evaluation.validation.warnings }, 422)
      auditLog(owner, 'circle.agreement.validated', 'circle_draft', id, evaluation.stored ? `version=${evaluation.stored.version} hash=${evaluation.stored.hash}` : undefined)
      return json(agreementPayload(id, draft.version))
    }
    if (action === 'accept' && req.method === 'POST') {
      let body: { expectedVersion?: number; expectedHash?: string } = {}
      try { body = await req.json() as typeof body } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) }
      try {
        const acceptance = recordAgreementAcceptance(db, id, owner, body)
        auditLog(owner, 'circle.agreement.accepted', 'circle_draft', id, `version=${acceptance.agreementVersion} hash=${acceptance.agreementHash}`)
        return json(acceptance)
      } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to accept agreement.', code: 'AGREEMENT_ACCEPTANCE_FAILED' }, 409) }
    }
    return json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }, 405)
  }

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
  const section = match[2]
  if (section) {
    const draft = getCircleDraft(db, id, owner)
    if (!draft) return json({ error: 'Draft not found.', code: 'NOT_FOUND' }, 404)
    const payload = agreementPayload(id, draft.version)
    if (!payload) return json({ error: 'Agreement has not been validated.', code: 'AGREEMENT_NOT_FOUND' }, 404)
    if (section === 'readiness') return json(payload.readiness)
    if (section === 'rotation-preview') return json({ draftId: id, version: payload.version, hash: payload.hash, agreement: payload.agreement, compatibility: payload.compatibility })
    return json(payload)
  }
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
  return json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }, 405)
}
