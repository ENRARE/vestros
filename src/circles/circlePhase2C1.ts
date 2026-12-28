import type { CircleActivityRecord } from './circleActivity'

export type CircleRoundStatus = 'pending' | 'open' | 'paid' | 'recovery' | 'terminated' | 'unknown'
export type CircleProposalStatus = 'unknown' | 'pending' | 'approved' | 'executed' | 'expired' | 'invalidated' | 'stale' | 'ineligible'

export interface CircleRoundSnapshot {
  roundId: bigint
  requiredFunding: bigint
  contributed: bigint
  payout: bigint
  recipient: string
  contributionDeadline: bigint
  payoutDeadline: bigint
  status: number
  refunded: bigint
  paid: boolean
  memberContributed?: bigint
  memberRefunded?: bigint
}

export interface CirclePayoutProposalSnapshot {
  proposalNonce: bigint
  roundId: bigint
  recipient: string
  amount: bigint
  expiresAt: bigint
  createdAt: bigint
  executed: boolean
  cancelled: boolean
  termsHash: string
  signerSetVersion: bigint
  signerSetHash: string
  threshold: bigint
  recoveryEpoch: bigint
}

export interface CirclePolicySnapshot {
  threshold?: bigint
  signerCount?: bigint
  signerSetVersion?: bigint
  signerSetHash?: string
  approvalCount?: bigint
  proposalStatus?: number
}

export interface CircleGovernanceProposalActivity {
  proposalId: string
  pause?: boolean
  approvalsIndexed: number
  approvalSigners: string[]
  status: 'proposed' | 'approved' | 'executed' | 'invalidated'
  blockNumber?: string
}

export interface CircleSignerSetActivity {
  changeId: string
  approvalsIndexed: number
  approvalSigners: string[]
  status: 'proposed' | 'executed'
  executeAfter?: bigint
  blockNumber?: string
}

export interface CircleGovernanceProposalSnapshot {
  governanceNonce: bigint
  pause: boolean
  expiresAt: bigint
  createdAt: bigint
  executed: boolean
  cancelled: boolean
  termsHash: string
  signerSetVersion: bigint
  signerSetHash: string
  threshold: bigint
  recoveryEpoch: bigint
}

export interface CircleSignerSetChangeSnapshot {
  governanceNonce: bigint
  signerSetVersion: bigint
  previousSignerSetHash: string
  proposedSignerSetHash: string
  proposedThreshold: bigint
  approvalCount: bigint
  executeAfter: bigint
  executed: boolean
  cancelled: boolean
}

export interface CirclePhase2C1Input {
  round?: CircleRoundSnapshot
  policy?: CirclePolicySnapshot
  activity?: readonly CircleActivityRecord[]
  recoveryGracePeriod?: bigint
  nowSeconds?: bigint
}

export interface CirclePayoutActivity {
  proposalId: string
  approvalsIndexed: number
  approvalSigners: string[]
  status: 'proposed' | 'approved' | 'executed' | 'expired' | 'invalidated'
  blockNumber?: string
}

export interface CirclePhase2C1Projection {
  round: {
    status: CircleRoundStatus
    statusLabel: string
    recipient?: string
    requiredFunding?: bigint
    contributed?: bigint
    remainingFunding?: bigint
    progressBps?: bigint
    contributionDeadline?: bigint
    payoutDeadline?: bigint
  }
  proposal?: {
    proposalId: string
    approvalsIndexed: number
    approvals?: bigint
    threshold?: bigint
    status: CircleProposalStatus
    statusLabel: string
    expiresAt?: bigint
    recipient?: string
    amount?: bigint
  }
  governance: {
    proposal?: CircleGovernanceProposalActivity
    signerSetChange?: CircleSignerSetActivity
  }
  recovery: {
    eligibleAt?: bigint
    countdownSeconds?: bigint
    eligible: boolean
    basis: 'underfunded-contribution-deadline' | 'fully-funded-payout-grace' | 'unavailable'
    message: string
  }
  refunds: {
    roundRefunded?: bigint
    memberRefundable?: bigint
    refundEvents: number
    message: string
  }
  limitations: string[]
}

