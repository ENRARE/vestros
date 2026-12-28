import assert from 'node:assert/strict'
import test from 'node:test'
import { canEnableCircleWrites } from './circleWritePolicy.ts'

void test('keeps writes disabled unless every explicit activation gate is true', () => {
  const complete = { financialFlag: true, configured: true, correctChain: true, authorized: true }
  assert.equal(canEnableCircleWrites(complete), true)
  assert.equal(canEnableCircleWrites({ ...complete, financialFlag: false }), false)
  assert.equal(canEnableCircleWrites({ ...complete, configured: false }), false)
  assert.equal(canEnableCircleWrites({ ...complete, correctChain: false }), false)
  assert.equal(canEnableCircleWrites({ ...complete, authorized: false }), false)
})
