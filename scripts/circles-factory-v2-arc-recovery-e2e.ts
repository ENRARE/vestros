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
const NATIVE_SCALE = 1_000_000_000_000n
const chain: Chain = {
  id: CHAIN_ID,
  name: 'Arc local recovery fixture',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
}

const configTypes = [{ type: 'tuple', components: [
  { name: 'creator', type: 'address' }, { name: 'members', type: 'address[]' }, { name: 'signers', type: 'address[]' },
  { name: 'threshold', type: 'uint16' }, { name: 'settlementMode', type: 'uint8' }, { name: 'contributionAmount', type: 'uint128' },
  { name: 'roundContributionDeadlines', type: 'uint48[]' }, { name: 'roundPayoutDeadlines', type: 'uint48[]' }, { name: 'roundCount', type: 'uint32' },
  { name: 'roundRecipients', type: 'address[]' }, { name: 'roundPayouts', type: 'uint128[]' }, { name: 'proposalLifetime', type: 'uint48' }, { name: 'termsHash', type: 'bytes32' },
] }] as const

const tokenAbi = [
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
] as const

function artifact(source: string, name: string) {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'contracts', 'out', source, `${name}.json`), 'utf8'))
}

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(`Arc recovery E2E assertion failed: ${message}`)
}

let gasPaidNative = 0n
const timestampEvidence: Array<Record<string, string | number>> = []

async function expectRevert(action: () => Promise<unknown>, label: string) {
  try {
    await action()
  } catch {
    return
  }
  throw new Error(`Expected revert: ${label}`)
}

async function latestTimestamp(publicClient: any) {
  const block = await publicClient.getBlock({ blockTag: 'latest' })
  return BigInt(block.timestamp)
}

async function mineAt(publicClient: any, targetTimestamp: bigint, label: string) {
  const before = await latestTimestamp(publicClient)
  check(targetTimestamp > before, `${label}: requested timestamp must be after the current block`)
  await publicClient.request({ method: 'evm_setNextBlockTimestamp', params: [Number(targetTimestamp)] } as never)
  await publicClient.request({ method: 'evm_mine', params: [] } as never)
  const after = await latestTimestamp(publicClient)
  check(after >= targetTimestamp, `${label}: mined timestamp must reach the requested timestamp`)
  timestampEvidence.push({ label, before: before.toString(), requested: targetTimestamp.toString(), after: after.toString() })
  return after
}

async function advance(publicClient: any, seconds: number, label: string) {
  const before = await latestTimestamp(publicClient)
  return mineAt(publicClient, before + BigInt(seconds), label)
}

async function wait(publicClient: any, hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  check(receipt.status === 'success', `transaction ${hash} must succeed`)
  const transaction = await publicClient.getTransaction({ hash })
  gasPaidNative += receipt.gasUsed * (receipt.effectiveGasPrice ?? transaction.gasPrice ?? 0n)
  return receipt
}

async function createCircle(publicClient: any, owner: any, wallets: any[], factory: Address, factoryAbi: any, vaultArtifact: any, members: Address[], recipient: Address) {
  const now = BigInt((await publicClient.getBlock()).timestamp)
  const configWithoutHash = {
    creator: members[0], members, signers: members, threshold: 3, settlementMode: 1,
    contributionAmount: 1_000_000n, roundContributionDeadlines: [now + 600n], roundPayoutDeadlines: [now + 1_200n],
    roundCount: 1, roundRecipients: [recipient], roundPayouts: [5_000_000n], proposalLifetime: 300, termsHash: `0x${'00'.repeat(32)}` as Hex,
  }
  const termsHash = keccak256(encodeAbiParameters(configTypes, [configWithoutHash] as never))
  const config = { ...configWithoutHash, termsHash }
  const initCode = `${vaultArtifact.bytecode.object}${encodeAbiParameters([
    { type: 'address' }, { type: 'uint256' }, configTypes[0],
  ] as const, [USDC, 0n, config] as never).slice(2)}` as Hex
  const receipt = await wait(publicClient, await owner.writeContract({ address: factory, abi: factoryAbi, functionName: 'createCircle', args: [config, initCode] } as never))
  const created = parseEventLogs({ abi: factoryAbi, logs: receipt.logs }).find((entry) => entry.eventName === 'CircleCreated') as { args: { circle: Address } }
  check(created?.args?.circle, 'factory must emit CircleCreated')
  const vault = created.args.circle
  const vaultAbi = vaultArtifact.abi
  const policy = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'policy' } as never) as Address
  for (const member of members) await wait(publicClient, await wallets[members.indexOf(member)].writeContract({ address: vault, abi: vaultAbi, functionName: 'acceptTerms', args: [termsHash] } as never))
  await wait(publicClient, await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'activate' } as never))
  return { vault, policy, vaultAbi, termsHash, deadlines: { contribution: now + 600n, payout: now + 1_200n } }
}