const ROUND_STATUS_LABELS: Record<number, [CircleRoundStatus, string]> = {
  0: ['pending', 'Pending'],
  1: ['open', 'Open'],
  2: ['paid', 'Paid'],
  3: ['recovery', 'Recovery'],
  4: ['terminated', 'Terminated'],
}

const PROPOSAL_STATUS_LABELS: Record<number, [CircleProposalStatus, string]> = {
  0: ['unknown', 'Unknown'],
  1: ['pending', 'Pending approval'],
  2: ['approved', 'Approved'],
  3: ['executed', 'Executed'],
  4: ['expired', 'Expired'],
  5: ['invalidated', 'Invalidated'],
  6: ['stale', 'Stale'],
  7: ['ineligible', 'Ineligible'],
}

function valueAt(value: unknown, key: string, index: number): unknown {
  if (Array.isArray(value)) return value[index]
  if (value && typeof value === 'object') return (value as Record<string, unknown>)[key]
  return undefined
}

function asBigInt(value: unknown): bigint | undefined {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value)
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value)
  return undefined
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function normalizeCircleRound(value: unknown, roundId: bigint): CircleRoundSnapshot | undefined {
  const requiredFunding = asBigInt(valueAt(value, 'requiredFunding', 0))
  const contributed = asBigInt(valueAt(value, 'contributed', 1))
  const payout = asBigInt(valueAt(value, 'payout', 2))
  const recipient = asString(valueAt(value, 'recipient', 3))
  const contributionDeadline = asBigInt(valueAt(value, 'contributionDeadline', 4))
  const payoutDeadline = asBigInt(valueAt(value, 'payoutDeadline', 5))
  const status = asBigInt(valueAt(value, 'status', 6))
  const refunded = asBigInt(valueAt(value, 'refunded', 7))
  const paid = asBoolean(valueAt(value, 'paid', 8))
  if (requiredFunding == null || contributed == null || payout == null || !recipient || contributionDeadline == null || payoutDeadline == null || status == null || refunded == null || paid == null) return undefined
  return { roundId, requiredFunding, contributed, payout, recipient, contributionDeadline, payoutDeadline, status: Number(status), refunded, paid }
}

export function normalizeCirclePayoutProposal(value: unknown): CirclePayoutProposalSnapshot | undefined {
  const proposalNonce = asBigInt(valueAt(value, 'proposalNonce', 0))
  const roundId = asBigInt(valueAt(value, 'roundId', 1))
  const recipient = asString(valueAt(value, 'recipient', 2))
  const amount = asBigInt(valueAt(value, 'amount', 3))
  const expiresAt = asBigInt(valueAt(value, 'expiresAt', 4))
  const createdAt = asBigInt(valueAt(value, 'createdAt', 5))
  const executed = asBoolean(valueAt(value, 'executed', 6))
  const cancelled = asBoolean(valueAt(value, 'cancelled', 7))
  const termsHash = asString(valueAt(value, 'termsHash', 8))
  const signerSetVersion = asBigInt(valueAt(value, 'signerSetVersion', 9))
  const signerSetHash = asString(valueAt(value, 'signerSetHash', 10))
  const threshold = asBigInt(valueAt(value, 'threshold', 11))
  const recoveryEpoch = asBigInt(valueAt(value, 'recoveryEpoch', 12))
  if (proposalNonce == null || roundId == null || !recipient || amount == null || expiresAt == null || createdAt == null || executed == null || cancelled == null || !termsHash || signerSetVersion == null || !signerSetHash || threshold == null || recoveryEpoch == null) return undefined
  return { proposalNonce, roundId, recipient, amount, expiresAt, createdAt, executed, cancelled, termsHash, signerSetVersion, signerSetHash, threshold, recoveryEpoch }
}

