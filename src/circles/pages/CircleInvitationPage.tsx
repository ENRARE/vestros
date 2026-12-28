import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert, LockKeyhole, XCircle } from 'lucide-react'
import { Card, EmptyState, PageHeader } from '@/components/ui/DesignSystem'
import { circleApi } from '@/circles/circleApi'
import { useCircleAuth } from '@/circles/hooks/useCircleAuth'

export function CircleInvitationPage() {
  const { token = '' } = useParams<{ token: string }>()
  const auth = useCircleAuth()
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof circleApi.previewInvitation>> | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!token) return
    void circleApi.previewInvitation(token).then(setPreview).catch((reason) => setError(reason instanceof Error ? reason.message : 'Invitation unavailable.'))
  }, [token])

  const act = (action: 'acceptInvitation' | 'declineInvitation') => {
    setError('')
    void circleApi[action](token).then((result) => setStatus(result.status)).catch((reason) => setError(reason instanceof Error ? reason.message : 'Invitation action failed.'))
  }
  const term = (value: unknown, fallback = '—') => typeof value === 'string' || typeof value === 'number' ? String(value) : fallback
  if (error && !preview) return <div className="px-6 py-6 max-w-3xl mx-auto w-full"><EmptyState icon={<CircleAlert size={20} />} title="Invitation unavailable" body={error} /></div>

  return <div className="px-6 py-6 max-w-2xl mx-auto w-full">
    <PageHeader title="Circle invitation" subtitle="Review an offchain participation proposal." />
    {error && preview && <div role="alert" className="mb-4 p-3 text-xs" style={{ background: 'var(--danger-dim)', color: 'var(--danger)', borderRadius: 'var(--radius-control)' }}>{error}</div>}
    {preview && <Card className="p-5">
      <h2 className="display text-xl font-bold" style={{ color: 'var(--ink)' }}>{term(preview.terms.name, 'Circle proposal')}</h2>
      <p className="text-sm mt-2" style={{ color: 'var(--muted)' }}>{term(preview.terms.description, '')}</p>
      <div className="grid gap-2 mt-5 text-sm">{[['Contribution', `${term(preview.terms.contributionAmount)} USDC / ${term(preview.terms.frequency)}`], ['Member limit', term(preview.terms.memberLimit)], ['Signer policy', `${term(preview.terms.threshold)}-of policy`], ['Agreement version', String(preview.draftVersion)]].map(([label, value]) => <div key={label} className="flex justify-between border-b py-2" style={{ borderColor: 'var(--border)' }}><span style={{ color: 'var(--muted)' }}>{label}</span><span className="font-semibold" style={{ color: 'var(--ink)' }}>{value}</span></div>)}</div>
      <div className="flex items-start gap-2 mt-5 p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><LockKeyhole size={15} style={{ color: 'var(--warning)' }} /><p className="text-xs" style={{ color: 'var(--muted)' }}>{preview.walletBinding} Accepting does not transfer USDC or create onchain membership.</p></div>
      {status ? <p className="flex items-center gap-2 text-sm mt-5" style={{ color: status === 'accepted' ? 'var(--success)' : 'var(--muted)' }}>{status === 'accepted' ? <CheckCircle2 size={16} /> : <XCircle size={16} />} Participation intention: {status}</p> : !auth.address ? <button type="button" onClick={() => void auth.signIn().catch((reason) => setError(reason instanceof Error ? reason.message : 'Authentication failed.'))} className="w-full mt-5 px-4 py-3 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>{auth.loading ? 'Waiting for wallet signature...' : 'Authenticate wallet to respond'}</button> : <div className="grid sm:grid-cols-2 gap-2 mt-5"><button type="button" onClick={() => act('acceptInvitation')} className="px-4 py-3 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>Accept participation</button><button type="button" onClick={() => act('declineInvitation')} className="px-4 py-3 text-sm font-semibold" style={{ color: 'var(--muted)', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)' }}>Decline</button></div>}
    </Card>}
    <Link to="/circles" className="inline-block text-xs mt-6" style={{ color: 'var(--muted)' }}>Back to Circles</Link>
  </div>
}
