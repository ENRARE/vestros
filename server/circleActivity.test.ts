import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { ensureCircleIndexSchema, insertCircleEvents, saveCircleCheckpoint } from './circleIndexStorage.ts'
import { queryCircleOnchainActivity, queryCircleSyncStatus } from './circleActivity.ts'

test('returns only non-orphaned Circle events with source metadata', () => {
  const database = new Database(':memory:'); ensureCircleIndexSchema(database)
  insertCircleEvents(database, [{ chainId: 5042002, contractAddress: '0x0000000000000000000000000000000000000001', vaultAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault', eventName: 'PayoutExecuted', eventTopic: '0xtopic', blockNumber: '10', blockHash: '0xblock', transactionHash: '0xtx', logIndex: 0, argsJson: '{"amount":"1"}', confirmationState: 'finalized' }, { chainId: 5042002, contractAddress: '0x0000000000000000000000000000000000000001', vaultAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault', eventName: 'PayoutProposed', eventTopic: '0xtopic2', blockNumber: '11', blockHash: '0xblock2', transactionHash: '0xtx2', logIndex: 0, argsJson: '{}', confirmationState: 'orphaned' }])
  const result = queryCircleOnchainActivity(database, { chainId: 5042002, vaultAddress: '0x0000000000000000000000000000000000000002', limit: 10 })
  assert.equal(result.records.length, 1)
  assert.equal(result.records[0]?.source, 'onchain')
})

test('reports unavailable sync state when no source exists', () => {
  const database = new Database(':memory:'); ensureCircleIndexSchema(database)
  assert.equal(queryCircleSyncStatus(database, 5042002, '0x0000000000000000000000000000000000000002').status, 'unavailable')
})

test('reports finalized block and lag from the source checkpoint', () => {
  const database = new Database(':memory:'); ensureCircleIndexSchema(database)
  saveCircleCheckpoint(database, { chainId: 5042002, sourceAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault', startBlock: '1', nextBlock: '101', headBlock: '120', finalizedBlock: '108', confirmationDepth: 12, status: 'complete', error: null, lastBlockHash: null })
  const status = queryCircleSyncStatus(database, 5042002, '0x0000000000000000000000000000000000000002')
  assert.equal(status.status, 'complete')
  assert.equal(status.finalizedBlock, '108')
  assert.equal(status.lag, '19')
})