export function normalizeCircleGovernanceProposal(value: unknown): CircleGovernanceProposalSnapshot | undefined {
  const governanceNonce = asBigInt(valueAt(value, 'governanceNonce', 0))
  const pause = asBoolean(valueAt(value, 'pause', 1))
  const expiresAt = asBigInt(valueAt(value, 'expiresAt', 2))
  const createdAt = asBigInt(valueAt(value, 'createdAt', 3))
  const executed = asBoolean(valueAt(value, 'executed', 4))
  const cancelled = asBoolean(valueAt(value, 'cancelled', 5))
  const termsHash = asString(valueAt(value, 'termsHash', 6))
  const signerSetVersion = asBigInt(valueAt(value, 'signerSetVersion', 7))
  const signerSetHash = asString(valueAt(value, 'signerSetHash', 8))
  const threshold = asBigInt(valueAt(value, 'threshold', 9))
  const recoveryEpoch = asBigInt(valueAt(value, 'recoveryEpoch', 10))
  if (governanceNonce == null || pause == null || expiresAt == null || createdAt == null || executed == null || cancelled == null || !termsHash || signerSetVersion == null || !signerSetHash || threshold == null || recoveryEpoch == null) return undefined
  return { governanceNonce, pause, expiresAt, createdAt, executed, cancelled, termsHash, signerSetVersion, signerSetHash, threshold, recoveryEpoch }
}

export function normalizeCircleSignerSetChange(value: unknown): CircleSignerSetChangeSnapshot | undefined {
  const governanceNonce = asBigInt(valueAt(value, 'governanceNonce', 0))
  const signerSetVersion = asBigInt(valueAt(value, 'signerSetVersion', 1))
  const previousSignerSetHash = asString(valueAt(value, 'previousSignerSetHash', 2))
  const proposedSignerSetHash = asString(valueAt(value, 'proposedSignerSetHash', 3))
  const proposedThreshold = asBigInt(valueAt(value, 'proposedThreshold', 4))
  const approvalCount = asBigInt(valueAt(value, 'approvalCount', 5))
  const executeAfter = asBigInt(valueAt(value, 'executeAfter', 6))
  const executed = asBoolean(valueAt(value, 'executed', 7))
  const cancelled = asBoolean(valueAt(value, 'cancelled', 8))
  if (governanceNonce == null || signerSetVersion == null || !previousSignerSetHash || !proposedSignerSetHash || proposedThreshold == null || approvalCount == null || executeAfter == null || executed == null || cancelled == null) return undefined
  return { governanceNonce, signerSetVersion, previousSignerSetHash, proposedSignerSetHash, proposedThreshold, approvalCount, executeAfter, executed, cancelled }
}

function parseArgs(record: CircleActivityRecord): Record<string, unknown> | undefined {
  if (!record.argsJson) return undefined
  try {
    const value: unknown = JSON.parse(record.argsJson)
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
  } catch { return undefined }
}

function eventValue(record: CircleActivityRecord, key: string): string | undefined {
  return asString(parseArgs(record)?.[key])
}

function eventRoundId(record: CircleActivityRecord): bigint | undefined {
  return asBigInt(parseArgs(record)?.roundId)
}

function eventBoolean(record: CircleActivityRecord, key: string): boolean | undefined {
  const value = parseArgs(record)?.[key]
  return typeof value === 'boolean' ? value : undefined
}

function eventBigInt(record: CircleActivityRecord, key: string): bigint | undefined {
  return asBigInt(parseArgs(record)?.[key])
}

function orderedActivity(activity: readonly CircleActivityRecord[]): CircleActivityRecord[] {
  return [...activity].sort((left, right) => {
    const leftBlock = asBigInt(left.blockNumber) ?? 0n
    const rightBlock = asBigInt(right.blockNumber) ?? 0n
    return leftBlock < rightBlock ? -1 : leftBlock > rightBlock ? 1 : 0
  })
}

