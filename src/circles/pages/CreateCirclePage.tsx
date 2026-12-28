import { Link } from 'react-router-dom'
import { ArrowLeft, LockKeyhole } from 'lucide-react'
import { PageHeader } from '@/components/ui/DesignSystem'
import { CircleCreationWizard } from '@/circles/components/CircleCreationWizard'
import { CircleBackendDraftPanel } from '@/circles/components/CircleBackendDraftPanel'

export function CreateCirclePage() {
  return <div className="px-6 py-6 max-w-5xl mx-auto w-full"><Link to="/circles" className="inline-flex items-center gap-2 text-xs font-semibold mb-5" style={{ color: 'var(--muted)' }}><ArrowLeft size={14} /> Back to Circles</Link><PageHeader title="Create a circle" subtitle="Plan a group savings circle without creating financial state." /><div className="flex items-center gap-2 mb-6 text-xs" style={{ color: 'var(--warning)' }}><LockKeyhole size={14} /> Financial actions are disabled while the product is prepared for final review.</div><CircleCreationWizard /><CircleBackendDraftPanel /></div>
}
