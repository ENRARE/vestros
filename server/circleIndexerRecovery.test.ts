import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { ensureCircleIndexSchema, ingestCircleBatch, markCircleEventsOrphaned, readCircleEvents, readCircleSources, saveCircleCheckpoint, refreshCircleConfirmationState, reconcileCircleReorg, type CircleIndexedEvent } from './circleIndexStorage.ts'

const baseEvent: CircleIndexedEvent = {
  chainId: 5042002, contractAddress: '0x0000000000000000000000000000000000000001', vaultAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault', eventName: 'PayoutProposed', eventTopic: '0xtopic', blockNumber: '10', blockHash: '0xold', transactionHash: '0xtx', logIndex: 0, argsJson: '{}', confirmationState: 'pending',
}
function db() { const database = new Database(':memory:'); ensureCircleIndexSchema(database); return database }
function checkpoint(nextBlock = '11'): Parameters<typeof saveCircleCheckpoint>[1] { return { chainId: 5042002, sourceAddress: baseEvent.contractAddress, sourceKind: 'vault', startBlock: '1', nextBlock, headBlock: '20', finalizedBlock: '8', confirmationDepth: 12, status: 'running', error: null, lastBlockHash: null } }

test('duplicate batches remain one event and checkpoint is advanced atomically', () => {
  const database = db()
  ingestCircleBatch(database, [baseEvent], checkpoint())
  ingestCircleBatch(database, [baseEvent], checkpoint())
  assert.equal(readCircleEvents(database, { chainId: 5042002, vaultAddress: baseEvent.vaultAddress!, limit: 10 }).length, 1)
  assert.equal(readCircleSources(database, 5042002)[0]?.nextBlock, '11')
})

test('reorg reconciliation marks events after the divergence as orphaned and rewinds checkpoint', () => {
  const database = db()
  ingestCircleBatch(database, [baseEvent], checkpoint())
  reconcileCircleReorg(database, 5042002, baseEvent.contractAddress, '10', '10')
  assert.equal(readCircleEvents(database, { chainId: 5042002, vaultAddress: baseEvent.vaultAddress!, limit: 10 }).length, 0)
  assert.equal(readCircleSources(database, 5042002)[0]?.nextBlock, '10')
})

test('confirmation refresh promotes only events at or before the finalized block', () => {
  const database = db()
  ingestCircleBatch(database, [baseEvent, { ...baseEvent, blockNumber: '15', transactionHash: '0xtx2' }], checkpoint('16'))
  refreshCircleConfirmationState(database, 5042002, '12')
  const rows = database.prepare<{ confirmation_state: string; block_number: string }, []>('SELECT confirmation_state, block_number FROM circle_indexed_events ORDER BY block_number').all()
  assert.deepEqual(rows, [{ confirmation_state: 'finalized', block_number: '10' }, { confirmation_state: 'pending', block_number: '15' }])
})

test('orphan marking is chain and contract scoped', () => {
  const database = db()
  ingestCircleBatch(database, [baseEvent], checkpoint())
  markCircleEventsOrphaned(database, 5042, baseEvent.contractAddress, '0')
  assert.equal(readCircleEvents(database, { chainId: 5042002, vaultAddress: baseEvent.vaultAddress!, limit: 10 }).length, 1)
})
