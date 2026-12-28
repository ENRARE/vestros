import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Copy, LockKeyhole, Plus, UserRound, X } from 'lucide-react'
import { Card, EmptyState, PageHeader } from '@/components/ui/DesignSystem'
import { CIRCLE_CHAIN_ID, CIRCLE_USDC_ADDRESS } from '@/circles/circleConfig'
import { circleApi, type CircleAgreementApiResponse, type CircleApiDraft } from '@/circles/circleApi'
import { CircleRotationAgreementPanel } from '@/circles/components/CircleRotationAgreementPanel'
import { CircleActivationPreflightPanel } from '@/circles/components/CircleActivationPreflightPanel'
import { useCircleAuth } from '@/circles/hooks/useCircleAuth'

type Invitation = { id: string; inviteeAddress: string; proposedRole: string; status: string; draftVersion: number; expiresAt: number }
const short = (value: string) => `${value.slice(0, 8)}...${value.slice(-6)}`
const statusStyle = (status: string) => ({ color: status === 'accepted' ? 'var(--success)' : status === 'pending' ? 'var(--warning)' : 'var(--muted)' })

export function CircleDraftPage() {
  const { id } = useParams<{ id: string }>()
  const auth = useCircleAuth()
  const [draft, setDraft] = useState<CircleApiDraft | null>(null)
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [agreement, setAgreement] = useState<CircleAgreementApiResponse | null>(null)
  const [invitee, setInvitee] = useState('')
  const [role, setRole] = useState<'member' | 'signer'>('member')
  const [error, setError] = useState('')
  const [agreementError, setAgreementError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [agreementBusy, setAgreementBusy] = useState(false)

  const refresh = useCallback(() => {
    if (!id) return
    setLoading(true)
    void Promise.all([
      circleApi.getDraft(id),
      circleApi.listInvitations(id),
      circleApi.getAgreement(id).catch(() => null),
    ]).then(([nextDraft, nextInvitations, nextAgreement]) => {
      setDraft(nextDraft)
      setInvitations(nextInvitations)
      setAgreement(nextAgreement)
    }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load the Circle draft.')).finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!auth.address) return
    const handle = window.setTimeout(refresh, 0)
    return () => window.clearTimeout(handle)
  }, [auth.address, refresh])

  const validateAgreement = () => {
    if (!id || !draft) return
    setAgreementBusy(true)
    setAgreementError('')
    void circleApi.validateAgreement(id, { chainId: CIRCLE_CHAIN_ID, usdcAddress: CIRCLE_USDC_ADDRESS, expectedDraftVersion: draft.version }).then((result) => { setAgreement(result); setNotice('Five-round agreement generated and checked against the frozen factory.') }).catch((reason) => setAgreementError(reason instanceof Error ? reason.message : 'Agreement validation failed.')).finally(() => setAgreementBusy(false))
  }

  const acceptAgreement = () => {
    if (!id || !agreement) return
    setAgreementBusy(true)
    setAgreementError('')
    void circleApi.acceptAgreement(id, { expectedVersion: agreement.version, expectedHash: agreement.hash }).then(() => { setNotice('Your wallet acceptance was recorded for this agreement version.'); refresh() }).catch((reason) => setAgreementError(reason instanceof Error ? reason.message : 'Agreement acceptance failed.')).finally(() => setAgreementBusy(false))
  }

  if (!auth.address) return <div className="px-6 py-6 max-w-3xl mx-auto w-full"><EmptyState icon={<LockKeyhole size={20} />} title="Authenticate to manage this draft" body="A connected wallet is not enough. Sign the Vestros Circle challenge to access creator controls." action={<button type="button" onClick={() => void auth.signIn().catch((reason) => setError(reason instanceof Error ? reason.message : 'Authentication failed.'))} className="px-4 py-2 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>{auth.loading ? 'Waiting for signature...' : 'Authenticate wallet'}</button>} /></div>

  const accepted = invitations.filter((item) => item.status === 'accepted').length
  const acceptedSigners = invitations.filter((item) => item.status === 'accepted' && item.proposedRole === 'signer').length
  const ready = Boolean(draft && accepted >= Math.max(0, draft.memberLimit - 1) && acceptedSigners >= draft.threshold)
  return <div className="px-6 py-6 max-w-5xl mx-auto w-full">
    <PageHeader title={draft?.name ?? 'Circle draft'} subtitle="Offchain draft coordination - not an onchain Circle" />
    <div className="flex items-center gap-2 text-xs mb-5" style={{ color: 'var(--warning)' }}><LockKeyhole size={14} /> Proposed members, signer roles, and agreement acceptance do not change contract permissions.</div>
    {error && <Card className="p-4 mb-4"><p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p></Card>}
    {notice && <Card className="p-4 mb-4"><p className="text-sm" style={{ color: 'var(--success)' }}>{notice}</p></Card>}
    <div className="grid lg:grid-cols-[1fr_1.3fr] gap-5">
      <Card className="p-5"><h2 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Proposed agreement</h2>{draft ? <div className="mt-4 grid gap-2 text-sm">{[['Contribution', `${draft.contributionAmount} USDC / ${draft.frequency}`], ['Invitations', `${accepted} of ${Math.max(0, draft.memberLimit - 1)} accepted`], ['Signer invitations', `${acceptedSigners} of ${draft.threshold} threshold`], ['Deadlines', `${draft.contributionDeadlineDays} / ${draft.payoutDeadlineDays} days`], ['Draft version', String(draft.version)], ['Invitation readiness', ready ? 'Offchain responses ready' : 'Awaiting responses']].map(([label, value]) => <div key={label} className="flex justify-between gap-3 border-b py-2" style={{ borderColor: 'var(--border)' }}><span style={{ color: 'var(--muted)' }}>{label}</span><span className="font-semibold text-right" style={{ color: ready ? 'var(--success)' : 'var(--ink)' }}>{value}</span></div>)}</div> : <p className="text-sm mt-3" style={{ color: 'var(--muted)' }}>{loading ? 'Loading...' : 'Draft unavailable.'}</p>}</Card>
      <Card className="p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Invite participants</h2><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Each invitation is restricted to one wallet.</p></div><UserRound size={18} style={{ color: 'var(--accent)' }} /></div><div className="flex flex-col sm:flex-row gap-2 mt-4"><input value={invitee} onChange={(event) => setInvitee(event.target.value)} placeholder="0x invitee wallet" className="min-w-0 flex-1 px-3 py-2.5 text-sm" style={{ background: 'var(--surface-muted)', border: '1px solid var(--border)', color: 'var(--ink)', borderRadius: 'var(--radius-control)' }} /><select value={role} onChange={(event) => setRole(event.target.value as 'member' | 'signer')} className="px-3 py-2.5 text-sm" style={{ background: 'var(--surface-muted)', border: '1px solid var(--border)', color: 'var(--ink)', borderRadius: 'var(--radius-control)' }}><option value="member">Member</option><option value="signer">Proposed signer</option></select><button type="button" onClick={() => { if (!id) return; void circleApi.createInvitation(id, { inviteeAddress: invitee, proposedRole: role, idempotencyKey: crypto.randomUUID() }).then((created) => { setInvitee(''); setNotice(`Invitation link created: ${window.location.origin}/circles/invite/${created.token}`); refresh() }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to create invitation.')) }} className="px-3 py-2.5 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}><Plus size={15} className="inline" /> Invite</button></div><div className="mt-5 grid gap-2">{invitations.length === 0 ? <p className="text-sm" style={{ color: 'var(--muted)' }}>No invitations yet.</p> : invitations.map((item) => <div key={item.id} className="flex items-center gap-3 p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><div className="min-w-0 flex-1"><p className="mono text-xs truncate" style={{ color: 'var(--ink)' }}>{short(item.inviteeAddress)}</p><p className="text-[11px] mt-1" style={statusStyle(item.status)}>{item.status.replace('_', ' ')} · {item.proposedRole} · v{item.draftVersion}</p></div>{!['revoked', 'expired', 'declined'].includes(item.status) && <select value={item.proposedRole} onChange={(event) => void circleApi.updateInvitationRole(item.id, event.target.value as 'member' | 'signer').then(() => refresh()).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to update role.'))} aria-label="Proposed role" className="text-xs px-2 py-1" style={{ background: 'var(--surface-elevated)', color: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)' }}><option value="member">Member</option><option value="signer">Signer</option></select>}{!['revoked', 'expired', 'declined'].includes(item.status) && <button type="button" aria-label="Revoke invitation" onClick={() => void circleApi.revokeInvitation(item.id).then(() => refresh()).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to revoke invitation.'))} style={{ color: 'var(--danger)' }}><X size={15} /></button>}<button type="button" aria-label="Copy invitation address" onClick={() => { void navigator.clipboard?.writeText(item.inviteeAddress); setNotice('Wallet address copied.') }} style={{ color: 'var(--muted)' }}><Copy size={14} /></button></div>)}</div></Card>
    </div>
    {draft && <CircleRotationAgreementPanel draft={draft} agreement={agreement} readiness={agreement?.readiness ?? null} busy={agreementBusy} error={agreementError} onValidate={validateAgreement} onAccept={acceptAgreement} />}
    {draft && agreement && <CircleActivationPreflightPanel agreement={agreement} readiness={agreement.readiness} currentDraftVersion={draft.version} />}
    <Link to="/circles" className="inline-block text-xs mt-6" style={{ color: 'var(--muted)' }}>Back to Circles</Link>
  </div>
}
