import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { isHex, type Address } from 'viem'
import { useReadContract } from 'wagmi'
import { CIRCLE_POLICY_ABI, CIRCLE_VAULT_ABI } from '@/circles/abis'
import { circleApi } from '@/circles/circleApi'
import type { CircleActivityRecord } from '@/circles/circleActivity'
import {
  normalizeCirclePayoutProposal,
  normalizeCircleGovernanceProposal,
  normalizeCircleSignerSetChange,
  projectCirclePhase2C1,
  proposalStatusLabel,
  type CirclePolicySnapshot,
  type CircleRoundSnapshot,
} from '@/circles/circlePhase2C1'
import { Card, MetricTile, StatusBadge } from '@/components/ui/DesignSystem'
import { fmtAddr, fmtDate, fmtUsdc } from '@/formatters'

const EMPTY_ADDRESS = '0x0000000000000000000000000000000000000000' as Address

function unixDate(value: bigint | undefined): string {
  return value == null ? '—' : fmtDate(Number(value))
}

function countdown(value: bigint | undefined): string {
  if (value == null) return 'Unavailable'
  if (value === 0n) return 'Eligible now'
  const days = value / 86_400n
  const hours = value % 86_400n / 3_600n
  return days > 0n ? `${days.toString()}d ${hours.toString()}h remaining` : `${hours.toString()}h remaining`
}

function statusVariant(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'Paid' || status === 'Approved' || status === 'Executed') return 'success'
  if (status === 'Recovery' || status === 'Pending approval' || status === 'Open') return 'warning'
  if (status === 'Expired' || status === 'Invalidated' || status === 'Terminated') return 'danger'
  if (status === 'Unknown') return 'neutral'
  return 'info'
}

function ReadOnlyNote({ children }: { children: ReactNode }) {
  return <p className="text-[11px] mt-4" style={{ color: 'var(--subtle)' }}>{children}</p>
}