function proposalActivity(activity: readonly CircleActivityRecord[], roundId: bigint): CirclePayoutActivity | undefined {
  const proposals = new Map<string, CirclePayoutActivity>()
  for (const record of orderedActivity(activity)) {
    const proposalId = eventValue(record, 'proposalId')
    if (!proposalId) continue
    const existing = proposals.get(proposalId)
    if (!existing && record.type !== 'PayoutProposed') continue
    if (record.type === 'PayoutProposed' && eventRoundId(record) !== roundId) continue
    const current = existing ?? { proposalId, approvalsIndexed: 0, approvalSigners: [], status: 'proposed' as const }
    if (record.type === 'PayoutApproved') {
      const signer = eventValue(record, 'signer')
      if (signer && !current.approvalSigners.includes(signer.toLowerCase())) current.approvalSigners.push(signer.toLowerCase())
      current.approvalsIndexed = current.approvalSigners.length
      current.status = 'approved'
    } else if (record.type === 'PayoutExecuted') current.status = 'executed'
    else if (record.type === 'PayoutExpired') current.status = 'expired'
    else if (record.type === 'PayoutProposalInvalidated') current.status = 'invalidated'
    current.blockNumber = record.blockNumber ?? current.blockNumber
    proposals.set(proposalId, current)
  }
  return [...proposals.values()].sort((left, right) => (asBigInt(left.blockNumber) ?? 0n) > (asBigInt(right.blockNumber) ?? 0n) ? -1 : 1)[0]
}

function governanceActivity(activity: readonly CircleActivityRecord[]): CirclePhase2C1Projection['governance'] {
  const proposals = new Map<string, CircleGovernanceProposalActivity>()
  const signerSets = new Map<string, CircleSignerSetActivity>()
  for (const record of orderedActivity(activity)) {
    const proposalId = eventValue(record, 'proposalId')
    const changeId = eventValue(record, 'changeId')
    if (proposalId && (record.type === 'GovernanceProposalProposed' || proposals.has(proposalId))) {
      const current = proposals.get(proposalId) ?? { proposalId, approvalsIndexed: 0, approvalSigners: [], status: 'proposed' as const }
      if (record.type === 'GovernanceProposalProposed') current.pause = eventBoolean(record, 'pause')
      if (record.type === 'GovernanceProposalApproved') {
        const signer = eventValue(record, 'signer')
        if (signer && !current.approvalSigners.includes(signer.toLowerCase())) current.approvalSigners.push(signer.toLowerCase())
        current.approvalsIndexed = current.approvalSigners.length
        current.status = 'approved'
      } else if (record.type === 'GovernanceProposalExecuted') current.status = 'executed'
      else if (record.type === 'GovernanceProposalInvalidated') current.status = 'invalidated'
      current.blockNumber = record.blockNumber ?? current.blockNumber
      proposals.set(proposalId, current)
    }
    if (changeId && (record.type === 'SignerSetProposed' || signerSets.has(changeId))) {
      const current = signerSets.get(changeId) ?? { changeId, approvalsIndexed: 0, approvalSigners: [], status: 'proposed' as const }
      if (record.type === 'SignerSetProposed') current.executeAfter = eventBigInt(record, 'executeAfter')
      if (record.type === 'SignerSetApproved') {
        const signer = eventValue(record, 'signer')
        if (signer && !current.approvalSigners.includes(signer.toLowerCase())) current.approvalSigners.push(signer.toLowerCase())
        current.approvalsIndexed = current.approvalSigners.length
      } else if (record.type === 'SignerSetExecuted') current.status = 'executed'
      current.blockNumber = record.blockNumber ?? current.blockNumber
      signerSets.set(changeId, current)
    }
  }
  const latest = <T extends { blockNumber?: string }>(values: T[]): T | undefined => values.sort((left, right) => (asBigInt(left.blockNumber) ?? 0n) > (asBigInt(right.blockNumber) ?? 0n) ? -1 : 1)[0]
  return { proposal: latest([...proposals.values()]), signerSetChange: latest([...signerSets.values()]) }
}

function roundStatus(status: number | undefined): [CircleRoundStatus, string] {
  return status == null ? ['unknown', 'Unknown'] : ROUND_STATUS_LABELS[status] ?? ['unknown', 'Unknown']
}

function proposalStatus(status: number | undefined): [CircleProposalStatus, string] {
  return status == null ? ['unknown', 'Unknown'] : PROPOSAL_STATUS_LABELS[status] ?? ['unknown', 'Unknown']
}

