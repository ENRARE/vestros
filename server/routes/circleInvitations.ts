import { db, auditLog } from '../db'
import { requireAuth } from '../auth'
import { limitRead, limitWrite, tooManyRequests } from '../rate-limit'
import { acceptInvitation, createInvitation, declineInvitation, findInvitationByToken, getInvitation, listInvitations, revokeInvitation, updateProposedRole } from '../circleInvitationStorage'
import { getCircleDraft } from '../circlesStorage'
import { isAddress } from 'viem'

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Content-Type': 'application/json', 'Referrer-Policy': 'no-referrer' } })
const draftMatch = (pathname: string) => pathname.match(/^\/api\/circles\/drafts\/([^/]+)\/invitations$/)
const invitationMatch = (pathname: string) => pathname.match(/^\/api\/circles\/invitations\/([^/]+)(?:\/(preview|accept|decline|revoke|role))?$/)

export async function handleCircleInvitations(req: Request, url: URL): Promise<Response | null> {
  const draftRoute = draftMatch(url.pathname); const inviteRoute = invitationMatch(url.pathname)
  if (!draftRoute && !inviteRoute) return null
  if (inviteRoute?.[2] === 'preview' && req.method === 'GET') {
    const invitation = findInvitationByToken(db, decodeURIComponent(inviteRoute[1])); if (!invitation) return json({ error: 'Invitation not found.', code: 'NOT_FOUND' }, 404)
    const draft = getCircleDraft(db, invitation.draftId, invitation.ownerAddress); if (!draft) return json({ error: 'Invitation draft not found.', code: 'NOT_FOUND' }, 404)
    const terms = JSON.parse(invitation.snapshot) as Record<string, unknown>
    return json({ invitationId: invitation.id, status: invitation.status, proposedRole: invitation.proposedRole, draftVersion: invitation.draftVersion, expiresAt: invitation.expiresAt, terms: { name: terms.name, description: terms.description, contributionAmount: terms.contributionAmount, frequency: terms.frequency, memberLimit: terms.memberLimit, contributionDeadlineDays: terms.contributionDeadlineDays, payoutDeadlineDays: terms.payoutDeadlineDays, settlementMode: terms.settlementMode, threshold: terms.threshold }, walletBinding: 'The accepting wallet must match the creator-specified invitee.' })
  }
  const session = requireAuth(req); if (!session) return json({ error: 'Authentication required.', code: 'UNAUTHORIZED' }, 401)
  const rl = req.method === 'GET' ? limitRead(session.address) : limitWrite(session.address); if (!rl.allowed) return tooManyRequests(rl.retryAfter)
  const actor = session.address
  if (draftRoute && req.method === 'GET') return json(listInvitations(db, actor, decodeURIComponent(draftRoute[1])))
  if (draftRoute && req.method === 'POST') {
    let body: { inviteeAddress?: string; proposedRole?: 'member' | 'signer'; idempotencyKey?: string; expiresInSeconds?: number }
    try { body = await req.json() as typeof body } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) }
    if (!body.inviteeAddress || !isAddress(body.inviteeAddress) || !body.proposedRole || !['member', 'signer'].includes(body.proposedRole)) return json({ error: 'Valid inviteeAddress and proposedRole are required.', code: 'VALIDATION_ERROR' }, 400)
    try { const created = createInvitation(db, actor, decodeURIComponent(draftRoute[1]), body.inviteeAddress, body.proposedRole, body.idempotencyKey ?? req.headers.get('Idempotency-Key') ?? undefined, body.expiresInSeconds); auditLog(actor, 'circle.invitation.created', 'circle_invitation', created.invitation.id); return json({ ...created.invitation, token: created.token }, 201) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to create invitation.', code: 'INVITATION_CREATE_FAILED' }, 400) }
  }
  if (!inviteRoute) return json({ error: 'Not found.', code: 'NOT_FOUND' }, 404)
  const tokenOrId = decodeURIComponent(inviteRoute[1]); const action = inviteRoute[2]
  if (action === 'accept' && req.method === 'POST') { try { const record = acceptInvitation(db, tokenOrId, actor); auditLog(actor, 'circle.invitation.accepted', 'circle_invitation', record.id); return json(record) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to accept invitation.', code: 'INVITATION_ACCEPT_FAILED' }, 409) } }
  if (action === 'decline' && req.method === 'POST') { try { const record = declineInvitation(db, tokenOrId, actor); auditLog(actor, 'circle.invitation.declined', 'circle_invitation', record.id); return json(record) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to decline invitation.', code: 'INVITATION_DECLINE_FAILED' }, 409) } }
  const invitation = getInvitation(db, actor, tokenOrId); if (!invitation) return json({ error: 'Invitation not found.', code: 'NOT_FOUND' }, 404)
  if (action === 'revoke' && req.method === 'POST') { try { const record = revokeInvitation(db, actor, invitation.id); auditLog(actor, 'circle.invitation.revoked', 'circle_invitation', record.id); return json(record) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to revoke invitation.', code: 'INVITATION_REVOKE_FAILED' }, 409) } }
  if (action === 'role' && req.method === 'PATCH') { let body: { proposedRole?: 'member' | 'signer' }; try { body = await req.json() as typeof body } catch { return json({ error: 'Invalid JSON.', code: 'INVALID_JSON' }, 400) } if (!body.proposedRole) return json({ error: 'proposedRole is required.', code: 'VALIDATION_ERROR' }, 400); try { const record = updateProposedRole(db, actor, invitation.id, body.proposedRole); auditLog(actor, 'circle.invitation.role_updated', 'circle_invitation', record.id); return json(record) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to update role.', code: 'INVITATION_ROLE_FAILED' }, 409) } }
  if (req.method === 'DELETE') { try { const record = revokeInvitation(db, actor, invitation.id); auditLog(actor, 'circle.invitation.removed', 'circle_invitation', record.id); return json(record) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Unable to remove invitation.', code: 'INVITATION_REMOVE_FAILED' }, 409) } }
  return json({ error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }, 405)
}
