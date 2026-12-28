import assert from 'node:assert/strict'
import test from 'node:test'
import { CIRCLE_STATUS_LABELS } from './types.ts'

void test('matches the frozen ICircleVault CircleStatus enum order', () => {
  assert.deepEqual(CIRCLE_STATUS_LABELS, {
    0: 'Draft',
    1: 'Active',
    2: 'Paused',
    3: 'Completed',
    4: 'Cancelled',
    5: 'Terminated',
  })
})
