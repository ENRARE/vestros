import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { isAddress, type Address } from 'viem'
import { ArrowLeft, CircleAlert, LockKeyhole } from 'lucide-react'
import { useAccount, useReadContract } from 'wagmi'
import { CIRCLE_CONFIG, CIRCLE_ZERO_ADDRESS } from '@/circles/circleConfig'
import { CIRCLE_FACTORY_ABI, CIRCLE_POLICY_ABI, CIRCLE_VAULT_ABI } from '@/circles/abis'
import { CircleStatusBadge } from '@/circles/components/CircleStatusBadge'
import { CircleActivityTimeline } from '@/circles/components/CircleActivityTimeline'
import { CirclePhase2C1Panels } from '@/circles/components/CirclePhase2C1Panels'
import { normalizeCircleRound, type CirclePolicySnapshot } from '@/circles/circlePhase2C1'
import { CIRCLE_STATUS_LABELS } from '@/circles/types'
import { Card, EmptyState, MetricTile, PageHeader } from '@/components/ui/DesignSystem'
import { fmtAddr, fmtUsdc } from '@/formatters'
import { ACTIVE_ARC_CHAIN } from '@/arcChains'

export function CircleDetailPage() {
  const { vault: vaultParam } = useParams<{ vault: string }>()
  const [searchParams] = useSearchParams()
  const vault = isAddress(vaultParam ?? '') ? vaultParam as Address : undefined
  const enabled = Boolean(vault)
  const address = vault ?? CIRCLE_ZERO_ADDRESS
  const { address: walletAddress } = useAccount()
  const [tab, setTab] = useState<'overview' | 'members' | 'schedule' | 'signatures' | 'activity' | 'settings'>('overview')

  const { data: creator } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'creator', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: policy } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'policy', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: status } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'status', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: currentRound } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'currentRoundId', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: contributionAmount } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'contributionAmount', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: totalEscrowed } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'totalEscrowed', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: vaultFactory } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'factory', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: vaultUsdc } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'usdc', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: registered } = useReadContract({ address: CIRCLE_CONFIG.factoryAddress ?? CIRCLE_ZERO_ADDRESS, abi: CIRCLE_FACTORY_ABI, functionName: 'isCircle', args: [address], chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && CIRCLE_CONFIG.readsEnabled } })
  const { data: isMember } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'isMember', args: walletAddress ? [walletAddress] : undefined, chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && Boolean(walletAddress) } })
  const { data: threshold } = useReadContract({ address: typeof policy === 'string' ? policy as Address : CIRCLE_ZERO_ADDRESS, abi: CIRCLE_POLICY_ABI, functionName: 'threshold', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof policy === 'string' } })
  const { data: roundData } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'round', args: typeof currentRound === 'bigint' ? [currentRound] : undefined, chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof currentRound === 'bigint' } })
  const { data: recoveryGracePeriod } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'RECOVERY_GRACE_PERIOD', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: recoveryEpoch } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'recoveryEpoch', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: signerCount } = useReadContract({ address: typeof policy === 'string' ? policy as Address : CIRCLE_ZERO_ADDRESS, abi: CIRCLE_POLICY_ABI, functionName: 'signerCount', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof policy === 'string' } })
  const { data: signerSetVersion } = useReadContract({ address: typeof policy === 'string' ? policy as Address : CIRCLE_ZERO_ADDRESS, abi: CIRCLE_POLICY_ABI, functionName: 'signerSetVersion', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof policy === 'string' } })
  const { data: signerSetHash } = useReadContract({ address: typeof policy === 'string' ? policy as Address : CIRCLE_ZERO_ADDRESS, abi: CIRCLE_POLICY_ABI, functionName: 'signerSetHash', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof policy === 'string' } })
  const { data: contributedByMember } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'contributedByMember', args: typeof currentRound === 'bigint' && walletAddress ? [currentRound, walletAddress] : undefined, chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof currentRound === 'bigint' && Boolean(walletAddress) } })
  const { data: refundedByMember } = useReadContract({ address, abi: CIRCLE_VAULT_ABI, functionName: 'refundedByMember', args: typeof currentRound === 'bigint' && walletAddress ? [currentRound, walletAddress] : undefined, chainId: ACTIVE_ARC_CHAIN.id, query: { enabled: enabled && typeof currentRound === 'bigint' && Boolean(walletAddress) } })

  if (!vault) {
    return <div className="px-6 py-6 max-w-3xl mx-auto w-full"><EmptyState icon={<CircleAlert size={20} />} title="Invalid circle address" body="Open a Circle using its checksummed vault address." /></div>
  }

  const statusNumber = typeof status === 'number' ? status : typeof status === 'bigint' ? Number(status) : undefined
  const round = typeof currentRound === 'bigint' ? normalizeCircleRound(roundData, currentRound) : undefined
  if (round && typeof contributedByMember === 'bigint') round.memberContributed = contributedByMember
  if (round && typeof refundedByMember === 'bigint') round.memberRefunded = refundedByMember
  const policySnapshot: CirclePolicySnapshot = {
    threshold: typeof threshold === 'bigint' ? threshold : undefined,
    signerCount: typeof signerCount === 'number' ? BigInt(signerCount) : typeof signerCount === 'bigint' ? signerCount : undefined,
    signerSetVersion: typeof signerSetVersion === 'number' ? BigInt(signerSetVersion) : typeof signerSetVersion === 'bigint' ? signerSetVersion : undefined,
    signerSetHash: typeof signerSetHash === 'string' ? signerSetHash : undefined,
  }
  const verified = CIRCLE_CONFIG.readsEnabled && registered === true && typeof vaultFactory === 'string' && vaultFactory.toLowerCase() === CIRCLE_CONFIG.factoryAddress?.toLowerCase() && typeof vaultUsdc === 'string'
  const tabs = ['overview', 'members', 'schedule', 'signatures', 'activity', 'settings'] as const

  return (
    <div className="px-6 py-6 max-w-5xl mx-auto w-full">
      <Link to="/circles" className="inline-flex items-center gap-2 text-xs font-semibold mb-5" style={{ color: 'var(--muted)' }}><ArrowLeft size={14} /> Back to Circles</Link>
      <PageHeader title={statusNumber === undefined ? 'Circle details' : CIRCLE_STATUS_LABELS[statusNumber] ?? 'Circle details'} subtitle={`${fmtAddr(vault)} · ${ACTIVE_ARC_CHAIN.name}`} action={<CircleStatusBadge status={statusNumber ?? 0} />} />
      {!verified && <Card className="p-4 mb-5"><p className="text-xs" style={{ color: 'var(--warning)' }}><LockKeyhole size={14} className="inline mr-2" />{CIRCLE_CONFIG.readsEnabled ? 'This vault is not verified as a registered Circle from the configured factory.' : 'Factory configuration is missing. This detail page is limited to direct read-only inspection.'}</p></Card>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <MetricTile label="Current round" value={typeof currentRound === 'bigint' ? currentRound.toString() : '—'} sub="Round index" />
        <MetricTile label="Contribution" value={typeof contributionAmount === 'bigint' ? `${fmtUsdc(contributionAmount)} USDC` : '—'} sub="Exact round amount" accent />
        <MetricTile label="Escrowed" value={typeof totalEscrowed === 'bigint' ? `${fmtUsdc(totalEscrowed)} USDC` : '—'} sub="Onchain liability view" />
      </div>
      <div className="flex gap-1 overflow-x-auto mb-5 border-b" style={{ borderColor: 'var(--border)' }}>{tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} className="px-3 py-2 text-xs font-semibold capitalize whitespace-nowrap" style={{ color: tab === item ? 'var(--ink)' : 'var(--muted)', borderBottom: tab === item ? '2px solid var(--accent)' : '2px solid transparent' }}>{item}</button>)}</div>
      <Card className="p-5">
        {tab === 'overview' && <>
        <h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Circle identity</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 text-sm">
          <div><p className="text-xs" style={{ color: 'var(--subtle)' }}>Creator</p><p className="mono mt-1" style={{ color: 'var(--ink-2)' }}>{typeof creator === 'string' ? fmtAddr(creator) : '—'}</p></div>
          <div><p className="text-xs" style={{ color: 'var(--subtle)' }}>Approval policy</p><p className="mono mt-1" style={{ color: 'var(--ink-2)' }}>{typeof policy === 'string' ? fmtAddr(policy) : '—'}</p></div>
          <div><p className="text-xs" style={{ color: 'var(--subtle)' }}>Settlement model</p><p className="mt-1" style={{ color: 'var(--ink-2)' }}>Onchain mode unavailable until read completes</p></div>
          <div><p className="text-xs" style={{ color: 'var(--subtle)' }}>Financial actions</p><p className="mt-1" style={{ color: 'var(--warning)' }}>Disabled pending audit and activation approval</p></div>
        </div>
        </>}
        {tab === 'members' && <><h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Members</h3><p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>The frozen vault ABI supports membership checks and invitations, but does not expose a member enumeration. No member list is invented here.</p><p className="text-sm mt-4" style={{ color: 'var(--ink-2)' }}>{walletAddress ? (isMember === true ? 'Connected wallet is a member.' : isMember === false ? 'Connected wallet is not a member.' : 'Membership check unavailable.') : 'Connect a wallet to check membership.'}</p><p className="text-xs mt-4" style={{ color: 'var(--subtle)' }}>Invitation acceptance and member administration require an authorized nonfinancial backend/indexer or a later contract write phase.</p></>}
        {tab === 'schedule' && <><h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Contribution and payout workspace</h3><p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>Read-only Phase 2C.2 status for the current round. Weekly or monthly rotation terms remain draft context unless a future contract exposes them directly.</p><CirclePhase2C1Panels vault={vault} chainId={ACTIVE_ARC_CHAIN.id} policyAddress={typeof policy === 'string' && isAddress(policy) ? policy : undefined} round={round} recoveryGracePeriod={typeof recoveryGracePeriod === 'bigint' ? recoveryGracePeriod : undefined} recoveryEpoch={typeof recoveryEpoch === 'bigint' ? recoveryEpoch : undefined} walletAddress={walletAddress} policy={policySnapshot} /></>}
        {tab === 'signatures' && <><h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Collective Signatures policy</h3><p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>{typeof threshold === 'bigint' ? `Threshold: ${threshold.toString()} signatures` : 'Threshold unavailable'} · Policy: {typeof policy === 'string' ? fmtAddr(policy) : '—'}</p><p className="text-xs mt-4" style={{ color: 'var(--subtle)' }}>Signer identity enumeration is not exposed by the policy ABI. Open Contribution and payout workspace for read-only quorum, proposal, recovery, and refund status.</p></>}
        {tab === 'activity' && <CircleActivityTimeline vault={vault} chainId={ACTIVE_ARC_CHAIN.id} draftId={searchParams.get('draftId') ?? undefined} />}
        {tab === 'settings' && <><h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Settings</h3><p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>Circle settings are read-only in Phase 2A. No write controls, financial commitments, or invitations are sent from this page.</p></>}
      </Card>
    </div>
  )
}
