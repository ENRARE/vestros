import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { issueToken } from '../auth'
import { handleCircles } from './circles'
import { handleCircleInvitations } from './circleInvitations'

const owner = '0x00000000000000000000000000000000000000ba'
const invitee = '0x00000000000000000000000000000000000000bb'
const other = '0x00000000000000000000000000000000000000bc'
const input = { name: 'Five Wallet Circle', description: 'Private group', circleType: 'rotating', visibility: 'invite-only', memberLimit: 5, contributionAmount: '100', frequency: 'monthly', startDate: '2030-01-01', contributionDeadlineDays: 7, payoutDeadlineDays: 14, settlementMode: 'protected', threshold: 2, members: [owner, invitee, other, '0x00000000000000000000000000000000000000bd', '0x00000000000000000000000000000000000000be'], signers: [owner, invitee, other] }
const req = (method: string, path: string, token?: string, body?: unknown) => new Request(`http://localhost${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
async function makeDraft() { const token = issueToken(owner); const response = await handleCircles(req('POST', '/api/circles/drafts', token, { ...input, idempotencyKey: `inv-${crypto.randomUUID()}` }), new URL('http://localhost/api/circles/drafts')); return { token, id: (await response?.json() as { id: string }).id } }

void test('creator creates a minimum preview invitation and intended wallet accepts', async () => {
  const { token: ownerToken, id } = await makeDraft(); const created = await handleCircleInvitations(req('POST', `/api/circles/drafts/${id}/invitations`, ownerToken, { inviteeAddress: invitee, proposedRole: 'signer', idempotencyKey: `token-${crypto.randomUUID()}` }), new URL(`http://localhost/api/circles/drafts/${id}/invitations`))
  assert.equal(created?.status, 201); const body = await created?.json() as { token: string; invitationId: string }
  const preview = await handleCircleInvitations(req('GET', `/api/circles/invitations/${body.token}/preview`), new URL(`http://localhost/api/circles/invitations/${body.token}/preview`)); const previewBody = await preview?.json() as Record<string, unknown>
  assert.equal(preview?.status, 200); assert.equal('token' in previewBody, false); assert.equal('inviteeAddress' in previewBody, false)
  const wrong = await handleCircleInvitations(req('POST', `/api/circles/invitations/${body.token}/accept`, issueToken(other)), new URL(`http://localhost/api/circles/invitations/${body.token}/accept`)); assert.equal(wrong?.status, 409)
  const accepted = await handleCircleInvitations(req('POST', `/api/circles/invitations/${body.token}/accept`, issueToken(invitee)), new URL(`http://localhost/api/circles/invitations/${body.token}/accept`)); assert.equal((await accepted?.json() as { status: string }).status, 'accepted')
})

void test('unauthenticated acceptance and non-owner management are rejected', async () => {
  const { id } = await makeDraft(); const response = await handleCircleInvitations(req('POST', `/api/circles/drafts/${id}/invitations`, issueToken(owner), { inviteeAddress: invitee, proposedRole: 'member' }), new URL(`http://localhost/api/circles/drafts/${id}/invitations`)); const created = await response?.json() as { id: string }
  const unauthenticated = await handleCircleInvitations(req('POST', `/api/circles/invitations/${created.id}/revoke`), new URL(`http://localhost/api/circles/invitations/${created.id}/revoke`)); assert.equal(unauthenticated?.status, 401)
  const nonOwner = await handleCircleInvitations(req('POST', `/api/circles/invitations/${created.id}/revoke`, issueToken(other)), new URL(`http://localhost/api/circles/invitations/${created.id}/revoke`)); assert.equal(nonOwner?.status, 404)
})
