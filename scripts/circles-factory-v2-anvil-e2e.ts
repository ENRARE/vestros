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
const USDC_NATIVE_SCALE = 1_000_000_000_000n
const USDC_MODE = process.env.CIRCLES_E2E_USDC_MODE ?? 'native'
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

export function selectFixtureAccounts(rpcAccounts: Address[], usdcMode: string) {
  check(usdcMode === 'native' || usdcMode === 'mock', 'CIRCLES_E2E_USDC_MODE must be native or mock')
  const requiredAccountCount = usdcMode === 'native' ? 6 : 5
  check(rpcAccounts.length >= requiredAccountCount, `Anvil must expose at least ${requiredAccountCount} test accounts; found ${rpcAccounts.length}`)
  return rpcAccounts.slice(0, requiredAccountCount)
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

const nativeTokenAbi = [
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
] as const

async function gasPaid(publicClient: any, receipt: any) {
  const gasPrice = receipt.effectiveGasPrice ?? (await publicClient.getTransaction({ hash: receipt.transactionHash })).gasPrice ?? 0n
  return receipt.gasUsed * gasPrice
}

async function main() {
  const publicClient = createPublicClient({ chain, transport: http(RPC_URL), cacheTime: 0 })
  const rpcAccounts = await publicClient.request({ method: 'eth_accounts' } as never) as Address[]
  const wallets = selectFixtureAccounts(rpcAccounts, USDC_MODE).map((account) => createWalletClient({ account, chain, transport: http(RPC_URL) }))
  const accounts = wallets.map((wallet) => wallet.account!.address)
  check(await publicClient.getChainId() === CHAIN_ID, 'chain ID must match Arc Testnet guard')

  const tokenArtifact = artifact('MockERC20.sol', 'MockERC20')
  const factoryArtifact = artifact('CircleFactoryV2Experimental.sol', 'CircleFactoryV2Experimental')
  const vaultArtifact = artifact('CircleVault.sol', 'CircleVault')
  const policyArtifact = artifact('CircleApprovalPolicy.sol', 'CircleApprovalPolicy')
  const tokenAbi = USDC_MODE === 'native' ? nativeTokenAbi : tokenArtifact.abi
  if (USDC_MODE === 'native') {
    check(await publicClient.getBytecode({ address: USDC }), 'Arc native USDC proxy must have runtime code')
    check(await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'decimals' } as never) === 6, 'Arc native USDC must expose six ERC20 decimals')
  }
  const owner = wallets[0]
  const mint = async (address: Address, amount: bigint) => {
    check(USDC_MODE === 'mock', 'mint is only valid for the explicit mock control fixture')
    const hash = await owner.writeContract({ address: USDC, abi: tokenAbi, functionName: 'mint', args: [address, amount] } as never)
    await publicClient.waitForTransactionReceipt({ hash })
  }
  if (USDC_MODE === 'mock') {
    for (const account of accounts) await mint(account, 10_000_000n)
  }
  const balance = async (address: Address) => ({
    native: await publicClient.getBalance({ address }),
    token: await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [address] } as never) as bigint,
  })
  const accounting = {
    mode: USDC_MODE,
    nativeDecimals: 18,
    tokenDecimals: 6,
    nativeScale: USDC_NATIVE_SCALE.toString(),
    gasPaidNative: 0n,
    contributions: [] as Array<Record<string, string>>,
  }
  if (USDC_MODE === 'native') {
    const untouchedAccount = accounts[5]
    check(untouchedAccount, 'native accounting fixture requires a sixth untouched account')
    const untouched = await balance(untouchedAccount)
    check(untouched.token === untouched.native / USDC_NATIVE_SCALE, 'Arc native/ERC20 shared balance must use 10^12 scaling')
    await publicClient.request({ method: 'anvil_setBalance', params: [untouchedAccount, '0x112210f4768db400'] } as never)
    const subunit = await balance(untouchedAccount)
    check(subunit.native % USDC_NATIVE_SCALE !== 0n, 'subunit fixture must leave a native remainder')
    check(subunit.token === subunit.native / USDC_NATIVE_SCALE, 'ERC20 balance must truncate native subunits at six decimals')
    accounting.sharedBalance = true
    accounting.untouchedAccount = { native: untouched.native.toString(), token: untouched.token.toString() }
    accounting.subunitTruncation = { native: subunit.native.toString(), token: subunit.token.toString(), remainder: (subunit.native % USDC_NATIVE_SCALE).toString() }
  } else {
    accounting.sharedBalance = false
    accounting.controlFixture = 'MockERC20 via anvil_setCode; not Arc accounting evidence'
  }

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

  const vaultBeforeFunding = await balance(vault)

  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    const hash = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'acceptTerms', args: [termsHash] } as never)
    await publicClient.waitForTransactionReceipt({ hash })
  }
  await publicClient.waitForTransactionReceipt({ hash: await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'activate' } as never) })
  for (const account of members) {
    const wallet = wallets[accounts.indexOf(account)]
    const approvalReceipt = await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: USDC, abi: tokenAbi, functionName: 'approve', args: [vault, 1_000_000n] } as never) })
    const before = await balance(account)
    const contributionReceipt = await publicClient.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never) })
    const after = await balance(account)
    accounting.gasPaidNative += await gasPaid(publicClient, approvalReceipt)
    accounting.gasPaidNative += await gasPaid(publicClient, contributionReceipt)
    accounting.contributions.push({ account, tokenBefore: before.token.toString(), tokenAfter: after.token.toString(), nativeBefore: before.native.toString(), nativeAfter: after.native.toString(), gasPaid: (await gasPaid(publicClient, contributionReceipt)).toString() })
    const vaultBalance = await balance(vault)
    if (USDC_MODE === 'native') check(vaultBalance.token === vaultBalance.native / USDC_NATIVE_SCALE, 'vault native/ERC20 balances must remain equivalent after contribution')
  }
  const vaultFunded = await balance(vault)
  check(vaultFunded.token === 5_000_000n, 'five contributions must fund five million token units')
  if (USDC_MODE === 'native') check(vaultFunded.native === vaultFunded.token * USDC_NATIVE_SCALE, 'vault native balance must equal ERC20 balance at 10^12 scale')
  check(vaultBeforeFunding.token === 0n, 'vault must start empty')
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
  accounting.gasPaidNative += await gasPaid(publicClient, payoutReceipt)
  const vaultAfterPayout = await balance(vault)
  check(vaultAfterPayout.token === 0n && (USDC_MODE === 'mock' || vaultAfterPayout.native === 0n), 'payout must empty the funded vault without double counting')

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
    accounting: { ...accounting, gasPaidNative: accounting.gasPaidNative.toString(), subunitTruncation: accounting.subunitTruncation ?? 'not applicable to mock control' },
  }, null, 2))
  process.exit(0)
}

if (import.meta.main) await main()
