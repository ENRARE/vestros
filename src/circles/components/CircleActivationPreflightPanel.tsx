import { AlertTriangle, CheckCircle2, CircleHelp, LockKeyhole } from 'lucide-react'
import { Card } from '@/components/ui/DesignSystem'
import { CIRCLE_CHAIN_ID, CIRCLE_CONFIG, CIRCLE_USDC_ADDRESS } from '@/circles/circleConfig'
import { buildCircleActivationPreflight, type CirclePreflightFinding, type CirclePreflightStatus } from '@/circles/circlePreflight'
import type { CircleAgreementApiResponse, CircleAgreementReadinessApi } from '@/circles/circleApi'

const tone = (status: CirclePreflightStatus) => status === 'passed'
  ? { color: 'var(--success)', background: 'var(--success-dim)' }
  : status === 'blocked'
    ? { color: 'var(--danger)', background: 'var(--danger-dim)' }
    : status === 'warning'
      ? { color: 'var(--warning)', background: 'var(--warning-dim)' }
      : { color: 'var(--muted)', background: 'var(--surface-muted)' }

const icon = (status: CirclePreflightStatus) => status === 'passed' ? <CheckCircle2 size={14} /> : status === 'blocked' ? <AlertTriangle size={14} /> : <CircleHelp size={14} />
const shortHash = (value: string | null) => value ? `${value.slice(0, 14)}...${value.slice(-10)}` : 'Unavailable'
const usdc = (raw: string) => {
  const padded = raw.padStart(7, '0')
  return `${padded.slice(0, -6)}.${padded.slice(-6).replace(/0+$/, '').padEnd(2, '0')}`
}

export function CircleActivationPreflightPanel({ agreement, readiness, currentDraftVersion }: { agreement: CircleAgreementApiResponse; readiness: CircleAgreementReadinessApi | null; currentDraftVersion: number }) {
  const result = buildCircleActivationPreflight({
    agreement: agreement.agreement,
    agreementHash: agreement.hash,
    compatibility: agreement.compatibility,
    readiness,
    currentDraftVersion,
    runtime: { chainId: CIRCLE_CHAIN_ID, usdcAddress: CIRCLE_USDC_ADDRESS, factoryConfigured: CIRCLE_CONFIG.readsEnabled, factoryVariant: CIRCLE_CONFIG.factoryVariant, releaseManifestVersion: CIRCLE_CONFIG.releaseManifestVersion, factoryAbiCompatible: CIRCLE_CONFIG.factoryAbiCompatible, deploymentAuthorization: CIRCLE_CONFIG.deploymentAuthorization, currentVaultVerified: false, independentAuditApproved: false, financialWritesEnabled: CIRCLE_CONFIG.financialWritesEnabled },
  })
  const config = agreement.compatibility.config
  const blocking = result.findings.filter((entry) => entry.status === 'blocked')
  return <Card className="p-5 mt-5" aria-labelledby="circle-activation-preflight-title">
    <div className="flex items-start gap-3">
      <LockKeyhole size={18} style={{ color: 'var(--accent)' }} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 id="circle-activation-preflight-title" className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Read-only activation preflight</h2><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>This is a compatibility and evidence review of the proposed terms. It does not deploy, activate, fund, or authorize a Circle.</p></div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1" style={{ ...tone(result.overallStatus), borderRadius: 'var(--radius-control)' }}>{icon(result.overallStatus)} {result.overallStatus.toUpperCase()}</span>
        </div>
        <div className="mt-4 p-3" style={{ background: 'var(--warning-dim)', borderRadius: 'var(--radius-control)' }} role="note"><p className="text-xs font-semibold" style={{ color: 'var(--warning)' }}>Financial operations are disabled</p><p className="text-[11px] mt-1" style={{ color: 'var(--ink-2)' }}>No public financial write is available from this workspace. A blocked or unverified finding is not an instruction to transact.</p></div>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <HashCard label="Offchain agreement hash" value={result.agreementHash} detail="Canonical JSON of the proposed agreement; not a contract authorization." />
          <HashCard label="Factory termsHash" value={result.factoryTermsHash} detail="ABI-derived factory configuration hash; kept separate from the agreement hash." />
        </div>
        <div className="mt-4"><p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Factory values being reviewed</p>{config ? <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-2 text-[11px]"> <Value label="Chain" value={String(agreement.agreement.chainId)} /><Value label="USDC" value={shortHash(agreement.agreement.usdcAddress)} /><Value label="Members / rounds" value={`${config.members.length} / ${config.roundCount}`} /><Value label="Contribution" value={`${usdc(config.contributionAmountRaw)} USDC`} /><Value label="Threshold" value={`${config.threshold}-of-${config.signers.length}`} /><Value label="Settlement" value={config.settlementMode === 1 ? 'Protected' : 'Automatic'} /><Value label="Proposal lifetime" value={`${config.proposalLifetimeSeconds / 86_400} days`} /><Value label="Factory" value={CIRCLE_CONFIG.factoryAddress ? shortHash(CIRCLE_CONFIG.factoryAddress) : 'Not configured'} /></div> : <p className="text-xs mt-2" style={{ color: 'var(--muted)' }}>Factory configuration preview is unavailable.</p>}</div>
        <div className="grid gap-2 mt-4" role="list" aria-label="Activation preflight findings">{result.findings.map((entry) => <Finding key={entry.code} entry={entry} />)}</div>
        {blocking.length > 0 && <div className="mt-4 p-3" style={{ background: 'var(--danger-dim)', borderRadius: 'var(--radius-control)' }}><p className="text-xs font-semibold" style={{ color: 'var(--danger)' }}>Activation remains blocked</p><p className="text-[11px] mt-1" style={{ color: 'var(--ink-2)' }}>{blocking.length} blocking condition{blocking.length === 1 ? '' : 's'} require separate review. This page provides no activation control.</p></div>}
      </div>
    </div>
  </Card>
}

function HashCard({ label, value, detail }: { label: string; value: string | null; detail: string }) { return <div className="p-3" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: 'var(--subtle)' }}>{label}</p><p className="mono text-[11px] mt-1 break-all" title={value ?? undefined} style={{ color: 'var(--ink-2)' }}>{shortHash(value)}</p><p className="text-[10px] mt-2" style={{ color: 'var(--muted)' }}>{detail}</p></div> }
function Value({ label, value }: { label: string; value: string }) { return <div className="p-2" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-control)' }}><p style={{ color: 'var(--subtle)' }}>{label}</p><p className="font-semibold mt-1 truncate" title={value} style={{ color: 'var(--ink-2)' }}>{value}</p></div> }
function Finding({ entry }: { entry: CirclePreflightFinding }) { const colors = tone(entry.status); return <div className="flex items-start gap-2 p-2.5" role="listitem" style={{ background: colors.background, borderRadius: 'var(--radius-control)' }}><span style={{ color: colors.color }} aria-hidden="true">{icon(entry.status)}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-[11px] font-semibold" style={{ color: 'var(--ink-2)' }}>{entry.title}</p><span className="text-[10px] uppercase font-semibold" style={{ color: colors.color }}>{entry.status}</span><span className="text-[10px]" style={{ color: 'var(--subtle)' }}>{entry.source}</span></div><p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>{entry.message}</p></div></div> }
