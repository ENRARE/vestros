import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LockKeyhole, Save } from 'lucide-react'
import { Card } from '@/components/ui/DesignSystem'
import { circleApi } from '@/circles/circleApi'
import { loadCircleDraft } from '@/circles/circleDraft'
import { useCircleAuth } from '@/circles/hooks/useCircleAuth'
import { validateCircleDraft } from '@/circles/circleValidation'

export function CircleBackendDraftPanel() {
  const auth = useCircleAuth(); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false)
  const save = () => { const draft = loadCircleDraft(); const errors = validateCircleDraft(draft); if (errors.length) { setMessage('Complete the local draft validation before syncing it.'); return }; setBusy(true); const payload = { ...draft, circleType: draft.type }; delete (payload as Partial<typeof payload>).type; void circleApi.createDraft(payload, `local-${draft.name}-${draft.startDate}-${draft.memberLimit}`).then((record) => { setMessage('Draft saved to the backend.'); window.location.assign(`/circles/drafts/${record.id}`) }).catch((reason) => setMessage(reason instanceof Error ? reason.message : 'Backend draft save failed.')).finally(() => setBusy(false)) }
  return <Card className="p-5 mt-5"><div className="flex items-start gap-3"><LockKeyhole size={17} style={{ color: 'var(--warning)' }} /><div className="flex-1"><h2 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Backend draft coordination</h2><p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>Local drafts remain available. Authenticate to save this draft on the shared backend and invite specific wallets.</p>{message && <p className="text-xs mt-3" style={{ color: message.includes('saved') ? 'var(--success)' : 'var(--danger)' }}>{message}</p>} {!auth.address ? <button type="button" onClick={() => void auth.signIn().catch((reason) => setMessage(reason instanceof Error ? reason.message : 'Authentication failed.'))} className="mt-4 px-3 py-2 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>{auth.loading ? 'Waiting for signature…' : 'Authenticate to sync draft'}</button> : <div className="flex flex-wrap items-center gap-3 mt-4"><button type="button" disabled={busy} onClick={save} className="px-3 py-2 text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}><Save size={14} className="inline mr-1" />{busy ? 'Saving…' : 'Save backend draft'}</button><Link to="/circles" className="text-xs" style={{ color: 'var(--muted)' }}>Cancel</Link></div>}</div></div></Card>
}
