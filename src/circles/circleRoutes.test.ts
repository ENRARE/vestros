import assert from 'node:assert/strict'
import test from 'node:test'
import { CIRCLES_HOME_PATH, circleDetailPath, isCirclePath } from './circleRoutes.ts'

void test('defines stable Circles workspace paths', () => {
  assert.equal(CIRCLES_HOME_PATH, '/circles')
  assert.equal(circleDetailPath('0x0000000000000000000000000000000000000001'), '/circles/0x0000000000000000000000000000000000000001')
})

void test('recognizes Circles paths without claiming unrelated workspace routes', () => {
  assert.equal(isCirclePath('/circles'), true)
  assert.equal(isCirclePath('/circles/0xabc'), true)
  assert.equal(isCirclePath('/vesting'), false)
  assert.equal(isCirclePath('/granthub'), false)
})
