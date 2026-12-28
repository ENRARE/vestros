import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { test } from 'bun:test'
import { createCircleDraft, deleteCircleDraft, ensureCircleSchema, getCircleDraft, listCircleDrafts, updateCircleDraft } from './circlesStorage'
import { type CircleDraftInput } from './circlesValidation'

const input: CircleDraftInput = {
  name: 'Friday Circle', description: '', circleType: 'rotating', visibility: 'invite-only', memberLimit: 3,
  contributionAmount: '100', frequency: 'monthly', startDate: '2030-01-01', contributionDeadlineDays: 7,
  payoutDeadlineDays: 14, settlementMode: 'protected', threshold: 2,
  members: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
  signers: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
}

function setup() { const database = new Database(':memory:'); ensureCircleSchema(database); return database }

void test('persists drafts and enforces owner isolation', () => {
  const database = setup()
  const created = createCircleDraft(database, '0x00000000000000000000000000000000000000AA', input, 'create-1')
  assert.equal(listCircleDrafts(database, '0x00000000000000000000000000000000000000aa').length, 1)
  assert.equal(getCircleDraft(database, created.id, '0x00000000000000000000000000000000000000bb'), null)
  database.close()
})

void test('supports idempotent create and optimistic update/delete', () => {
  const database = setup()
  const owner = '0x00000000000000000000000000000000000000aa'
  const first = createCircleDraft(database, owner, input, 'same-key')
  const repeated = createCircleDraft(database, owner, input, 'same-key')
  assert.equal(repeated.id, first.id)
  const updated = updateCircleDraft(database, owner, first.id, { ...input, name: 'Updated Circle' }, first.version)
  assert.equal(updated.name, 'Updated Circle')
  assert.throws(() => updateCircleDraft(database, owner, first.id, input, first.version), /version/i)
  assert.equal(deleteCircleDraft(database, owner, first.id), true)
  assert.equal(getCircleDraft(database, first.id, owner), null)
  database.close()
})
