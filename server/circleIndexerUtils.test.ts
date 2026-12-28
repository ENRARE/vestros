import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateFinalizedHead,
  canonicalEventIdentity,
  chunkBlockRange,
  serializeEventArgs,
  validateCircleChainId,
} from './circleIndexerUtils.ts'

test('calculates a confirmation-aware finalized head', () => {
  assert.equal(calculateFinalizedHead(100n, 12n), 88n)
  assert.equal(calculateFinalizedHead(5n, 12n), 0n)
})

test('partitions event identity by chain, contract, transaction, and log index', () => {
  assert.equal(canonicalEventIdentity({ chainId: 5042002, contractAddress: '0xABC', txHash: '0xDEF', logIndex: 3 }), '5042002:0xabc:0xdef:3')
  assert.notEqual(canonicalEventIdentity({ chainId: 5042, contractAddress: '0xABC', txHash: '0xDEF', logIndex: 3 }), '5042002:0xabc:0xdef:3')
})

test('serializes bigint event arguments as decimal strings', () => {
  assert.equal(serializeEventArgs({ roundId: 4n, amount: 12n, member: '0xabc' }), '{"amount":"12","member":"0xabc","roundId":"4"}')
})

test('rejects RPC responses on a different chain', () => {
  assert.equal(validateCircleChainId(5042002, 5042002), true)
  assert.equal(validateCircleChainId(5042, 5042002), false)
})

test('chunks inclusive block ranges without exceeding the configured size', () => {
  assert.deepEqual(chunkBlockRange(10n, 25n, 10n), [[10n, 19n], [20n, 25n]])
})
