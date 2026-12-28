import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { test } from 'bun:test'
import { ensureCircleInvitationSchema, createInvitation, acceptInvitation } from './circleInvitationStorage'
import { ensureCircleSchema, createCircleDraft, updateCircleDraft } from './circlesStorage'
import { ensureCircleRotationSchema, getCurrentCircleAgreement, agreementReadiness, listAgreementAcceptances, recordAgreementAcceptance, upsertCircleAgreement } from './circleRotationStorage'
import { buildAgreementInputFromDraft } from '../src/circles/circleRotation'
import type { CircleDraftInput } from './circlesValidation'

const owner = '0x0000000000000000000000000000000000000001'
const members = [owner, '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003', '0x0000000000000000000000000000000000000004', '0x0000000000000000000000000000000000000005']
const input: CircleDraftInput = {
  name: 'Five Wallet Isusu', description: 'Shared terms', circleType: 'rotating', visibility: 'invite-only', memberLimit: 5,
  contributionAmount: '100', frequency: 'monthly', startDate: '2024-01-01', contributionDeadlineDays: 7, payoutDeadlineDays: 14,
  settlementMode: 'protected', threshold: 2, members, signers: members.slice(0, 3),
}

function setup() {
  const database = new Database(':memory:')
  ensureCircleSchema(database)
  ensureCircleInvitationSchema(database)
  ensureCircleRotationSchema(database)
  const draft = createCircleDraft(database, owner, input, 'rotation-storage')
  return { database, draft }
}

function agreementInput(draft: ReturnType<typeof setup>['draft']) {
  return buildAgreementInputFromDraft({ ...draft, creatorAddress: draft.ownerAddress }, { chainId: 5_042_002, usdcAddress: '0x3600000000000000000000000000000000000000' })
}

void test('stores one immutable agreement version and wallet-bound acceptance records', () => {
  const { database, draft } = setup()
  const first = upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  assert.equal(first.validation.ok, true)
  assert.equal(first.compatibility?.ok, true)
  assert.equal(first.stored?.version, 1)
  const repeated = upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  assert.equal(repeated.stored?.version, 1)
  recordAgreementAcceptance(database, draft.id, owner)
  const invite = createInvitation(database, owner, draft.id, members[1], 'member', 'rotation-invite')
  assert.throws(() => recordAgreementAcceptance(database, draft.id, members[1]), /exact-wallet invitation/)
  acceptInvitation(database, invite.token, members[1])
  assert.equal(listAgreementAcceptances(database, draft.id).length, 2)
  assert.equal(agreementReadiness(database, draft, 1_700_000_000).allMembersAccepted, false)
  database.close()
})

void test('material changes create a new version and stale acceptance is blocked', () => {
  const { database, draft } = setup()
  upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  recordAgreementAcceptance(database, draft.id, owner)
  const invite = createInvitation(database, owner, draft.id, members[1], 'member', 'review-required-invite')
  acceptInvitation(database, invite.token, members[1])
  const changedDraft = updateCircleDraft(database, owner, draft.id, { ...input, contributionAmount: '125' }, draft.version)
  assert.throws(() => recordAgreementAcceptance(database, draft.id, owner), /stale/)
  const changed = upsertCircleAgreement(database, changedDraft, agreementInput(changedDraft), owner, 1_700_000_000)
  assert.equal(changed.stored?.version, 2)
  assert.equal(getCurrentCircleAgreement(database, draft.id)?.draftVersion, changedDraft.version)
  assert.equal(agreementReadiness(database, changedDraft, 1_700_000_000).status, 'awaiting_acceptance')
  assert.equal(database.prepare<{ status: string }, [string]>(`SELECT status FROM circle_invitations WHERE id=?`).get(invite.invitation.id)?.status, 'review_required')
  assert.equal(database.prepare<{ count: number }, [string]>(`SELECT COUNT(*) as count FROM circle_invitation_activity WHERE invitation_id=? AND action='agreement_review_required'`).get(invite.invitation.id)?.count, 1)
  database.close()
})

void test('revalidating an unchanged agreement after a non-material draft update creates a new version safely', () => {
  const { database, draft } = setup()
  upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  const changedDraft = updateCircleDraft(database, owner, draft.id, { ...input, visibility: 'private' }, draft.version)
  const second = upsertCircleAgreement(database, changedDraft, agreementInput(changedDraft), owner, 1_700_000_000)
  assert.equal(second.stored?.version, 2)
  assert.equal(second.stored?.hash, getCurrentCircleAgreement(database, draft.id)?.hash)
  database.close()
})

void test('a creator cannot accept for another proposed participant', () => {
  const { database, draft } = setup()
  upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  assert.throws(() => recordAgreementAcceptance(database, draft.id, members[2]), /exact-wallet invitation/)
  assert.throws(() => recordAgreementAcceptance(database, draft.id, '0x0000000000000000000000000000000000000009'), /not a proposed member or signer/)
  database.close()
})

void test('readiness requires every member and signer on the current agreement version', () => {
  const { database, draft } = setup()
  upsertCircleAgreement(database, draft, agreementInput(draft), owner, 1_700_000_000)
  for (const member of members) {
    if (member === owner) recordAgreementAcceptance(database, draft.id, member)
    else {
      const invite = createInvitation(database, owner, draft.id, member, 'member', `ready-${member}`)
      acceptInvitation(database, invite.token, member)
    }
  }
  const readiness = agreementReadiness(database, draft, 1_700_000_000)
  assert.equal(readiness.allMembersAccepted, true)
  assert.equal(readiness.allSignersAccepted, true)
  assert.equal(readiness.ready, true)
  assert.equal(readiness.status, 'ready')
  database.close()
})
