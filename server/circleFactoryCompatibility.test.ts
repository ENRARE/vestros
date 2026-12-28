import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeEventTopics, type Abi, type Log } from 'viem'
import v1Artifact from '../contracts/out/CircleFactory.sol/CircleFactory.json'
import v2Artifact from '../contracts/out/CircleFactoryV2Experimental.sol/CircleFactoryV2Experimental.json'
import { circleEventClassification, decodeCircleLog } from './circleEventDecoder.ts'

const eventFrom = (abi: Abi) => abi.find((entry) => entry.type === 'event' && entry.name === 'CircleCreated') as Extract<Abi[number], { type: 'event' }>
const args = [7n, '0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002'] as const

void test('legacy and experimental V2 factories expose the same CircleCreated event topic', () => {
  const v1Event = eventFrom(v1Artifact.abi as Abi)
  const v2Event = eventFrom(v2Artifact.abi as Abi)
  const v1Topic = encodeEventTopics({ abi: [v1Event], eventName: 'CircleCreated', args })[0]
  const v2Topic = encodeEventTopics({ abi: [v2Event], eventName: 'CircleCreated', args })[0]
  assert.equal(v1Topic, v2Topic)
  assert.equal(circleEventClassification('CircleCreated'), 'registration')
})

void test('the existing decoder can read a V2-shaped CircleCreated log without trusting an unconfigured address', () => {
  const event = eventFrom(v2Artifact.abi as Abi)
  const topics = encodeEventTopics({ abi: [event], eventName: 'CircleCreated', args })
  const decoded = decodeCircleLog({
    address: '0x0000000000000000000000000000000000000003',
    topics,
    data: '0x',
    blockNumber: 12n,
    blockHash: '0x' + '11'.repeat(32),
    transactionHash: '0x' + '22'.repeat(32),
    logIndex: 0,
  } as unknown as Log, 'factory')
  assert.equal(decoded?.eventName, 'CircleCreated')
  assert.equal(decoded?.sourceKind, 'factory')
  assert.equal(decoded?.args.circleId, 7n)
})
