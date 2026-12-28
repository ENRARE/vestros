import { createPublicClient, fallback, http, type Address, type PublicClient } from 'viem'
import { db } from './db'
import { calculateFinalizedHead, chunkBlockRange, serializeEventArgs, validateCircleChainId } from './circleIndexerUtils.ts'
import { CIRCLE_EVENT_INVENTORY, decodeCircleLog } from './circleEventDecoder.ts'
import { ingestCircleBatch, readCircleEventBlockHashes, readCircleSources, readVerifiedCircleVaults, reconcileCircleReorg, refreshCircleConfirmationState, saveCircleCheckpoint, saveVerifiedCircleVault, type CircleIndexSourceRow, type CircleIndexedEvent } from './circleIndexStorage.ts'
import type { Database } from 'bun:sqlite'

const CHAINS = { testnet: 5042002, mainnet: 5042 } as const
const CANONICAL_ARC_USDC: Record<number, string> = { 5042002: '0x3600000000000000000000000000000000000000', 5042: '0x3600000000000000000000000000000000000000' }
const ZERO = /^0x0{40}$/i
const activeRuns = new Map<number, Promise<CircleIndexerResult>>()

export interface CircleIndexerResult { indexedSources: number; indexedEvents: number; status: 'complete' | 'partial' | 'unavailable'; error?: string }
export interface CircleIndexerOptions { database?: Database; client?: PublicClient; chainId?: number; maxBackfillBlocks?: bigint }

function configuredFactory(chainId: number): Address | undefined {
  const value = chainId === CHAINS.testnet ? process.env.CIRCLE_INDEXER_FACTORY_TESTNET : process.env.CIRCLE_INDEXER_FACTORY_MAINNET
  return /^0x[0-9a-fA-F]{40}$/.test(value?.trim() ?? '') && !ZERO.test(value!.trim()) ? value!.trim() as Address : undefined
}

function startBlock(chainId: number): bigint | undefined {
  const value = chainId === CHAINS.testnet ? process.env.CIRCLE_INDEXER_START_BLOCK_TESTNET : process.env.CIRCLE_INDEXER_START_BLOCK_MAINNET
  if (!value?.trim()) return undefined
  try { const parsed = BigInt(value); return parsed >= 0n ? parsed : undefined } catch { return undefined }
}

function confirmations(chainId: number): number {
  const raw = chainId === CHAINS.testnet ? process.env.CIRCLE_INDEXER_CONFIRMATIONS_TESTNET : process.env.CIRCLE_INDEXER_CONFIRMATIONS_MAINNET
  const parsed = Number(raw ?? 12)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 12
}

function configuredClient(chainId: number): PublicClient {
  const urls = chainId === CHAINS.testnet
    ? [process.env.VITE_ARC_TESTNET_RPC?.trim() || 'https://rpc.testnet.arc.io', process.env.ARC_TESTNET_RPC_SECONDARY?.trim()].filter(Boolean) as string[]
    : [process.env.VITE_ARC_MAINNET_RPC?.trim() || 'https://rpc.mainnet.arc.io'].filter(Boolean)
  return createPublicClient({ chain: { id: chainId, name: chainId === CHAINS.testnet ? 'Arc Testnet' : 'Arc Mainnet', nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 }, rpcUrls: { default: { http: urls } } }, transport: fallback(urls.map(url => http(url, { retryCount: 0 })), { rank: false }) })
}

function errorText(error: unknown): string { return (error instanceof Error ? error.message : String(error)).slice(0, 240).replace(/https?:\/\/\S+/gi, '[provider]') }
async function withRetry<T>(task: () => Promise<T>): Promise<T> { let last: unknown; for (let attempt = 0; attempt < 3; attempt++) { try { return await task() } catch (error) { last = error; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1))) } } throw last }