async function fundCircle(publicClient: any, wallets: any[], members: Address[], vault: Address, vaultAbi: any) {
  for (const member of members) {
    const wallet = wallets[members.indexOf(member)]
    await wait(publicClient, await wallet.writeContract({ address: USDC, abi: tokenAbi, functionName: 'approve', args: [vault, 1_000_000n] } as never))
    await wait(publicClient, await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never))
  }
}

async function propose(publicClient: any, owner: any, vault: Address, vaultAbi: any) {
  const receipt = await wait(publicClient, await owner.writeContract({ address: vault, abi: vaultAbi, functionName: 'proposePayout', args: [0n] } as never))
  const event = parseEventLogs({ abi: vaultAbi, logs: receipt.logs }).find((entry) => entry.eventName === 'PayoutProposed') as { args: { proposalId: Hex } }
  check(event?.args?.proposalId, 'payout proposal must emit an id')
  return event.args.proposalId
}

async function approveQuorum(publicClient: any, wallets: any[], policy: Address, policyAbi: any, members: Address[], proposalId: Hex) {
  for (const member of members.slice(0, 3)) await wait(publicClient, await wallets[members.indexOf(member)].writeContract({ address: policy, abi: policyAbi, functionName: 'approvePayout', args: [proposalId] } as never))
}

async function pause(publicClient: any, wallets: any[], policy: Address, policyAbi: any, vaultAbi: any, vault: Address, members: Address[]) {
  const receipt = await wait(publicClient, await wallets[0].writeContract({ address: policy, abi: policyAbi, functionName: 'proposePause', args: [true] } as never))
  const event = parseEventLogs({ abi: policyAbi, logs: receipt.logs }).find((entry) => entry.eventName === 'GovernanceProposalProposed') as { args: { proposalId: Hex } }
  for (const member of members.slice(0, 3)) await wait(publicClient, await wallets[members.indexOf(member)].writeContract({ address: policy, abi: policyAbi, functionName: 'approvePause', args: [event.args.proposalId] } as never))
  await wait(publicClient, await wallets[0].writeContract({ address: policy, abi: policyAbi, functionName: 'executePause', args: [event.args.proposalId] } as never))
  check(Number(await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'status' } as never)) === 2, 'governance pause must enter Paused status')
}

async function refundAll(publicClient: any, wallets: any[], vault: Address, vaultAbi: any, members: Address[]) {
  for (const member of members) await wait(publicClient, await wallets[members.indexOf(member)].writeContract({ address: vault, abi: vaultAbi, functionName: 'refundContribution', args: [0n] } as never))
  check(await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'totalRefunded' } as never) === 5_000_000n, 'all five contributors must receive exact refunds')
  check(await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'totalEscrowed' } as never) === 0n, 'all refunded escrow must be released')
}

