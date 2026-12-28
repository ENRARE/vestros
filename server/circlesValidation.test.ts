import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { validateCircleDraftInput, type CircleDraftInput } from './circlesValidation'

const valid: CircleDraftInput = {
  name: 'Friday Circle', description: 'Monthly savings', circleType: 'rotating', visibility: 'invite-only',
  memberLimit: 3, contributionAmount: '100', frequency: 'monthly', startDate: '2030-01-01',
  contributionDeadlineDays: 7, payoutDeadlineDays: 14, settlementMode: 'protected', threshold: 2,
  members: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
  signers: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
}

void test('accepts a valid contract-aligned draft and normalizes addresses', () => {
  const result = validateCircleDraftInput({ ...valid, members: valid.members.map((address) => address.toUpperCase()) })
  assert.equal(result.ok, true)
  if (result.ok) assert.equal(result.value.members[0], valid.members[0])
})

void test('rejects invalid amounts, duplicate addresses, thresholds, and deadlines', () => {
  assert.equal(validateCircleDraftInput({ ...valid, contributionAmount: '1.1234567' }).ok, false)
  assert.equal(validateCircleDraftInput({ ...valid, members: [valid.members[0], valid.members[0], valid.members[2]] }).ok, false)
  assert.equal(validateCircleDraftInput({ ...valid, threshold: 1 }).ok, false)
  assert.equal(validateCircleDraftInput({ ...valid, payoutDeadlineDays: 7 }).ok, false)
})

void test('rejects client-only onchain state and oversized descriptive fields', () => {
  const result = validateCircleDraftInput({ ...valid, status: 'onchain', vault: '0x0000000000000000000000000000000000000001', description: 'x'.repeat(2001) })
  assert.equal(result.ok, false)
})
