import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Database } from 'bun:sqlite'
import { ensureCircleIndexSchema, readCircleSources } from './circleIndexStorage.ts'
import { runCircleIndexerOnce, verifyCircleVaultProvenance } from './circleIndexer.ts'

test('does not create a Circle source when factory configuration is missing', async () => {
  const database = new Database(':memory:')
  ensureCircleIndexSchema(database)
  const result = await runCircleIndexerOnce({ database, client: { getChainId: async () => 5042002, getBlockNumber: async () => 10n } as never })
  assert.equal(result.indexedSources, 0)
  assert.equal(readCircleSources(database).length, 0)
})

test('rejects an RPC on the wrong chain before scanning', async () => {
  const database = new Database(':memory:')
  ensureCircleIndexSchema(database)
  const result = await runCircleIndexerOnce({ database, client: { getChainId: async () => 1 } as never })
  assert.match(result.error ?? '', /expected/)
})

test('requires the configured Circle factory and vault to use canonical Arc USDC', async () => {
  const factory = '0x0000000000000000000000000000000000000001' as `0x${string}`
  const vault = '0x0000000000000000000000000000000000000002' as `0x${string}`
  const policy = '0x0000000000000000000000000000000000000003' as `0x${string}`
  const canonical = '0x3600000000000000000000000000000000000000'
  const client = { readContract: async ({ address, functionName }: { address: string; functionName: string }) => {
    if (functionName === 'isCircle') return true
    if (functionName === 'usdc') return canonical
    if (functionName === 'factory') return factory
    if (functionName === 'policy') return policy
    if (functionName === 'circleVault') return vault
    if (functionName === 'creator') return factory
    return 1n
  } } as never
  assert.equal((await verifyCircleVaultProvenance(client, factory, vault)).ok, true)
  const malicious = { ...client, readContract: async ({ functionName }: { functionName: string }) => functionName === 'usdc' ? '0x0000000000000000000000000000000000000004' : (client as never).readContract({ address: factory, functionName }) } as never
  assert.equal((await verifyCircleVaultProvenance(malicious, factory, vault)).ok, false)
})
