import { Link } from 'react-router-dom'
import { CircleDot, LockKeyhole, Plus, Users, AlertTriangle } from 'lucide-react'
import { useAccount } from 'wagmi'
import { CIRCLE_CONFIG } from '@/circles/circleConfig'
import { useCircleRegistry } from '@/circles/hooks/useCircleRegistry'
import { CircleRegistryCard } from '@/circles/components/CircleRegistryCard'
import { Card, EmptyState, MetricTile, PageHeader } from '@/components/ui/DesignSystem'
import { fmtAddr } from '@/formatters'
import { ACTIVE_ARC_CHAIN } from '@/arcChains'

export function CirclesHomePage() {
  const { count, vaults, isLoading, isError } = useCircleRegistry()
  const { isConnected, chainId } = useAccount()

  return (
    <div className="px-6 py-6 max-w-5xl mx-auto w-full">
      <PageHeader
        title="Circles"
        subtitle="Shared USDC saving circles with transparent contribution rounds and accountable payouts."
        action={
          <Link to="/circles/new" className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold" style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--radius-control)' }}>
            <Plus size={15} /> Create circle
          </Link>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <MetricTile label="Circles registered" value={isLoading ? '…' : count.toString()} sub={CIRCLE_CONFIG.readsEnabled ? 'Read from the factory' : 'Factory not configured'} accent />
        <MetricTile label="Network" value={ACTIVE_ARC_CHAIN.name} sub="Wallet/RPC context" />
        <MetricTile label="Settlement" value="Rotation" sub="Payout order is fixed per circle" />
      </div>
      {isConnected && chainId !== ACTIVE_ARC_CHAIN.id && <Card className="p-4 mb-5"><p className="text-xs" style={{ color: 'var(--warning)' }}>Your wallet is connected to an unsupported network. Circle reads are restricted to {ACTIVE_ARC_CHAIN.name}; no financial action is available.</p></Card>}
      {!isConnected && <Card className="p-4 mb-5"><p className="text-xs" style={{ color: 'var(--muted)' }}>Connect a wallet to identify your circles and check membership. Public registry reads remain view-only.</p></Card>}

      <Card className="p-5 mb-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 flex items-center justify-center shrink-0" style={{ background: 'var(--accent-dim)', color: 'var(--accent)', borderRadius: 'var(--radius-card)' }}>
            <Users size={19} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--subtle)' }}>Phase 2 workspace</p>
            <h3 className="display text-lg font-bold mt-1" style={{ color: 'var(--ink)' }}>Plan together. See every round.</h3>
            <p className="text-sm mt-1 max-w-2xl" style={{ color: 'var(--muted)' }}>
              This workspace is being connected to the frozen Circle contracts in read-only mode first. Production financial actions remain disabled until the independent audit and activation gates are complete.
            </p>
          </div>
        </div>
      </Card>

      {!CIRCLE_CONFIG.readsEnabled ? (
        <Card className="p-2">
          <EmptyState
            icon={<LockKeyhole size={20} />}
            title="Read-only Circle discovery is not configured"
            body="Set VITE_CIRCLE_FACTORY_TESTNET or VITE_CIRCLE_FACTORY_MAINNET to inspect a deployed registry. No financial action is available here."
          />
        </Card>
      ) : isError ? (
        <Card className="p-2"><EmptyState icon={<AlertTriangle size={20} />} title="Circle registry could not be read" body="Check the active Arc network and RPC connection, then try again." /></Card>
      ) : (
        <Card className="p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="display text-base font-bold" style={{ color: 'var(--ink)' }}>Registered circles</h3>
              <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Factory: <span className="mono">{fmtAddr(CIRCLE_CONFIG.factoryAddress!)}</span></p>
            </div>
            <CircleDot size={18} style={{ color: 'var(--accent)' }} />
          </div>
          {isLoading ? <div className="p-4 text-sm" style={{ color: 'var(--muted)' }}>Loading verified registry entries…</div> : count === 0n ? (
            <EmptyState icon={<CircleDot size={20} />} title="No circles registered yet" body="Create a circle when the local or authorized environment is enabled." />
          ) : (
            <div className="grid gap-2">{vaults.map((vault) => <CircleRegistryCard key={vault} vault={vault} />)}</div>
          )}
          <p className="text-[11px] mt-4" style={{ color: 'var(--subtle)' }}>USDC amounts use 6 decimals. Registry token reads are verified against the configured Arc network.</p>
        </Card>
      )}
    </div>
  )
}
