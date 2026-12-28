// @ts-nocheck
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  parseEventLogs,
  type Address,
  type Chain,
  type Hex,
} from 'viem'

const RPC_URL = process.env.CIRCLES_ANVIL_RPC ?? 'http://127.0.0.1:8547'
const CHAIN_ID = 5042002
const USDC = '0x3600000000000000000000000000000000000000' as Address
const chain: Chain = {
  id: CHAIN_ID,
  name: 'Local Arc-compatible Anvil',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
}

function artifact(source: string, name: string) {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'contracts', 'out', source, `${name}.json`), 'utf8'))
}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(`CircleFactoryV2 Anvil E2E assertion failed: ${message}`)
}

function byteLength(value: string) {
  return (value.length - 2) / 2
}

const configTypes = [{ type: 'tuple', components: [
  { name: 'creator', type: 'address' }, { name: 'members', type: 'address[]' }, { name: 'signers', type: 'address[]' },
  { name: 'threshold', type: 'uint16' }, { name: 'settlementMode', type: 'uint8' }, { name: 'contributionAmount', type: 'uint128' },
  { name: 'roundContributionDeadlines', type: 'uint48[]' }, { name: 'roundPayoutDeadlines', type: 'uint48[]' }, { name: 'roundCount', type: 'uint32' },
  { name: 'roundRecipients', type: 'address[]' }, { name: 'roundPayouts', type: 'uint128[]' }, { name: 'proposalLifetime', type: 'uint48' }, { name: 'termsHash', type: 'bytes32' },
] }] as const