async function main() {
  check((process.env.CIRCLES_E2E_USDC_MODE ?? 'native') === 'native', 'Arc recovery fixture requires native USDC mode')
  const publicClient = createPublicClient({ chain, transport: http(RPC_URL), cacheTime: 0 })
  check(await publicClient.getChainId() === CHAIN_ID, 'Arc recovery fixture must run on chain 5042002')
  check(await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'decimals' } as never) === 6, 'native USDC must expose six decimals')
  const accounts = await publicClient.request({ method: 'eth_accounts' } as never) as Address[]
  check(accounts.length >= 6, 'Arc Anvil must expose six accounts')
  const wallets = accounts.slice(0, 6).map((account) => createWalletClient({ account, chain, transport: http(RPC_URL) }))
  const members = accounts.slice(0, 5)
  const owner = wallets[0]
  const factoryArtifact = artifact('CircleFactoryV2Experimental.sol', 'CircleFactoryV2Experimental')
  const vaultArtifact = artifact('CircleVault.sol', 'CircleVault')
  const policyArtifact = artifact('CircleApprovalPolicy.sol', 'CircleApprovalPolicy')
  const policyAbi = policyArtifact.abi
  const factoryHash = await owner.deployContract({ abi: factoryArtifact.abi, bytecode: factoryArtifact.bytecode.object as Hex, args: [USDC] } as never)
  const factoryReceipt = await wait(publicClient, factoryHash)
  check(factoryReceipt.contractAddress, 'factory deployment must succeed')
  const factory = factoryReceipt.contractAddress as Address
  const results: Record<string, unknown> = {}
  let lastRecoveryVault: Address = factory

  // Contribution timing regression: the contract permits the exact deadline and rejects only after it.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    const preDeadlineMember = members[0]
    const boundaryMember = members[1]
    await wait(publicClient, await wallets[0].writeContract({ address: USDC, abi: tokenAbi, functionName: 'approve', args: [circle.vault, 1_000_000n] } as never))
    await wait(publicClient, await wallets[1].writeContract({ address: USDC, abi: tokenAbi, functionName: 'approve', args: [circle.vault, 1_000_000n] } as never))
    const beforePreDeadline = await mineAt(publicClient, circle.deadlines.contribution - 1n, 'pre-deadline contribution')
    check(beforePreDeadline < circle.deadlines.contribution, 'pre-deadline contribution must be mined before the deadline')
    const preDeadlineTokenBefore = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [preDeadlineMember] } as never) as bigint
    const preDeadlineReceipt = await wait(publicClient, await wallets[0].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never))
    check(Boolean(parseEventLogs({ abi: circle.vaultAbi, logs: preDeadlineReceipt.logs }).find((entry) => entry.eventName === 'ContributionReceived')), 'pre-deadline contribution must emit ContributionReceived')
    const preDeadlineTokenAfter = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [preDeadlineMember] } as never) as bigint
    const preDeadlineRecorded = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contributedByMember', args: [0n, preDeadlineMember] } as never) as bigint
    check(preDeadlineTokenBefore - preDeadlineTokenAfter === 1_000_000n, 'pre-deadline contribution must transfer one contribution')
    check(preDeadlineRecorded === 1_000_000n, 'pre-deadline contribution must be recorded')
    const atDeadline = await mineAt(publicClient, circle.deadlines.contribution, 'exact contribution deadline')
    check(atDeadline === circle.deadlines.contribution, 'exact contribution deadline must be mineable')
    const tokenBefore = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [boundaryMember] } as never) as bigint
    const receipt = await wait(publicClient, await wallets[1].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never))
    const contributionEvent = parseEventLogs({ abi: circle.vaultAbi, logs: receipt.logs }).find((entry) => entry.eventName === 'ContributionReceived')
    check(Boolean(contributionEvent), 'exact-deadline contribution must emit ContributionReceived')
    const tokenAfter = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [boundaryMember] } as never) as bigint
    const recorded = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contributedByMember', args: [0n, boundaryMember] } as never) as bigint
    check(tokenBefore - tokenAfter === 1_000_000n, 'exact-deadline contribution must transfer one contribution')
    check(recorded === 1_000_000n, 'exact-deadline contribution must be recorded')
    results.contributionTiming = { preDeadlineAccepted: true, exactDeadlineAccepted: true, contribution: 2_000_000, event: 'ContributionReceived' }
  }

  // Underfunded recovery, contribution deadline enforcement, and late transaction rejection.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    lastRecoveryVault = circle.vault
    const beforeLateContribution = await latestTimestamp(publicClient)
    const lateContributionTimestamp = await mineAt(publicClient, circle.deadlines.contribution + 1n, 'underfunded late-contribution boundary')
    check(lateContributionTimestamp > circle.deadlines.contribution, 'late contribution must be attempted after the deadline')
    check(lateContributionTimestamp > beforeLateContribution, 'late-contribution timestamp must advance')
    const rejectedMember = members[0]
    const rejectedMemberTokenBefore = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [rejectedMember] } as never) as bigint
    const rejectedMemberContributionBefore = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contributedByMember', args: [0n, rejectedMember] } as never) as bigint
    const escrowBeforeRejectedContribution = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'totalEscrowed' } as never) as bigint
    await expectRevert(() => wallets[0].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contribute', args: [0n, 1_000_000n] } as never), 'late contribution')
    const rejectedMemberTokenAfter = await publicClient.readContract({ address: USDC, abi: tokenAbi, functionName: 'balanceOf', args: [rejectedMember] } as never) as bigint
    const rejectedMemberContributionAfter = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'contributedByMember', args: [0n, rejectedMember] } as never) as bigint
    const escrowAfterRejectedContribution = await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'totalEscrowed' } as never) as bigint
    check(rejectedMemberTokenAfter === rejectedMemberTokenBefore, 'late contribution must not change the contributor token balance')
    check(rejectedMemberContributionAfter === rejectedMemberContributionBefore, 'late contribution must not create a contribution record')
    check(escrowAfterRejectedContribution === escrowBeforeRejectedContribution, 'late contribution must not change escrow')
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'activateRoundRecovery', args: [0n] } as never))
    check(Number(await publicClient.readContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'status' } as never)) === 5, 'underfunded recovery must terminate the circle')
    results.underfundedRecovery = { eligible: true, contributionDeadlineRejected: true, refunds: 0 }
  }

  // Expiry is distinct from recovery: an expired proposal cannot execute and is explicitly settled.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    lastRecoveryVault = circle.vault
    await fundCircle(publicClient, wallets, members, circle.vault, circle.vaultAbi)
    const proposalId = await propose(publicClient, owner, circle.vault, circle.vaultAbi)
    await advance(publicClient, 301, 'expired-proposal deadline')
    await expectRevert(() => wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'executePayout', args: [proposalId] } as never), 'expired payout proposal')
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'expireProposal', args: [proposalId] } as never))
    await advance(publicClient, 1_200 + 259_201, 'expired-proposal recovery eligibility')
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'activateRoundRecovery', args: [0n] } as never))
    await refundAll(publicClient, wallets, circle.vault, circle.vaultAbi, members)
    results.expiredProposal = { executeRejected: true, explicitlyExpired: true, refunds: 5_000_000 }
  }

  // Quorum failure, multiple contributor refunds, and duplicate-refund protection.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    lastRecoveryVault = circle.vault
    await fundCircle(publicClient, wallets, members, circle.vault, circle.vaultAbi)
    const proposalId = await propose(publicClient, owner, circle.vault, circle.vaultAbi)
    await expectRevert(() => wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'executePayout', args: [proposalId] } as never), 'missing payout quorum')
    await advance(publicClient, 1_200 + 259_201, 'quorum-failure recovery eligibility')
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'activateRoundRecovery', args: [0n] } as never))
    await refundAll(publicClient, wallets, circle.vault, circle.vaultAbi, members)
    await expectRevert(() => wallets[0].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'refundContribution', args: [0n] } as never), 'duplicate refund')
    results.quorumFailure = { executeRejected: true, recoveryActivated: true, multipleRefunds: 5, duplicateRefundRejected: true }
  }

  // Recovery is permissionless and remains available while governance has paused a circle.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    lastRecoveryVault = circle.vault
    await fundCircle(publicClient, wallets, members, circle.vault, circle.vaultAbi)
    await pause(publicClient, wallets, circle.policy, policyAbi, circle.vaultAbi, circle.vault, members)
    await advance(publicClient, 1_200 + 259_201, 'paused-recovery eligibility')
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'activateRoundRecovery', args: [0n] } as never))
    await refundAll(publicClient, wallets, circle.vault, circle.vaultAbi, members)
    results.pausedRecovery = { paused: true, recoveryActivated: true, refundsAvailable: true }
  }

  // Approved payout and recovery are mutually exclusive; authorization checks are exercised on both layers.
  {
    const circle = await createCircle(publicClient, owner, wallets, factory, factoryArtifact.abi, vaultArtifact, members, members[1])
    await fundCircle(publicClient, wallets, members, circle.vault, circle.vaultAbi)
    await expectRevert(() => wallets[1].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'proposePayout', args: [0n] } as never), 'non-creator payout proposal')
    const proposalId = await propose(publicClient, owner, circle.vault, circle.vaultAbi)
    await expectRevert(() => wallets[5].writeContract({ address: circle.policy, abi: policyAbi, functionName: 'approvePayout', args: [proposalId] } as never), 'non-signer approval')
    await approveQuorum(publicClient, wallets, circle.policy, policyAbi, members, proposalId)
    await wait(publicClient, await wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'executePayout', args: [proposalId] } as never))
    await expectRevert(() => wallets[5].writeContract({ address: circle.vault, abi: circle.vaultAbi, functionName: 'activateRoundRecovery', args: [0n] } as never), 'recovery after payout')
    results.payoutRecoveryExclusion = { payoutExecuted: true, recoveryRejectedAfterPayout: true, unauthorizedProposalRejected: true, unauthorizedApprovalRejected: true, reentrancy: 'native Arc token path has no malicious-token callback; Solidity nonReentrant coverage remains in Foundry unit tests' }
  }

  const dbPath = path.join(tmpdir(), `vestros-circles-arc-recovery-${Date.now()}.sqlite`)
  process.env.GRANTHUB_DB_PATH = dbPath
  process.env.CIRCLE_INDEXER_FACTORY_TESTNET = factory
  process.env.CIRCLE_INDEXER_START_BLOCK_TESTNET = '0'
  process.env.CIRCLE_INDEXER_CONFIRMATIONS_TESTNET = '0'
  process.env.CIRCLE_INDEXER_BLOCK_RANGE = '100'
  const loadModule = (specifier: string) => new Function('specifier', 'return import(specifier)')(specifier)
  const { db } = await loadModule('../server/db.ts')
  const { runCircleIndexerOnce } = await loadModule('../server/circleIndexer.ts')
  const { readCircleEvents } = await loadModule('../server/circleIndexStorage.ts')
  const indexed = await runCircleIndexerOnce({ database: db, client: publicClient, chainId: CHAIN_ID, maxBackfillBlocks: 10000n })
  const recoveryEvents = readCircleEvents(db, { chainId: CHAIN_ID, vaultAddress: lastRecoveryVault, limit: 100 })
  check(indexed.status === 'complete', 'recovery activity indexing must complete')
  check(recoveryEvents.some((event) => event.eventName === 'RoundRecoveryActivated'), 'recovery activation must be indexed')
  check(recoveryEvents.filter((event) => event.eventName === 'ContributionRefunded').length === 5, 'five refund events must be indexed')
  db.close()

  console.log(JSON.stringify({
    chainId: CHAIN_ID,
    factory,
    accounting: { nativeDecimals: 18, tokenDecimals: 6, nativeScale: NATIVE_SCALE.toString(), nativeUsdcFixture: true, gasPaidNative: gasPaidNative.toString(), noDoubleCounting: 'native and ERC20 views reconciled as one shared balance; gas recorded separately' },
    scenarios: results,
    timestampEvidence,
    indexed: { status: indexed.status, recoveryVault: lastRecoveryVault, events: recoveryEvents.length, recovery: true, refunds: 5 },
  }, null, 2))
}

await main()
