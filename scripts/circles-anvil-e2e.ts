// @ts-nocheck
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  encodeAbiParameters,
  parseEventLogs,
  type Address,
  type Chain,
  type Hex,
} from 'viem'

const RPC_URL = process.env.CIRCLES_ANVIL_RPC ?? 'http://127.0.0.1:8547'
const CHAIN_ID = 5042002
const CANONICAL_USDC = '0x3600000000000000000000000000000000000000' as Address
const loadModule = (specifier: string) => new Function('specifier', 'return import(specifier)')(specifier)

const chain: Chain = {
  id: CHAIN_ID,
  name: 'Local Arc-compatible Anvil',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
}

function artifact(name: string) {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'contracts', 'out', `${name}.sol`, `${name}.json`), 'utf8')) as {
    abi: readonly unknown[]
    bytecode: { object: string }
    deployedBytecode: { object: string }
  }
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Circle Anvil E2E assertion failed: ${message}`)
}

async function mine(client: ReturnType<typeof createPublicClient>) {
  await client.request({ method: 'evm_mine' } as never)
}

async function main() {
  const publicClient = createPublicClient({ chain, transport: http(RPC_URL), cacheTime: 0 })
  const rpcAccounts = await publicClient.request({ method: 'eth_accounts' } as never) as Address[]
  check(rpcAccounts.length >= 5, 'Anvil must expose at least five unlocked accounts')
  const wallets = rpcAccounts.slice(0, 5).map((account) => createWalletClient({ account, chain, transport: http(RPC_URL) }))
  const accounts = wallets.map((wallet) => wallet.account!.address)
  check(await publicClient.getChainId() === CHAIN_ID, 'Anvil chain ID must match Arc Testnet guard')

  const tokenArtifact = artifact('MockERC20')
  const factoryArtifact = artifact('CircleFactory')
  await publicClient.request({ method: 'anvil_setCode', params: [CANONICAL_USDC, tokenArtifact.deployedBytecode.object] } as never)

  const tokenAbi = tokenArtifact.abi as readonly unknown[]
  const owner = wallets[0]
  const mint = async (address: Address, amount: bigint) => {
    const hash = await owner.writeContract({ address: CANONICAL_USDC, abi: tokenAbi as never, functionName: 'mint', args: [address, amount] } as never)
    await publicClient.waitForTransactionReceipt({ hash })
  }
  for (const account of accounts) await mint(account, 10_000_000n)

  const factoryHash = await owner.deployContract({ abi: factoryArtifact.abi as never, bytecode: factoryArtifact.bytecode.object as Hex, args: [CANONICAL_USDC] } as never)
  const factoryReceipt = await publicClient.waitForTransactionReceipt({ hash: factoryHash })
  const factoryLog = parseEventLogs({ abi: factoryArtifact.abi as never, logs: factoryReceipt.logs })
  check(factoryReceipt.contractAddress, 'factory deployment receipt must contain an address')
  const factory = factoryReceipt.contractAddress

  const now = BigInt((await publicClient.getBlock()).timestamp)
  const members = accounts.slice(0, 5)
  const signers = accounts.slice(0, 5)
  const rounds = {
    contribution: [now + 86_400n],
    payout: [now + 172_800n],
    recipients: [accounts[1]],
    payouts: [5_000_000n],
  }
  const configWithoutHash = {
    creator: accounts[0], members, signers, threshold: 3, settlementMode: 1,
    contributionAmount: 1_000_000n, roundContributionDeadlines: rounds.contribution,
    roundPayoutDeadlines: rounds.payout, roundCount: 1, roundRecipients: rounds.recipients,
    roundPayouts: rounds.payouts, proposalLifetime: 86_400, termsHash: `0x${'00'.repeat(32)}` as Hex,
  }
  const configTypes = [{ type: 'tuple', components: [
    { name: 'creator', type: 'address' }, { name: 'members', type: 'address[]' }, { name: 'signers', type: 'address[]' },
    { name: 'threshold', type: 'uint16' }, { name: 'settlementMode', type: 'uint8' }, { name: 'contributionAmount', type: 'uint128' },
    { name: 'roundContributionDeadlines', type: 'uint48[]' }, { name: 'roundPayoutDeadlines', type: 'uint48[]' }, { name: 'roundCount', type: 'uint32' },
    { name: 'roundRecipients', type: 'address[]' }, { name: 'roundPayouts', type: 'uint128[]' }, { name: 'proposalLifetime', type: 'uint48' }, { name: 'termsHash', type: 'bytes32' },
  ] }] as const
  const termsHash = keccak256(encodeAbiParameters(configTypes, [configWithoutHash] as never))
  const config = { ...configWithoutHash, termsHash }
  const createHash = await owner.writeContract({ address: factory, abi: factoryArtifact.abi as never, functionName: 'createCircle', args: [config] } as never)
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash })
  const created = parseEventLogs({ abi: factoryArtifact.abi as never, logs: createReceipt.logs }).find((entry) => entry.eventName === 'CircleCreated') as { args?: { circle?: Address } } | undefined
  check(created?.args?.circle, 'CircleCreated must expose the created vault')
  const vault = created.args.circle
  const vaultArtifact = artifact('CircleVault')
  const policyArtifact = artifact('CircleApprovalPolicy')
  const vaultAbi = vaultArtifact.abi as readonly unknown[]
  const policy = await publicClient.readContract({ address: vault, abi: vaultAbi as never, functionName: 'policy' } as never) as Address

  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    const acceptHash = await wallet.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'acceptTerms', args: [termsHash] } as never)
    await publicClient.waitForTransactionReceipt({ hash: acceptHash })
  }
  const activateHash = await owner.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'activate' } as never)
  await publicClient.waitForTransactionReceipt({ hash: activateHash })
  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    const approveHash = await wallet.writeContract({ address: CANONICAL_USDC, abi: tokenAbi as never, functionName: 'approve', args: [vault, 1_000_000n] } as never)
    await publicClient.waitForTransactionReceipt({ hash: approveHash })
    const contributeHash = await wallet.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'contribute', args: [0n, 1_000_000n] } as never)
    await publicClient.waitForTransactionReceipt({ hash: contributeHash })
  }
  const proposeHash = await owner.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'proposePayout', args: [0n] } as never)
  const proposeReceipt = await publicClient.waitForTransactionReceipt({ hash: proposeHash })
  const proposed = parseEventLogs({ abi: vaultAbi as never, logs: proposeReceipt.logs }).find((entry) => entry.eventName === 'PayoutProposed') as { args?: { proposalId?: Hex } } | undefined
  check(proposed?.args?.proposalId, 'PayoutProposed must expose a proposal ID')
  const policyAbi = policyArtifact.abi as readonly unknown[]
  for (const account of signers.slice(0, 3)) {
    const approveHash = await wallets[accounts.indexOf(account)].writeContract({ address: policy, abi: policyAbi as never, functionName: 'approvePayout', args: [proposed.args.proposalId] } as never)
    await publicClient.waitForTransactionReceipt({ hash: approveHash })
  }
  const executeHash = await owner.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'executePayout', args: [proposed.args.proposalId] } as never)
  const executeReceipt = await publicClient.waitForTransactionReceipt({ hash: executeHash })
  check(executeReceipt.status === 'success', `payout execution transaction must succeed, got ${executeReceipt.status}`)
  const executeEvents = parseEventLogs({ abi: vaultAbi as never, logs: executeReceipt.logs }).map((entry) => entry.eventName)
  check(executeEvents.includes('PayoutExecuted'), `payout receipt must emit PayoutExecuted, got ${executeEvents.join(',')}`)
  await mine(publicClient)
  await mine(publicClient)

  const dbPath = path.join(tmpdir(), `vestros-circles-anvil-${Date.now()}.sqlite`)
  process.env.GRANTHUB_DB_PATH = dbPath
  process.env.CIRCLE_INDEXER_FACTORY_TESTNET = factory
  process.env.CIRCLE_INDEXER_START_BLOCK_TESTNET = '0'
  process.env.CIRCLE_INDEXER_CONFIRMATIONS_TESTNET = '0'
  process.env.CIRCLE_INDEXER_BLOCK_RANGE = '100'
  const { db } = await loadModule('../server/db.ts')
  const { runCircleIndexerOnce } = await loadModule('../server/circleIndexer.ts')
  const { readCircleEvents, readCircleSources, readVerifiedCircleVaults } = await loadModule('../server/circleIndexStorage.ts')
  const initialRun = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  check(initialRun.status === 'complete', `indexer must complete, got ${JSON.stringify(initialRun)}`)
  const restartRun = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  check(restartRun.status === 'complete', 'restart run must complete')
  const verified = readVerifiedCircleVaults(db, CHAIN_ID)
  check(verified.some((row) => row.vaultAddress === vault.toLowerCase()), 'created vault must be provenance-verified')
  let catchupRuns = 0
  while (!readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 }).some((event) => event.eventName === 'PayoutExecuted') && catchupRuns < 3) {
    await mine(publicClient)
    const catchup = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
    check(catchup.status === 'complete', 'bounded catch-up scan must complete')
    catchupRuns += 1
  }
  const events = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 })
  const eventNames = new Set(events.map((event) => event.eventName))
  for (const expected of ['CircleActivated', 'ContributionReceived', 'PayoutProposed', 'PayoutExecuted']) check(eventNames.has(expected), `${expected} must be indexed from the real chain; received ${[...eventNames].sort().join(', ')}`)
  check(readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 }).length === events.length, 'restart must not duplicate logs')
  check(readCircleSources(db, CHAIN_ID).length >= 3, 'factory, vault, and policy checkpoints must persist')

  const snapshot = await publicClient.request({ method: 'evm_snapshot' } as never) as string
  const metadataA = keccak256('0x' + '11'.repeat(32) as Hex)
  const metadataAHash = await owner.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'setMetadataHash', args: [metadataA] } as never)
  const metadataAReceipt = await publicClient.waitForTransactionReceipt({ hash: metadataAHash })
  check(metadataAReceipt.status === 'success', `metadata A transaction must succeed, got ${metadataAReceipt.status}`)
  const metadataRun = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  const oldMetadata = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 }).filter((event) => event.eventName === 'MetadataHashUpdated')
  check(oldMetadata.length === 1, 'pre-reorg metadata event must be indexed')
  check(await publicClient.request({ method: 'evm_revert', params: [snapshot] } as never), 'Anvil snapshot must revert')
  const metadataB = keccak256('0x' + '22'.repeat(32) as Hex)
  const metadataBHash = await owner.writeContract({ address: vault, abi: vaultAbi as never, functionName: 'setMetadataHash', args: [metadataB] } as never)
  await publicClient.waitForTransactionReceipt({ hash: metadataBHash })
  const reorgRun = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  check(reorgRun.status === 'complete', 'post-reorg indexer run must complete')
  const canonicalMetadata = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 }).filter((event) => event.eventName === 'MetadataHashUpdated')
  check(canonicalMetadata.length === 1, 'orphaned metadata event must not remain in canonical activity')
  check(canonicalMetadata[0]?.argsJson.includes(metadataB.slice(2)), 'canonical metadata event must be the replacement log')

  const { handleCircleActivity } = await loadModule('../server/routes/circleActivity.ts')
  const localApi = (globalThis as any).Bun.serve({ port: 0, fetch: (request: Request) => handleCircleActivity(request, new URL(request.url), { database: db }) ?? Response.json({ error: 'not found' }, { status: 404 }) })
  try {
    const apiResponse = await fetch(`http://127.0.0.1:${localApi.port}/api/circles/${vault}/onchain-events?chainId=${CHAIN_ID}&limit=100`)
    check(apiResponse.headers.get('content-type')?.includes('application/json'), 'local API must return JSON, not SPA HTML')
    const apiText = await apiResponse.text()
    const apiBody = JSON.parse(apiText) as { records?: Array<{ type: string }> }
    check(apiResponse.ok && apiBody.records?.some((record) => record.type === 'PayoutExecuted'), 'local activity API must return indexed events')
  } finally {
    localApi.stop(true)
    db.close()
  }
  console.log(JSON.stringify({ factory, vault, policy, indexedEvents: events.length, eventNames: [...eventNames].sort(), runs: { initial: initialRun.status, restart: restartRun.status, catchup: catchupRuns }, reorg: { replaced: true, orphanedExcluded: true }, api: { json: true, onchainEvents: true }, database: dbPath, factoryLogCount: factoryLog.length }, null, 2))
}

await main()
process.exit(0)