export function projectCirclePhase2C1(input: CirclePhase2C1Input): CirclePhase2C1Projection {
  const round = input.round
  const [status, statusLabel] = roundStatus(round?.status)
  const requiredFunding = round?.requiredFunding
  const contributed = round?.contributed
  const remainingFunding = requiredFunding != null && contributed != null ? requiredFunding > contributed ? requiredFunding - contributed : 0n : undefined
  const progressBps = requiredFunding != null && requiredFunding > 0n && contributed != null ? (contributed >= requiredFunding ? 10_000n : contributed * 10_000n / requiredFunding) : undefined
  const now = input.nowSeconds ?? BigInt(Math.floor(Date.now() / 1000))
  const grace = input.recoveryGracePeriod ?? 72n * 60n * 60n
  let eligibleAt: bigint | undefined
  let basis: CirclePhase2C1Projection['recovery']['basis'] = 'unavailable'
  if (round && status === 'open') {
    if (round.contributed < round.requiredFunding) {
      eligibleAt = round.contributionDeadline + 1n
      basis = 'underfunded-contribution-deadline'
    } else {
      eligibleAt = round.payoutDeadline + grace + 1n
      basis = 'fully-funded-payout-grace'
    }
  }
  const eligible = eligibleAt != null && now >= eligibleAt
  const activity = input.activity ?? []
  const latest = round ? proposalActivity(activity, round.roundId) : undefined
  const governance = governanceActivity(activity)
  const [proposalState, proposalStateLabel] = proposalStatus(input.policy?.proposalStatus)
  const proposal = latest ? {
    proposalId: latest.proposalId,
    approvalsIndexed: latest.approvalsIndexed,
    approvals: input.policy?.approvalCount,
    threshold: input.policy?.threshold,
    status: input.policy?.proposalStatus == null ? (latest.status === 'approved' ? 'approved' as const : latest.status === 'proposed' ? 'pending' as const : latest.status) : proposalState,
    statusLabel: input.policy?.proposalStatus == null ? latest.status[0].toUpperCase() + latest.status.slice(1) : proposalStateLabel,
  } : undefined
  const refundEvents = activity.filter(record => record.type === 'ContributionRefunded' && eventRoundId(record) === round?.roundId).length
  const memberRefundable = round?.memberContributed != null && round.memberRefunded != null && round.memberContributed > round.memberRefunded ? round.memberContributed - round.memberRefunded : round?.memberContributed != null && round.memberRefunded != null ? 0n : undefined
  const recoveryMessage = !round ? 'Round data is unavailable from the vault.' : status !== 'open' ? `Round is ${statusLabel.toLowerCase()}; no new recovery boundary is projected.` : eligible ? 'Recovery boundary has passed; recovery remains a separate permissionless onchain action.' : basis === 'underfunded-contribution-deadline' ? 'Underfunded recovery becomes eligible after the contribution deadline.' : 'Fully funded payout recovery becomes eligible after the payout deadline and fixed grace period.'
  const limitations = ['The frozen ABI does not enumerate all members or signers.', 'Frequency and future-round rotation are shown only when encoded by a verified round read or draft context.', 'Activity records explain indexed history; direct vault and policy reads remain authoritative for balances and approval counts.']
  return {
    round: { status, statusLabel, recipient: round?.recipient, requiredFunding, contributed, remainingFunding, progressBps, contributionDeadline: round?.contributionDeadline, payoutDeadline: round?.payoutDeadline },
    proposal,
    governance,
    recovery: { eligibleAt, countdownSeconds: eligibleAt == null || eligible ? 0n : eligibleAt - now, eligible, basis, message: recoveryMessage },
    refunds: { roundRefunded: round?.refunded, memberRefundable, refundEvents, message: memberRefundable == null ? 'Connect a verified member wallet to calculate its unrefunded contribution.' : memberRefundable > 0n ? 'This wallet has an unrefunded contribution in the current round if the round is recoverable.' : 'No unrefunded contribution is reported for this wallet in the current round.' },
    limitations,
  }
}

export function roundStatusLabel(status: number | undefined): string { return roundStatus(status)[1] }
export function proposalStatusLabel(status: number | undefined): string { return proposalStatus(status)[1] }
