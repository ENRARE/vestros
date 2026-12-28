import { CircleDashed, CircleCheck, CircleX, PauseCircle } from 'lucide-react'
import { CIRCLE_STATUS_LABELS } from '@/circles/types'

export function CircleStatusBadge({ status }: { status: number }) {
  const label = CIRCLE_STATUS_LABELS[status] ?? 'Unknown'
  const Icon = status === 1 || status === 4 ? CircleCheck : status === 2 ? PauseCircle : status === 3 || status === 5 ? CircleX : CircleDashed
  const color = status === 1 || status === 4 ? 'var(--success)' : status === 3 || status === 5 ? 'var(--danger)' : status === 2 ? 'var(--warning)' : 'var(--muted)'

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold" style={{ color, background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}>
      <Icon size={12} aria-hidden="true" />
      {label}
    </span>
  )
}