const FACTORY_READ_ABI = [
  { type: 'function', name: 'isCircle', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'usdc', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
] as const
const VAULT_READ_ABI = [
  { type: 'function', name: 'factory', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'usdc', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'policy', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'creator', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'circleId', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
] as const
const POLICY_READ_ABI = [{ type: 'function', name: 'circleVault', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] }] as const

export async function verifyCircleVaultProvenance(client: PublicClient, factory: Address, vault: Address): Promise<{ ok: boolean; policy?: Address; creator?: Address; circleId?: bigint }> {
  try {
    const [registered, factoryUsdc, registeredFactory, vaultUsdc, policy, creator, circleId] = await Promise.all([
      client.readContract({ address: factory, abi: FACTORY_READ_ABI, functionName: 'isCircle', args: [vault] }),
      client.readContract({ address: factory, abi: FACTORY_READ_ABI, functionName: 'usdc' }),
      client.readContract({ address: vault, abi: VAULT_READ_ABI, functionName: 'factory' }),
      client.readContract({ address: vault, abi: VAULT_READ_ABI, functionName: 'usdc' }),
      client.readContract({ address: vault, abi: VAULT_READ_ABI, functionName: 'policy' }),
      client.readContract({ address: vault, abi: VAULT_READ_ABI, functionName: 'creator' }),
      client.readContract({ address: vault, abi: VAULT_READ_ABI, functionName: 'circleId' }),
    ])
    const policyVault = await client.readContract({ address: policy as Address, abi: POLICY_READ_ABI, functionName: 'circleVault' })
    const canonicalUsdc = CANONICAL_ARC_USDC[5042002]
    const ok = registered === true && String(registeredFactory).toLowerCase() === factory.toLowerCase() && String(factoryUsdc).toLowerCase() === canonicalUsdc && String(vaultUsdc).toLowerCase() === canonicalUsdc && String(policyVault).toLowerCase() === vault.toLowerCase()
    return ok ? { ok, policy: policy as Address, creator: creator as Address, circleId: circleId as bigint } : { ok: false }
  } catch { return { ok: false } }
}

async function scanSource(database: Database, client: PublicClient, chainId: number, source: CircleIndexSourceRow, address: Address, vaultAddress: Address | undefined, finalized: bigint, head: bigint, blockRange: bigint): Promise<number> {
  const existing = readCircleSources(database, chainId).find(row => row.sourceAddress === source.sourceAddress.toLowerCase() && row.sourceKind === source.sourceKind)
  let current = existing ? BigInt(existing.nextBlock) : BigInt(source.startBlock)
  const endHead = finalized
  if (existing) {
    const overlapStart = current > 2n ? current - 2n : BigInt(source.startBlock)
    const storedHashes = readCircleEventBlockHashes(database, chainId, address.toLowerCase(), overlapStart.toString(), (current - 1n).toString())
    for (const stored of storedHashes) {
      const block = await withRetry(() => client.getBlock({ blockNumber: BigInt(stored.blockNumber) }))
      if (block.hash.toLowerCase() !== stored.blockHash.toLowerCase()) {
        reconcileCircleReorg(database, chainId, address, stored.blockNumber, stored.blockNumber)
        current = BigInt(stored.blockNumber)
        break
      }
    }
    current = current > 2n ? current - 2n : BigInt(source.startBlock)
  }
  let indexed = 0
  const definitions = CIRCLE_EVENT_INVENTORY.filter(event => event.sourceKind === source.sourceKind)
  if (current > endHead) { saveCircleCheckpoint(database, { ...source, nextBlock: current.toString(), headBlock: head.toString(), finalizedBlock: finalized.toString(), status: 'complete' }); return 0 }
  while (current <= endHead) {
    const end = current + blockRange - 1n > endHead ? endHead : current + blockRange - 1n
    const records: CircleIndexedEvent[] = []
    for (const definition of definitions) {
      // Filter by the compiled event topic and decode with the same ABI below.
      // Some RPC implementations reject or mishandle ABI-object filters for
      // events with mixed indexed/non-indexed arguments (PayoutExecuted is a
      // concrete example), while topic filtering is the canonical JSON-RPC
      // representation and keeps the query exact.
      const logs = await withRetry(() => client.getLogs({ address, topics: [definition.topic], fromBlock: current, toBlock: end } as never))
      for (const log of logs) {
        const decoded = decodeCircleLog(log, source.sourceKind)
        if (!decoded || !log.blockNumber || !log.blockHash || !log.transactionHash || log.logIndex == null) continue
        records.push({ chainId, contractAddress: address, vaultAddress, sourceKind: source.sourceKind, eventName: decoded.eventName, eventTopic: decoded.eventTopic, blockNumber: log.blockNumber.toString(), blockHash: log.blockHash, transactionHash: log.transactionHash, logIndex: Number(log.logIndex), argsJson: serializeEventArgs(decoded.args), confirmationState: log.blockNumber <= finalized ? 'finalized' : 'pending' })
      }
    }
    const checkpoint = { ...source, nextBlock: (end + 1n).toString(), headBlock: head.toString(), finalizedBlock: finalized.toString(), status: 'running' as const }
    ingestCircleBatch(database, records, checkpoint)
    indexed += records.length
    current = end + 1n
  }
  saveCircleCheckpoint(database, { ...source, nextBlock: current.toString(), headBlock: head.toString(), finalizedBlock: finalized.toString(), status: 'complete' })
  refreshCircleConfirmationState(database, chainId, finalized.toString())
  return indexed
}

export async function runCircleIndexerOnce(options: CircleIndexerOptions = {}): Promise<CircleIndexerResult> {
  const chainId = options.chainId ?? CHAINS.testnet
  const active = activeRuns.get(chainId)
  if (active) return active
  const run = runCircleIndexer({ ...options, chainId }).finally(() => { activeRuns.delete(chainId) })
  activeRuns.set(chainId, run)
  return run
}

export async function runConfiguredCircleIndexersOnce(options: Omit<CircleIndexerOptions, 'chainId'> = {}): Promise<CircleIndexerResult[]> {
  return [CHAINS.testnet, CHAINS.mainnet].map(chainId => runCircleIndexerOnce({ ...options, chainId }))
    .reduce(async (results, current) => [...await results, await current], Promise.resolve([] as CircleIndexerResult[]))
}

async function runCircleIndexer(options: CircleIndexerOptions): Promise<CircleIndexerResult> {
  const database = options.database ?? db
  const chainId = options.chainId ?? CHAINS.testnet
  const client = options.client ?? configuredClient(chainId)
  try {
    const actualChain = await withRetry(() => client.getChainId())
    if (!validateCircleChainId(chainId, actualChain)) throw new Error(`Indexer RPC returned chain ${actualChain}; expected ${chainId}`)
  } catch (error) {
    return { indexedSources: readCircleSources(database, chainId).length, indexedEvents: 0, status: 'unavailable', error: errorText(error) }
  }
  const factory = configuredFactory(chainId)
  if (!factory) return { indexedSources: 0, indexedEvents: 0, status: 'unavailable', error: 'Circle factory is not configured for this chain' }
  try {
    const head = await withRetry(() => client.getBlockNumber())
    const finalized = calculateFinalizedHead(head, BigInt(confirmations(chainId)))
    const firstBlock = startBlock(chainId)
    if (firstBlock === undefined) return { indexedSources: 0, indexedEvents: 0, status: 'unavailable', error: 'Circle indexer start block is not configured' }
    const source: CircleIndexSourceRow = { chainId, sourceAddress: factory, sourceKind: 'factory', startBlock: firstBlock.toString(), nextBlock: firstBlock.toString(), headBlock: head.toString(), finalizedBlock: finalized.toString(), confirmationDepth: confirmations(chainId), status: 'pending', error: null, lastBlockHash: null }
    const indexedFactory = await scanSource(database, client, chainId, source, factory, undefined, finalized, head, BigInt(process.env.CIRCLE_INDEXER_BLOCK_RANGE ?? 2000))
    const factoryEvents = database.prepare<Record<string, unknown>, [number, string]>('SELECT args_json, block_number, tx_hash FROM circle_indexed_events WHERE chain_id=? AND contract_address=? AND event_name=\'CircleCreated\'').all(chainId, factory.toLowerCase())
    for (const row of factoryEvents) {
      const args = JSON.parse(String(row.args_json)) as { circle?: string; creator?: string; circleId?: string }
      if (!args.circle || !/^0x[0-9a-fA-F]{40}$/.test(args.circle)) continue
      const provenance = await verifyCircleVaultProvenance(client, factory, args.circle as Address)
      if (!provenance.ok) continue
      saveVerifiedCircleVault(database, { chainId, vaultAddress: args.circle, factoryAddress: factory, policyAddress: provenance.policy, creatorAddress: provenance.creator, circleId: provenance.circleId?.toString(), createdBlock: String(row.block_number), createdTxHash: String(row.tx_hash), status: 'verified' })
    }
    let indexedEvents = indexedFactory
    for (const vault of readVerifiedCircleVaults(database, chainId)) {
      const vaultSource: CircleIndexSourceRow = { chainId, sourceAddress: vault.vaultAddress, sourceKind: 'vault', startBlock: vault.createdBlock, nextBlock: vault.createdBlock, headBlock: head.toString(), finalizedBlock: finalized.toString(), confirmationDepth: confirmations(chainId), status: 'pending', error: null, lastBlockHash: null }
      indexedEvents += await scanSource(database, client, chainId, vaultSource, vault.vaultAddress as Address, vault.vaultAddress as Address, finalized, head, BigInt(process.env.CIRCLE_INDEXER_BLOCK_RANGE ?? 2000))
      if (vault.policyAddress) {
        const policySource: CircleIndexSourceRow = { ...vaultSource, sourceAddress: vault.policyAddress, sourceKind: 'policy', startBlock: vault.createdBlock, nextBlock: vault.createdBlock }
        indexedEvents += await scanSource(database, client, chainId, policySource, vault.policyAddress as Address, vault.vaultAddress as Address, finalized, head, BigInt(process.env.CIRCLE_INDEXER_BLOCK_RANGE ?? 2000))
      }
    }
    return { indexedSources: readCircleSources(database, chainId).length, indexedEvents, status: 'complete' }
  } catch (error) {
    return { indexedSources: readCircleSources(database, chainId).length, indexedEvents: 0, status: 'unavailable', error: errorText(error) }
  }
}

export function eventDefinitionsForSource(sourceKind: 'factory' | 'vault' | 'policy') { return CIRCLE_EVENT_INVENTORY.filter(event => event.sourceKind === sourceKind) }
export { chunkBlockRange, insertCircleEvents, serializeEventArgs }
