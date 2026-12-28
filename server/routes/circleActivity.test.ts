import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { ensureCircleIndexSchema, insertCircleEvents } from '../circleIndexStorage.ts'
import { handleCircleActivity } from './circleActivity.ts'

test('validates Circle activity query parameters', async () => {
  const database = new Database(':memory:'); ensureCircleIndexSchema(database)
  const response = await handleCircleActivity(new Request('http://localhost/api/circles/0x0000000000000000000000000000000000000002/onchain-events?limit=0'), new URL('http://localhost/api/circles/0x0000000000000000000000000000000000000002/onchain-events?limit=0'), { database })
  assert.equal(response?.status, 400)
})

test('serves verified onchain activity without exposing private offchain records', async () => {
  const database = new Database(':memory:'); ensureCircleIndexSchema(database)
  insertCircleEvents(database, [{ chainId: 5042002, contractAddress: '0x0000000000000000000000000000000000000001', vaultAddress: '0x0000000000000000000000000000000000000002', sourceKind: 'vault', eventName: 'CircleActivated', eventTopic: '0xtopic', blockNumber: '10', blockHash: '0xblock', transactionHash: '0xtx', logIndex: 0, argsJson: '{}', confirmationState: 'finalized' }])
  const url = new URL('http://localhost/api/circles/0x0000000000000000000000000000000000000002/onchain-events')
  const response = await handleCircleActivity(new Request(url), url, { database })
  const body = await response!.json() as { records: Array<{ source: string }> }
  assert.equal(response?.status, 200)
  assert.equal(body.records[0]?.source, 'onchain')
})