async function main() {
  const publicClient = createPublicClient({ chain, transport: http(RPC_URL), cacheTime: 0 })
  const rpcAccounts = await publicClient.request({ method: 'eth_accounts' } as never) as Address[]
  check(rpcAccounts.length >= 5, 'Anvil must expose five accounts')
  const wallets = rpcAccounts.slice(0, 5).map((account) => createWalletClient({ account, chain, transport: http(RPC_URL) }))
  const accounts = wallets.map((wallet) => wallet.account!.address)
  check(await publicClient.getChainId() === CHAIN_ID, 'chain ID must match Arc Testnet guard')

  const tokenArtifact = artifact('MockERC20.sol', 'MockERC20')
  const factoryArtifact = artifact('CircleFactoryV2Experimental.sol', 'CircleFactoryV2Experimental')
  const vaultArtifact = artifact('CircleVault.sol', 'CircleVault')
  const policyArtifact = artifact('CircleApprovalPolicy.sol', 'CircleApprovalPolicy')
  await publicClient.request({ method: 'anvil_setCode', params: [USDC, tokenArtifact.deployedBytecode.object] } as never)
  const tokenAbi = tokenArtifact.abi
  const owner = wallets[0]
  const mint = async (address: Address, amount: bigint) => {
    const hash = await owner.writeContract({ address: USDC, abi: tokenAbi, functionName: 'mint', args: [address, amount] } as never)
    await publicClient.waitForTransactionReceipt({ hash })
  }
  for (const account of accounts) await mint(account, 10_000_000n)

  const factoryHash = await owner.deployContract({ abi: factoryArtifact.abi, bytecode: factoryArtifact.bytecode.object as Hex, args: [USDC] } as never)
  const factoryReceipt = await publicClient.waitForTransactionReceipt({ hash: factoryHash })
  check(factoryReceipt.contractAddress, 'factory deployment must succeed under normal limits')
  const factory = factoryReceipt.contractAddress
  const now = BigInt((await publicClient.getBlock()).timestamp)
  const members = accounts.slice(0, 5)
  const configWithoutHash = {
    creator: accounts[0], members, signers: members, threshold: 3, settlementMode: 1,
    contributionAmount: 1_000_000n, roundContributionDeadlines: [now + 86_400n], roundPayoutDeadlines: [now + 172_800n],
    roundCount: 1, roundRecipients: [accounts[1]], roundPayouts: [5_000_000n], proposalLifetime: 86_400, termsHash: `0x${'00'.repeat(32)}` as Hex,
  }
  const termsHash = keccak256(encodeAbiParameters(configTypes, [configWithoutHash] as never))
  const config = { ...configWithoutHash, termsHash }
  const constructorArgs = encodeAbiParameters([
    { type: 'address' }, { type: 'uint256' }, configTypes[0],
  ] as const, [USDC, 0n, config] as never)
  const initCode = `${vaultArtifact.bytecode.object}${constructorArgs.slice(2)}` as Hex
  const createHash = await owner.writeContract({ address: factory, abi: factoryArtifact.abi, functionName: 'createCircle', args: [config, initCode] } as never)
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash })
  const createTransaction = await publicClient.getTransaction({ hash: createHash })
  check(createReceipt.status === 'success', 'factory create must succeed under normal limits')
  const created = parseEventLogs({ abi: factoryArtifact.abi, logs: createReceipt.logs }).find((entry) => entry.eventName === 'CircleCreated') as { args: { circle: Address } }
  check(created?.args?.circle, 'CircleCreated must expose the created vault')
  const vault = created.args.circle
  const vaultAbi = vaultArtifact.abi
  const policy = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'policy' } as never) as Address

  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    const hash = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'acceptTerms', args: [termsHash] } as never)
    await publicClient.waitForTransactionReceipt({ hash })
  }
  await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'activate' } as never) })
  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: USDC, abi: tokenAbi, functionName: 'approve', args: [vault, 1_000_000n] } as never) })
    await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never) })
  }
  const policyAbi = policyArtifact.abi
  const pauseProposalReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: policy, abi: policyAbi, functionName: 'proposePause', args: [true] } as never) })
  const pauseProposal = parseEventLogs({ abi: policyAbi, logs: pauseProposalReceipt.logs }).find((entry) => entry.eventName === 'GovernanceProposalProposed') as { args: { proposalId: Hex } }
  const pauseApprovalGas: string[] = []
  for (const account of members.slice(0, 3)) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: await wallets[accounts.indexOf(account)].writeContract({ address: policy, abi: policyAbi, functionName: 'approvePause', args: [pauseProposal.args.proposalId] } as never) })
    pauseApprovalGas.push(receipt.gasUsed.toString())
  }
  const pauseExecutionReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: policy, abi: policyAbi, functionName: 'executePause', args: [pauseProposal.args.proposalId] } as never) })
  const unpauseProposalReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: policy, abi: policyAbi, functionName: 'proposePause', args: [false] } as never) })
  const unpauseProposal = parseEventLogs({ abi: policyAbi, logs: unpauseProposalReceipt.logs }).find((entry) => entry.eventName === 'GovernanceProposalProposed') as { args: { proposalId: Hex } }
  for (const account of members.slice(0, 3)) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: await wallets[accounts.indexOf(account)].writeContract({ address: policy, abi: policyAbi, functionName: 'approvePause', args: [unpauseProposal.args.proposalId] } as never) })
    pauseApprovalGas.push(receipt.gasUsed.toString())
  }
  const unpauseExecutionReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: policy, abi: policyAbi, functionName: 'executePause', args: [unpauseProposal.args.proposalId] } as never) })
  const proposalReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'proposePayout', args: [0n] } as never) })
  const proposal = parseEventLogs({ abi: vaultAbi, logs: proposalReceipt.logs }).find((entry) => entry.eventName === 'PayoutProposed') as { args: { proposalId: Hex } }
  for (const account of members.slice(0, 3)) {
    await publicClient.waitForTransactionReceipt({ hash: await wallets[accounts.indexOf(account)].writeContract({ address: policy, abi: policyAbi, functionName: 'approvePayout', args: [proposal.args.proposalId] } as never) })
  }
  const payoutReceipt = await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'executePayout', args: [proposal.args.proposalId] } as never) })
  check(payoutReceipt.status === 'success', '3-of-5 payout must execute')

  const dbPath = path.join(tmpdir(), `vestros-circles-factory-v2-${Date.now()}.sqlite`)
  process.env.GRANTHUB_DB_PATH = dbPath
  process.env.CIRCLE_INDEXER_FACTORY_TESTNET = factory
  process.env.CIRCLE_INDEXER_START_BLOCK_TESTNET = '0'
  process.env.CIRCLE_INDEXER_CONFIRMATIONS_TESTNET = '0'
  process.env.CIRCLE_INDEXER_BLOCK_RANGE = '100'
  const loadModule = (specifier: string) => new Function('specifier', 'return import(specifier)')(specifier)
  const { db } = await loadModule('../server/db.ts')
  const { runCircleIndexerOnce } = await loadModule('../server/circleIndexer.ts')
  const { readCircleEvents, readCircleSources, readVerifiedCircleVaults } = await loadModule('../server/circleIndexStorage.ts')
  const initial = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  const restart = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  check(initial.status === 'complete' && restart.status === 'complete', 'indexer initial/restart must complete')
  check(readVerifiedCircleVaults(db, CHAIN_ID).some((row) => row.vaultAddress === vault.toLowerCase()), 'vault must pass provenance verification')
  const events = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 })
  for (const expected of ['CircleActivated', 'ContributionReceived', 'PayoutProposed', 'PayoutExecuted']) check(events.some((event) => event.eventName === expected), `${expected} must be indexed`)
  check(readCircleSources(db, CHAIN_ID).length >= 3, 'factory/vault/policy sources must checkpoint')

  const snapshot = await publicClient.request({ method: 'evm_snapshot' } as never) as string
  const metadataA = keccak256(`0x${'11'.repeat(32)}` as Hex)
  await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'setMetadataHash', args: [metadataA] } as never) })
  await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  check((await publicClient.request({ method: 'evm_revert', params: [snapshot] } as never)) === true, 'snapshot must revert')
  const metadataB = keccak256(`0x${'22'.repeat(32)}` as Hex)
  await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'setMetadataHash', args: [metadataB] } as never) })
  const reorg = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 1000n })
  const metadata = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: vault, limit: 100 }).filter((event) => event.eventName === 'MetadataHashUpdated')
  check(reorg.status === 'complete' && metadata.length === 1 && metadata[0].argsJson.includes(metadataB.slice(2)), 'reorg replacement must be canonical')

  const { handleCircleActivity } = await loadModule('../server/routes/circleActivity.ts')
  const localApi = (globalThis as any).Bun.serve({ port: 0, fetch: (request: Request) => handleCircleActivity(request, new URL(request.url), { database: db }) ?? Response.json({ error: 'not found' }, { status: 404 }) })
  try {
    const response = await fetch(`http://127.0.0.1:${localApi.port}/api/circles/${vault}/onchain-events?chainId=${CHAIN_ID}&limit=100`)
    const body = await response.json() as { records?: Array<{ type: string }> }
    check(response.ok && body.records?.some((record) => record.type === 'PayoutExecuted'), 'activity API must expose indexed payout')
  } finally {
    localApi.stop(true)
    db.close()
  }
  const policyRuntime = await publicClient.getBytecode({ address: policy })
  const vaultRuntime = await publicClient.getBytecode({ address: vault })
  console.log(JSON.stringify({
    factory,
    vault,
    policy,
    normalLimit: true,
    bytecode: {
      factoryCreation: byteLength(factoryArtifact.bytecode.object),
      factoryRuntime: byteLength(factoryArtifact.deployedBytecode.object),
      vaultInitCodeWithArgs: byteLength(initCode),
      vaultRuntime: vaultRuntime ? byteLength(vaultRuntime) : null,
      policyCreation: byteLength(policyArtifact.bytecode.object),
      policyRuntime: policyRuntime ? byteLength(policyRuntime) : null,
      createCalldata: byteLength(createTransaction.input),
    },
    gas: {
      factoryDeployment: factoryReceipt.gasUsed.toString(),
      circleCreation: createReceipt.gasUsed.toString(),
      governance: {
        pauseProposal: pauseProposalReceipt.gasUsed.toString(),
        approvals: pauseApprovalGas,
        pauseExecution: pauseExecutionReceipt.gasUsed.toString(),
        unpauseProposal: unpauseProposalReceipt.gasUsed.toString(),
        unpauseExecution: unpauseExecutionReceipt.gasUsed.toString(),
      },
      payout: payoutReceipt.gasUsed.toString(),
    },
    indexedEvents: events.length,
    restart: restart.status,
    reorg: { replaced: true, orphanedExcluded: true },
    api: { json: true, onchainEvents: true },
    database: dbPath,
  }, null, 2))
  process.exit(0)
}

await main()
