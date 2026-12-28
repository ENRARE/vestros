import { CalendarClock, CheckCircle2, Fingerprint, LockKeyhole, ShieldAlert } from 'lucide-react'
import { Card } from '@/components/ui/DesignSystem'
import type { CircleApiDraft, CircleAgreementApiResponse, CircleAgreementReadinessApi } from '@/circles/circleApi'

const utc = (seconds: number) => new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
const usdc = (raw: string) => {
  const padded = raw.padStart(7, '0')
  return `${padded.slice(0, -6)}.${padded.slice(-6).replace(/0+$/, '').padEnd(2, '0')}`
}

export function CircleRotationAgreementPanel({
  draft,
  agreement,
  readiness,
  busy,
  error,
  onValidate,
  onAccept,
}: {
  draft: CircleApiDraft
  agreement: CircleAgreementApiResponse | null
  readiness: CircleAgreementReadinessApi | null
  busy: boolean
  error: string
  onValidate: () => void
  onAccept: () => void
}) {
  const fiveMemberDraft = draft.memberLimit === 5 && draft.members.length === 5
  return <Card className="p-5 mt-5">
    <div className="flex items-start gap-3">
      <CalendarClock size={18} style={{ color: 'var(--accent)' }} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Five-member rotation agreement</h2><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Proposed offchain terms for review. This does not create a vault or authorize a transaction.</p></div>
          <span className="text-[11px] font-semibold px-2 py-1" style={{ background: 'var(--warning-dim)', color: 'var(--warning)', borderRadius: 'var(--radius-control)' }}>READ-ONLY PREVIEW</span>
        </div>
        {error && <div className="flex items-start gap-2 mt-4 p-3" style={{ background: 'var(--danger-dim)', borderRadius: 'var(--radius-control)' }}><ShieldAlert size={15} style={{ color: 'var(--danger)' }} /><p className="text-xs" style={{ color: 'var(--danger)' }}>{error}</p></div>}
        {!fiveMemberDraft && <div className="mt-4 p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p className="text-xs" style={{ color: 'var(--muted)' }}>The first Isusu engine requires exactly five members. This draft currently has {draft.members.length} members for a {draft.memberLimit}-member circle.</p></div>}
        {fiveMemberDraft && !agreement && <div className="mt-4"><button type="button" disabled={busy} onClick={onValidate} className="px-3 py-2 text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>{busy ? 'Validating agreement...' : 'Validate five-member agreement'}</button><p className="text-[11px] mt-2" style={{ color: 'var(--subtle)' }}>The backend will generate five explicit UTC rounds and check the frozen factory limits.</p></div>}
        {agreement && <div className="mt-5 grid gap-4">
          <div className="grid sm:grid-cols-3 gap-2 text-xs">
            <Meta label="Agreement version" value={`v${agreement.version}`} />
            <Meta label="Cadence" value={agreement.agreement.cadence === 'monthly-30-day' ? '30-day cadence' : 'Weekly'} />
            <Meta label="Factory compatibility" value={agreement.compatibility.ok ? 'Compatible with frozen factory' : 'Blocked by factory constraints'} tone={agreement.compatibility.ok ? 'success' : 'danger'} />
          </div>
          <div className="p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: 'var(--subtle)' }}>Agreement hash</p><p className="mono text-[11px] mt-1 break-all" style={{ color: 'var(--ink-2)' }}>{agreement.hash}</p></div>
          <div><p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Ordered payout recipients</p><div className="grid sm:grid-cols-5 gap-2 mt-2">{agreement.agreement.rotationRecipients.map((recipient, index) => <div key={`${recipient}-${index}`} className="p-2" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p className="text-[10px]" style={{ color: 'var(--subtle)' }}>Round {index + 1}</p><p className="mono text-[10px] truncate mt-1" title={recipient} style={{ color: 'var(--ink-2)' }}>{recipient.slice(0, 8)}...{recipient.slice(-4)}</p></div>)}</div></div>
          <div><p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Five-round timeline</p><div className="grid gap-2 mt-2">{agreement.agreement.rounds.map((round) => <div key={round.roundIndex} className="grid sm:grid-cols-[70px_1fr_1fr_1fr] gap-2 text-[11px] p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><span className="font-semibold" style={{ color: 'var(--ink)' }}>Round {round.roundIndex + 1}</span><span style={{ color: 'var(--muted)' }}>Recipient<br /><span className="mono" style={{ color: 'var(--ink-2)' }}>{round.recipient.slice(0, 8)}...{round.recipient.slice(-4)}</span></span><span style={{ color: 'var(--muted)' }}>Commit / payout<br /><span style={{ color: 'var(--ink-2)' }}>{usdc(round.contributionAmountRaw)} / {usdc(round.expectedTotalPayoutRaw)} USDC</span></span><span style={{ color: 'var(--muted)' }}>Deadlines<br /><span style={{ color: 'var(--ink-2)' }}>{utc(round.contributionDeadline)}<br />{utc(round.payoutDeadline)}</span></span></div>)}</div></div>
          <div><p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Signer responsibilities</p><div className="grid sm:grid-cols-3 gap-2 mt-2">{agreement.agreement.signerRoles.map((signer) => <div key={signer.address} className="p-2 text-[11px]" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p className="mono truncate" title={signer.address} style={{ color: 'var(--ink-2)' }}>{signer.address.slice(0, 8)}...{signer.address.slice(-4)}</p><p className="mt-1" style={{ color: 'var(--muted)' }}>{signer.role}</p></div>)}</div><p className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>Required approval threshold: {agreement.agreement.threshold}-of-{agreement.agreement.signerRoles.length}. These are proposed roles, not onchain signer-set changes.</p></div>
          <CompatibilityList errors={agreement.compatibility.errors} warnings={agreement.compatibility.warnings} />
          {readiness && <div className="p-3" style={{ background: readiness.ready ? 'var(--success-dim)' : 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold" style={{ color: readiness.ready ? 'var(--success)' : 'var(--ink)' }}>Acceptance readiness: {readiness.status.replace('_', ' ')}</p>{readiness.ready && <CheckCircle2 size={15} style={{ color: 'var(--success)' }} />}</div><div className="grid sm:grid-cols-2 gap-2 mt-2 text-[11px]" style={{ color: 'var(--muted)' }}><span>Members: {readiness.allMembersAccepted ? 'complete' : 'awaiting acceptance'}</span><span>Signers: {readiness.allSignersAccepted ? 'complete' : 'awaiting acceptance'}</span></div>{readiness.participants.map((participant) => <div key={participant.address} className="flex items-center justify-between gap-3 mt-2 text-[11px]"><span className="mono truncate" style={{ color: 'var(--ink-2)' }}>{participant.address.slice(0, 8)}...{participant.address.slice(-4)} · {participant.roles.join(', ')}</span><span style={{ color: participant.accepted ? 'var(--success)' : 'var(--warning)' }}>{participant.accepted ? 'accepted' : 'pending'}</span></div>)}{readiness.errors.filter((entry) => entry.code !== 'MEMBER_ACCEPTANCE_PENDING' && entry.code !== 'SIGNER_ACCEPTANCE_PENDING').map((entry) => <p key={entry.code} className="text-[11px] mt-2" style={{ color: 'var(--danger)' }}>{entry.message}</p>)}</div>}
          <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={busy || agreement.draftVersion !== agreement.currentDraftVersion} onClick={onValidate} className="px-3 py-2 text-xs font-semibold disabled:opacity-50" style={{ color: 'var(--muted)', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)' }}>{busy ? 'Refreshing...' : 'Revalidate current draft'}</button>{readiness && !readiness.participants.find((participant) => participant.address === agreement.agreement.creatorAddress)?.accepted && <button type="button" disabled={busy || !readiness.errors.every((entry) => entry.code !== 'STALE_AGREEMENT')} onClick={onAccept} className="px-3 py-2 text-xs font-semibold disabled:opacity-50" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}><Fingerprint size={13} className="inline mr-1" />Accept offchain agreement</button>}<span className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--subtle)' }}><LockKeyhole size={12} /> No financial action is available.</span></div>
        </div>}
      </div>
    </div>
  </Card>
}

function Meta({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'success' | 'danger' }) { return <div className="p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p style={{ color: 'var(--subtle)' }}>{label}</p><p className="font-semibold mt-1" style={{ color: tone === 'success' ? 'var(--success)' : tone === 'danger' ? 'var(--danger)' : 'var(--ink)' }}>{value}</p></div> }
function CompatibilityList({ errors, warnings }: { errors: Array<{ code: string; message: string }>; warnings: Array<{ code: string; message: string }> }) { return <div className="grid gap-1">{errors.map((entry) => <p key={entry.code} className="text-[11px]" style={{ color: 'var(--danger)' }}>Error: {entry.message}</p>)}{warnings.map((entry) => <p key={entry.code} className="text-[11px]" style={{ color: 'var(--warning)' }}>Note: {entry.message}</p>)}</div> }
