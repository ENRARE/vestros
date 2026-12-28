import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { ensureCircleIndexSchema, insertCircleEvents, readCircleEvents, saveCircleCheckpoint } from './circleIndexStorage.ts'

function openDatabase() {
  const database = new Database(':memory:')
  ensureCircleIndexSchema(database)
  return database
}

test('creates additive Circle index tables and stores one event per log identity', () => {
  const database = openDatabase()
  const event = {
    chainId: 5042002,
    contractAddress: '0x0000000000000000000000000000000000000001',
    vaultAddress: '0x0000000000000000000000000000000000000002',
    sourceKind: 'vault' as const,
    eventName: 'ContributionReceived',
    eventTopic: '0xtopic',
    blockNumber: '10',
    blockHash: '0xblock',
    transactionHash: '0xtx',
    logIndex: 0,
    argsJson: '{"amount":"1"}',
    confirmationState: 'finalized' as const,
  }
  insertCircleEvents(database, [event, event])
  const rows = readCircleEvents(database, { chainId: 5042002, vaultAddress: event.vaultAddress, limit: 10 })
  assert.equal(rows.length, 1)
  assert.equal(rows[0]?.eventName, 'ContributionReceived')
})

test('checkpoint updates can be read back per chain and source', () => {
  const database = openDatabase()
  saveCircleCheckpoint(database, {
    chainId: 5042002,
    sourceAddress: '0x0000000000000000000000000000000000000001',
    sourceKind: 'factory',
    startBlock: '0',
    nextBlock: '20',
    headBlock: '30',
    finalizedBlock: '25',
    confirmationDepth: 12,
    status: 'complete',
    error: null,
    lastBlockHash: '0xblock',
  })
  const row = database.prepare('SELECT next_block as nextBlock, finalized_block as finalizedBlock FROM circle_index_sources').get() as { nextBlock: string; finalizedBlock: string }
  assert.deepEqual(row, { nextBlock: '20', finalizedBlock: '25' })
})

test('cursor pagination preserves events sharing one block', () => {
  const database = openDatabase()
  const common = { chainId: 5042002, contractAddress: '0x0000000000000000000000000000000000000001', vaultAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault' as const, eventTopic: '0xtopic', blockNumber: '10', blockHash: '0xblock', confirmationState: 'finalized' as const }
  insertCircleEvents(database, [{ ...common, eventName: 'A', transactionHash: '0xtx1', logIndex: 1, argsJson: '{}' }, { ...common, eventName: 'B', transactionHash: '0xtx2', logIndex: 0, argsJson: '{}' }])
  const rows = readCircleEvents(database, { chainId: 5042002, vaultAddress: common.vaultAddress, cursorBlock: '10', cursorLogIndex: 1, limit: 10 })
  assert.deepEqual(rows.map(row => row.eventName), ['B'])
})