export function CirclePhase2C1Panels({
  vault,
  chainId,
  policyAddress,
  round,
  recoveryGracePeriod,
  recoveryEpoch,
  walletAddress,
  policy,
}: {
  vault: Address
  chainId: number
  policyAddress?: Address
  round?: CircleRoundSnapshot
  recoveryGracePeriod?: bigint
  recoveryEpoch?: bigint
  walletAddress?: Address
  policy: CirclePolicySnapshot
}) {
  const [activity, setActivity] = useState<CircleActivityRecord[]>([])
  const [activityState, setActivityState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [nowSeconds, setNowSeconds] = useState(() => BigInt(Math.floor(Date.now() / 1000)))

  useEffect(() => {
    const timer = window.setInterval(() => setNowSeconds(BigInt(Math.floor(Date.now() / 1000))), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    circleApi.circleOnchainActivity(vault, `?chainId=${chainId}&limit=100`)
      .then((response) => {
        if (!active) return
        setActivity(response.records)
        setActivityState('ready')
      })
      .catch(() => {
        if (active) setActivityState('unavailable')
      })
    return () => { active = false }
  }, [chainId, vault])

  const projection = useMemo(() => projectCirclePhase2C1({
    round,
    policy,
    activity,
    recoveryGracePeriod,
    nowSeconds,
  }), [activity, nowSeconds, policy, recoveryGracePeriod, round])

  const proposalId = projection.proposal?.proposalId
  const proposalIdHex = proposalId && isHex(proposalId, { strict: false }) ? proposalId : undefined
  const policyAddressForRead = policyAddress ?? EMPTY_ADDRESS
  const proposalRead = useReadContract({
    address: vault,
    abi: CIRCLE_VAULT_ABI,
    functionName: 'proposal',
    args: proposalIdHex ? [proposalIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(proposalIdHex) },
  })
  const approvalCountRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'approvalCount',
    args: proposalIdHex ? [proposalIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && proposalIdHex) },
  })
  const proposalStatusRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'payoutProposalStatus',
    args: proposalIdHex ? [proposalIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && proposalIdHex) },
  })
  const governanceId = projection.governance.proposal?.proposalId
  const governanceIdHex = governanceId && isHex(governanceId, { strict: false }) ? governanceId : undefined
  const signerChangeId = projection.governance.signerSetChange?.changeId
  const signerChangeIdHex = signerChangeId && isHex(signerChangeId, { strict: false }) ? signerChangeId : undefined
  const governanceProposalRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'pauseProposal',
    args: governanceIdHex ? [governanceIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && governanceIdHex) },
  })
  const governanceApprovalCountRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'pauseApprovalCount',
    args: governanceIdHex ? [governanceIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && governanceIdHex) },
  })
  const governanceStatusRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'pauseProposalStatus',
    args: governanceIdHex ? [governanceIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && governanceIdHex) },
  })
  const signerSetChangeRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'signerSetChange',
    args: signerChangeIdHex ? [signerChangeIdHex] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && signerChangeIdHex) },
  })
  const connectedSignerRead = useReadContract({
    address: policyAddressForRead,
    abi: CIRCLE_POLICY_ABI,
    functionName: 'isSigner',
    args: walletAddress ? [walletAddress] : undefined,
    chainId,
    query: { enabled: Boolean(policyAddress && walletAddress) },
  })

  const directProposal = useMemo(() => normalizeCirclePayoutProposal(proposalRead.data), [proposalRead.data])
  const directApprovalCount = typeof approvalCountRead.data === 'bigint' ? approvalCountRead.data : undefined
  const directProposalStatus = typeof proposalStatusRead.data === 'number'
    ? proposalStatusRead.data
    : typeof proposalStatusRead.data === 'bigint' ? Number(proposalStatusRead.data) : undefined
  const proposalStatus = directProposalStatus == null ? projection.proposal?.statusLabel : proposalStatusLabel(directProposalStatus)
  const approvals = directApprovalCount ?? projection.proposal?.approvals
  const proposalThreshold = directProposal?.threshold ?? projection.proposal?.threshold ?? policy.threshold
  const progressBps = approvals != null && proposalThreshold != null && proposalThreshold > 0n
    ? approvals >= proposalThreshold ? 10_000n : approvals * 10_000n / proposalThreshold
    : undefined
  const directGovernanceProposal = useMemo(() => normalizeCircleGovernanceProposal(governanceProposalRead.data), [governanceProposalRead.data])
  const directSignerSetChange = useMemo(() => normalizeCircleSignerSetChange(signerSetChangeRead.data), [signerSetChangeRead.data])
  const governanceApprovals = typeof governanceApprovalCountRead.data === 'bigint' ? governanceApprovalCountRead.data : BigInt(projection.governance.proposal?.approvalsIndexed ?? 0)
  const governanceThreshold = directGovernanceProposal?.threshold ?? policy.threshold
  const governanceProgressBps = governanceThreshold != null && governanceThreshold > 0n
    ? governanceApprovals >= governanceThreshold ? 10_000n : governanceApprovals * 10_000n / governanceThreshold
    : undefined
  const directGovernanceStatus = typeof governanceStatusRead.data === 'number'
    ? governanceStatusRead.data
    : typeof governanceStatusRead.data === 'bigint' ? Number(governanceStatusRead.data) : undefined
  const governanceStatus = directGovernanceStatus == null
    ? projection.governance.proposal?.status === 'approved' ? 'Approved' : projection.governance.proposal?.status === 'executed' ? 'Executed' : projection.governance.proposal?.status === 'invalidated' ? 'Invalidated' : projection.governance.proposal ? 'Pending approval' : 'No proposal'
    : proposalStatusLabel(directGovernanceStatus)
  const signerChangeApprovals = directSignerSetChange?.approvalCount ?? BigInt(projection.governance.signerSetChange?.approvalsIndexed ?? 0)

  return (
    <div className="mt-5 space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <div className="flex items-center justify-between gap-3">
            <h4 className="display text-sm font-bold" style={{ color: 'var(--ink)' }}>Current round</h4>
            <StatusBadge label={projection.round.statusLabel} variant={statusVariant(projection.round.statusLabel)} />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-4">
            <MetricTile label="Contributed" value={projection.round.contributed == null ? '—' : `${fmtUsdc(projection.round.contributed)} USDC`} />
            <MetricTile label="Required" value={projection.round.requiredFunding == null ? '—' : `${fmtUsdc(projection.round.requiredFunding)} USDC`} />
          </div>
          <div className="mt-4">
            <div className="flex justify-between text-xs" style={{ color: 'var(--muted)' }}><span>Contribution progress</span><span>{projection.round.progressBps == null ? 'Unavailable' : `${(Number(projection.round.progressBps) / 100).toFixed(0)}%`}</span></div>
            <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: 'var(--border)' }}><div className="h-full rounded-full" style={{ width: `${Number(projection.round.progressBps ?? 0n) / 100}%`, background: 'var(--accent)' }} /></div>
          </div>
          <div className="mt-4 space-y-2 text-xs" style={{ color: 'var(--ink-2)' }}>
            <p>Upcoming recipient: <span className="mono">{projection.round.recipient ? fmtAddr(projection.round.recipient) : 'Unavailable'}</span></p>
            <p>Contribution deadline: {unixDate(projection.round.contributionDeadline)}</p>
            <p>Payout deadline: {unixDate(projection.round.payoutDeadline)}</p>
          </div>
          <ReadOnlyNote>Rotation frequency and future recipients are not enumerable in the frozen vault ABI. Draft terms are not treated as onchain facts.</ReadOnlyNote>
        </Card>
        <Card>
          <div className="flex items-center justify-between gap-3">
            <h4 className="display text-sm font-bold" style={{ color: 'var(--ink)' }}>Governance status</h4>
            <StatusBadge label={governanceStatus} variant={statusVariant(governanceStatus)} />
          </div>
          {projection.governance.proposal ? (
            <div className="mt-4 space-y-2 text-xs" style={{ color: 'var(--ink-2)' }}>
              <p>Pause proposal: <span className="mono">{fmtAddr(projection.governance.proposal.proposalId)}</span></p>
              <p>Requested state: {directGovernanceProposal?.pause == null ? projection.governance.proposal.pause == null ? 'Unavailable' : projection.governance.proposal.pause ? 'Paused' : 'Active' : directGovernanceProposal.pause ? 'Paused' : 'Active'}</p>
              <p>Approvals: {governanceApprovals.toString()} of {governanceThreshold == null ? 'unavailable' : governanceThreshold.toString()}</p>
              <p>Expires: {unixDate(directGovernanceProposal?.expiresAt)}</p>
              <p>Connected wallet signer: {typeof connectedSignerRead.data === 'boolean' ? connectedSignerRead.data ? 'Yes' : 'No' : 'Unavailable'}</p>
            </div>
          ) : <p className="text-sm mt-4" style={{ color: 'var(--muted)' }}>No verified pause or unpause proposal is present.</p>}
          <div className="mt-4 space-y-2 text-xs" style={{ color: 'var(--ink-2)' }}>
            <p>Signer-set change: {projection.governance.signerSetChange ? fmtAddr(projection.governance.signerSetChange.changeId) : 'Unavailable'}</p>
            <p>Recorded change approvals: {projection.governance.signerSetChange ? signerChangeApprovals.toString() : 'Unavailable'}</p>
            <p>Execute after: {unixDate(directSignerSetChange?.executeAfter ?? projection.governance.signerSetChange?.executeAfter)}</p>
            <p>Quorum progress: {governanceProgressBps == null ? 'Unavailable' : `${(Number(governanceProgressBps) / 100).toFixed(0)}%`}</p>
          </div>
          <ReadOnlyNote>Governance records are read-only here. Proposed offchain roles do not change the onchain signer set.</ReadOnlyNote>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h4 className="display text-sm font-bold" style={{ color: 'var(--ink)' }}>Collective signatures</h4>
            <StatusBadge label={proposalStatus ?? 'No proposal'} variant={statusVariant(proposalStatus ?? 'Unknown')} />
          </div>
          {projection.proposal ? (
            <>
              <div className="grid grid-cols-2 gap-3 mt-4">
                <MetricTile label="Approvals" value={approvals == null ? '—' : approvals.toString()} sub={proposalThreshold == null ? 'Threshold unavailable' : `of ${proposalThreshold.toString()} required`} accent />
                <MetricTile label="Signer set" value={policy.signerCount == null ? '—' : policy.signerCount.toString()} sub={policy.signerSetVersion == null ? 'Version unavailable' : `Version ${policy.signerSetVersion.toString()}`} />
              </div>
              <div className="mt-4">
                <div className="flex justify-between text-xs" style={{ color: 'var(--muted)' }}><span>Quorum progress</span><span>{progressBps == null ? 'Unavailable' : `${(Number(progressBps) / 100).toFixed(0)}%`}</span></div>
                <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: 'var(--border)' }}><div className="h-full rounded-full" style={{ width: `${Number(progressBps ?? 0n) / 100}%`, background: 'var(--success)' }} /></div>
              </div>
              <div className="mt-4 space-y-2 text-xs" style={{ color: 'var(--ink-2)' }}>
                <p>Proposal: <span className="mono">{fmtAddr(projection.proposal.proposalId)}</span></p>
                <p>Recipient: <span className="mono">{directProposal?.recipient ? fmtAddr(directProposal.recipient) : 'Unavailable'}</span></p>
                <p>Expires: {unixDate(directProposal?.expiresAt)}</p>
              </div>
            </>
          ) : <p className="text-sm mt-4" style={{ color: 'var(--muted)' }}>No verified payout proposal is present for the current round.</p>}
          <ReadOnlyNote>Signer identities are not enumerated by the policy ABI. Approval totals and proposal status are authoritative only when the direct policy reads succeed.</ReadOnlyNote>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h4 className="display text-sm font-bold" style={{ color: 'var(--ink)' }}>Recovery and refunds</h4>
            <StatusBadge label={projection.recovery.eligible ? 'Eligible' : 'Not eligible'} variant={projection.recovery.eligible ? 'warning' : 'neutral'} />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-4">
            <MetricTile label="Recovery" value={countdown(projection.recovery.countdownSeconds)} />
            <MetricTile label="Round refunded" value={projection.refunds.roundRefunded == null ? '—' : `${fmtUsdc(projection.refunds.roundRefunded)} USDC`} />
          </div>
          <p className="text-sm mt-4" style={{ color: 'var(--ink-2)' }}>{projection.recovery.message}</p>
          <div className="mt-4 space-y-2 text-xs" style={{ color: 'var(--ink-2)' }}>
            <p>Member contributed: {round?.memberContributed == null ? 'Unavailable' : `${fmtUsdc(round.memberContributed)} USDC`}</p>
            <p>Member refunded: {round?.memberRefunded == null ? 'Unavailable' : `${fmtUsdc(round.memberRefunded)} USDC`}</p>
            <p>Unclaimed member refund: {projection.refunds.memberRefundable == null ? 'Unavailable' : `${fmtUsdc(projection.refunds.memberRefundable)} USDC`}</p>
            <p>Recovery epoch: {recoveryEpoch == null ? 'Unavailable' : recoveryEpoch.toString()}</p>
            <p>Indexed refund records: {projection.refunds.refundEvents.toString()}</p>
          </div>
          <ReadOnlyNote>{projection.refunds.message} Recovery and refund transactions remain disabled in this workspace.</ReadOnlyNote>
        </Card>
      </div>
      <p className="text-[11px]" style={{ color: activityState === 'unavailable' ? 'var(--warning)' : 'var(--subtle)' }}>
        {activityState === 'loading' ? 'Loading verified activity context…' : activityState === 'unavailable' ? 'Activity indexer unavailable; direct onchain reads remain usable.' : 'Indexed activity is contextual only; direct vault and policy reads remain authoritative.'}
      </p>
    </div>
  )
}
