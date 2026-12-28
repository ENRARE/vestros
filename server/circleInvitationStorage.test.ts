import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { test } from 'bun:test'
import { ensureCircleSchema, createCircleDraft, updateCircleDraft } from './circlesStorage'
import { ensureCircleInvitationSchema, createInvitation, acceptInvitation, declineInvitation, revokeInvitation, invalidateInvitationVersions } from './circleInvitationStorage'
import { type CircleDraftInput } from './circlesValidation'

const owner = '0x00000000000000000000000000000000000000aa'
const members = ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003', '0x0000000000000000000000000000000000000004', '0x0000000000000000000000000000000000000005']
const signers = members.slice(0, 3)
const input: CircleDraftInput = { name: 'Friday Circle', description: 'Shared terms', circleType: 'rotating', visibility: 'invite-only', memberLimit: 5, contributionAmount: '100', frequency: 'monthly', startDate: '2030-01-01', contributionDeadlineDays: 7, payoutDeadlineDays: 14, settlementMode: 'protected', threshold: 2, members, signers }
function setup() { const database = new Database(':memory:'); ensureCircleSchema(database); ensureCircleInvitationSchema(database); const draft = createCircleDraft(database, owner, input, 'invite-draft'); return { database, draft } }

void test('stores only a token hash and binds acceptance to the invited wallet', () => {
  const { database, draft } = setup(); const invitee = members[0]; const created = createInvitation(database, owner, draft.id, invitee, 'member', 'invite-1')
  const stored = database.prepare<{ token_hash: string; invitee_address: string }, [string]>(`SELECT token_hash,invitee_address FROM circle_invitations WHERE id=?`).get(created.invitation.id)!
  assert.notEqual(stored.token_hash, created.token); assert.equal(stored.token_hash.includes(created.token), false)
  assert.throws(() => acceptInvitation(database, created.token, members[1]), /restricted/)
  assert.equal(acceptInvitation(database, created.token, invitee).status, 'accepted')
  assert.equal(acceptInvitation(database, created.token, invitee).status, 'accepted')
  database.close()
})

void test('prevents duplicate invitations, revocation replay, and supports decline', () => {
  const { database, draft } = setup(); const created = createInvitation(database, owner, draft.id, members[1], 'signer', 'invite-2')
  assert.throws(() => createInvitation(database, owner, draft.id, members[1], 'member'), /already has/)
  assert.equal(revokeInvitation(database, owner, created.invitation.id).status, 'revoked')
  assert.throws(() => declineInvitation(database, created.token, members[1]), /revoked/)
  const second = createInvitation(database, owner, draft.id, members[2], 'member', 'invite-3')
  assert.equal(declineInvitation(database, second.token, members[2]).status, 'declined')
  database.close()
})

void test('marks old acceptances for review when material terms change', () => {
  const { database, draft } = setup(); const created = createInvitation(database, owner, draft.id, members[3], 'member', 'invite-4')
  acceptInvitation(database, created.token, members[3])
  const updated = updateCircleDraft(database, owner, draft.id, { ...input, contributionAmount: '125' }, draft.version)
  invalidateInvitationVersions(database, updated)
  const status = database.prepare<{ status: string }, [string]>(`SELECT status FROM circle_invitations WHERE id=?`).get(created.invitation.id)
  assert.equal(status?.status, 'review_required')
  database.close()
})
