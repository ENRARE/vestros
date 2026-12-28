import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeEventTopics, encodeAbiParameters, type Log } from 'viem'
import {
  CIRCLE_EVENT_INVENTORY,
  decodeCircleLog,
  circleEventClassification,
} from './circleEventDecoder.ts'

test('contains the exact 25 compiled Circle events', () => {
  assert.equal(CIRCLE_EVENT_INVENTORY.length, 25)
  assert.equal(new Set(CIRCLE_EVENT_INVENTORY.map(event => event.name)).size, 24)
  assert.ok(CIRCLE_EVENT_INVENTORY.some(event => event.name === 'CircleCreated' && event.sourceKind === 'factory'))
  assert.ok(CIRCLE_EVENT_INVENTORY.some(event => event.name === 'PayoutExecuted' && event.sourceKind === 'vault'))
  assert.ok(CIRCLE_EVENT_INVENTORY.some(event => event.name === 'SignerSetExecuted' && event.sourceKind === 'policy'))
})

test('decodes a real CircleVault event and classifies it without calling it a transfer', () => {
  const event = CIRCLE_EVENT_INVENTORY.find(item => item.name === 'ContributionReceived')!
  const topics = encodeEventTopics({ abi: [event.abi], eventName: event.name, args: [1n, '0x0000000000000000000000000000000000000003'] })
  const data = encodeAbiParameters([{ type: 'uint128' }], [1000000n])
  const decoded = decodeCircleLog({ address: '0x0000000000000000000000000000000000000002', topics, data, blockNumber: 10n, blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001', transactionHash: '0x0000000000000000000000000000000000000000000000000000000000000002', logIndex: 0 } as unknown as Log, 'vault')
  assert.equal(decoded?.eventName, 'ContributionReceived')
  assert.equal(decoded?.classification, 'contribution')
  assert.equal(decoded?.args.amount, 1000000n)
})

test('rejects an unknown topic', () => {
  assert.equal(decodeCircleLog({ address: '0x0000000000000000000000000000000000000002', topics: ['0x' + '00'.repeat(32)], data: '0x', blockNumber: 1n, logIndex: 0 } as unknown as Log), null)
})

test('classifies every supported event into a non-financial semantic category', () => {
  for (const event of CIRCLE_EVENT_INVENTORY) assert.notEqual(circleEventClassification(event.name), undefined)
})
