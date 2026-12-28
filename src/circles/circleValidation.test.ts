import assert from 'node:assert/strict'
import test from 'node:test'
import { validateCircleDraft, type CircleDraft } from './circleValidation.ts'

const validDraft: CircleDraft = {
  name: 'Friday Circle',
  description: 'A monthly savings group',
  type: 'rotating',
  visibility: 'invite-only',
  memberLimit: 3,
  contributionAmount: '100',
  frequency: 'monthly',
  startDate: '2030-01-01',
  members: [
    '0x0000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000002',
    '0x0000000000000000000000000000000000000003',
  ],
  signers: [
    '0x0000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000002',
    '0x0000000000000000000000000000000000000003',
  ],
  threshold: 2,
  settlementMode: 'protected',
  proposalLifetimeDays: 1,
}

void test('accepts a valid three-member protected circle draft', () => {
  assert.deepEqual(validateCircleDraft(validDraft), [])
})

void test('rejects zero, malformed, and non-six-decimal contribution amounts', () => {
  assert.deepEqual(validateCircleDraft({ ...validDraft, contributionAmount: '0' }), ['Contribution amount must be greater than zero.'])
  assert.deepEqual(validateCircleDraft({ ...validDraft, contributionAmount: '1.1234567' }), ['Contribution amount must use at most 6 decimals.'])
})

void test('rejects duplicate members and invalid signer thresholds', () => {
  assert.ok(validateCircleDraft({ ...validDraft, members: [validDraft.members[0], validDraft.members[0], validDraft.members[2]] }).includes('Members must be unique.'))
  assert.ok(validateCircleDraft({ ...validDraft, threshold: 1 }).includes('Threshold must be a strict majority of signers.'))
  assert.ok(validateCircleDraft({ ...validDraft, threshold: 3 }).length === 0)
})

void test('requires enough members for the configured member limit and rotation', () => {
  assert.ok(validateCircleDraft({ ...validDraft, memberLimit: 4 }).includes('Add members until the member limit is reached.'))
  assert.ok(validateCircleDraft({ ...validDraft, members: [validDraft.members[0], validDraft.members[1]] }).includes('At least 3 members are required for a rotating circle.'))
})

void test('accepts only the supported 2-of-3 or 3-of-5 protected presets', () => {
  assert.ok(validateCircleDraft({ ...validDraft, members: validDraft.members.slice(0, 2), signers: validDraft.signers.slice(0, 2), threshold: 2 }).includes('A rotating circle needs at least 3 members.'))
  assert.ok(validateCircleDraft({ ...validDraft, signers: [...validDraft.signers, '0x0000000000000000000000000000000000000004'], threshold: 3 }).includes('Signer count must match a supported 2-of-3 or 3-of-5 preset.'))
})
