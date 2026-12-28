import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activitySourceLabel, activityTypeLabel, syncStatusLabel } from './circleActivity.ts'

void test('formats explicit source labels for the activity timeline', () => {
  assert.equal(activitySourceLabel('onchain'), 'Verified onchain')
  assert.equal(activitySourceLabel('offchain'), 'Offchain coordination')
  assert.equal(activityTypeLabel('PayoutExecuted'), 'Payout execution recorded')
})

void test('formats stale synchronization status without implying freshness', () => {
  assert.equal(syncStatusLabel({ status: 'unavailable', stale: true }), 'Indexer unavailable')
  assert.equal(syncStatusLabel({ status: 'complete', stale: false }), 'Synchronized')
  assert.equal(syncStatusLabel({ status: 'partial', stale: true }), 'Synchronization delayed')
})
