/* oxlint-disable react(set-state-in-effect) -- the effect synchronizes the view with the read-only backend. */
import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react'
import { circleApi } from '@/circles/circleApi'
import { activitySourceLabel, activityTypeLabel, syncStatusLabel, type CircleActivityResponse, type CircleSyncStatus } from '@/circles/circleActivity'
import { Button, EmptyState, StatusBadge } from '@/components/ui/DesignSystem'

export function CircleActivityTimeline({ vault, chainId, draftId }: { vault: string; chainId: number; draftId?: string }) {
  const [data, setData] = useState<CircleActivityResponse | null>(null)
  const [sync, setSync] = useState<CircleSyncStatus | null>(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setError(null)
    try { const query = `?chainId=${chainId}&limit=50${filter === 'all' ? '' : `&eventType=${encodeURIComponent(filter)}`}${draftId ? `&draftId=${encodeURIComponent(draftId)}` : ''}`; const [activity, status] = await Promise.all([draftId ? circleApi.circleActivity(vault, query) : circleApi.circleOnchainActivity(vault, query), circleApi.circleSync(vault, chainId)]); setData(activity); setSync(status) } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load Circle activity.') } finally { setLoading(false) }
  }, [vault, chainId, filter, draftId])
  useEffect(() => { const timer = window.setTimeout(() => { void load() }, 0); return () => window.clearTimeout(timer) }, [load])
  const records = data?.records ?? []
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Activity</h3><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{draftId ? 'Verified contract events and authorized offchain coordination.' : 'Verified contract events only. Add a draft context to include private coordination activity.'}</p></div>
      <div className="flex items-center gap-2"><select aria-label="Activity filter" value={filter} onChange={event => { setLoading(true); setFilter(event.target.value) }} className="text-xs px-2 py-2" style={{ background: 'var(--surface-muted)', color: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 'var(--radius-control)' }}><option value="all">All events</option><option value="ContributionReceived">Contributions</option><option value="PayoutExecuted">Payouts</option><option value="PayoutProposed">Payout proposals</option><option value="RoundRecoveryActivated">Recovery</option></select><Button size="sm" variant="ghost" onClick={() => { setLoading(true); void load() }} disabled={loading}><RefreshCw size={13} /></Button></div>
    </div>
    {sync && <div className="flex items-center gap-2 text-xs" style={{ color: sync.stale ? 'var(--warning)' : 'var(--muted)' }}><StatusBadge label={syncStatusLabel(sync)} variant={sync.stale ? 'warning' : 'success'} />{sync.headBlock && <span>Indexed through block {sync.nextBlock ?? sync.headBlock}. {sync.lag && sync.lag !== '0' ? `${sync.lag} blocks behind.` : 'No reported lag.'}</span>}</div>}
    {error && <div className="flex items-center gap-2 text-xs p-3" style={{ color: 'var(--danger)', background: 'var(--danger-dim)', borderRadius: 'var(--radius-control)' }}><AlertTriangle size={14} />{error}</div>}
    {loading ? <p className="text-sm" style={{ color: 'var(--muted)' }}>Loading verified activity…</p> : records.length === 0 ? <EmptyState icon={<Activity size={20} />} title="No indexed activity" body={sync?.stale ? 'The indexer has not synchronized this Circle yet.' : 'No supported events are available for this Circle.'} /> : <div className="divide-y" style={{ borderColor: 'var(--border)' }}>{records.map(record => <div key={record.id} className="py-3 flex items-start gap-3"><div className="mt-1 w-2 h-2 rounded-full" style={{ background: record.confirmationState === 'finalized' ? 'var(--success)' : 'var(--warning)' }} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{activityTypeLabel(record.type)}</p><StatusBadge label={activitySourceLabel(record.source)} variant="neutral" />{record.confirmationState === 'pending' && <StatusBadge label="Pending confirmation" variant="warning" />}</div><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{record.summary}</p><p className="text-[11px] mt-1 mono" style={{ color: 'var(--subtle)' }}>Block {record.blockNumber ?? '—'} · {record.transactionHash?.slice(0, 10) ?? 'transaction unavailable'}…</p></div></div>)}</div>}
  </div>
}
