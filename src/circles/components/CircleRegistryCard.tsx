import { Link } from 'react-router-dom'
import { isAddress, type Address } from 'viem'
import { useReadContract } from 'wagmi'
import { useAccount } from 'wagmi'
import { ChevronRight } from 'lucide-react'
import { ACTIVE_ARC_CHAIN } from '@/arcChains'
import { CIRCLE_VAULT_ABI } from '@/circles/abis'
import { CIRCLE_STATUS_LABELS } from '@/circles/types'
import { fmtAddr, fmtUsdc } from '@/formatters'

export function CircleRegistryCard({ vault }: { vault: Address }) {
  const enabled = isAddress(vault)
  const { address: walletAddress } = useAccount()
  const { data: creator } = useReadContract({ address: vault, abi: CIRCLE_VAULT_ABI, functionName: 'creator', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: status } = useReadContract({ address: vault, abi: CIRCLE_VAULT_ABI, functionName: 'status', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: amount } = useReadContract({ address: vault, abi: CIRCLE_VAULT_ABI, functionName: 'contributionAmount', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const { data: policy } = useReadContract({ address: vault, abi: CIRCLE_VAULT_ABI, functionName: 'policy', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const mine = typeof creator === 'string' && walletAddress && creator.toLowerCase() === walletAddress.toLowerCase()
  return <Link to={`/circles/${vault}`} className="flex items-center gap-4 p-4" style={{ background: 'var(--surface-muted)', borderRadius: 'var(--radius-card)' }}><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="mono text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{fmtAddr(vault)}</span>{mine && <span className="text-[10px] px-2 py-0.5" style={{ color: 'var(--accent)', background: 'var(--accent-dim)', borderRadius: 'var(--radius-control)' }}>My circle</span>}<span className="text-[10px] px-2 py-0.5" style={{ color: 'var(--muted)', background: 'var(--surface-elevated)', borderRadius: 'var(--radius-control)' }}>{CIRCLE_STATUS_LABELS[Number(status ?? 0)] ?? 'Unknown'}</span></div><p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>{typeof amount === 'bigint' ? `${fmtUsdc(amount)} USDC per member` : 'Contribution amount unavailable'} · {typeof policy === 'string' ? `Policy ${fmtAddr(policy)}` : 'Policy unavailable'}</p><p className="text-[11px] mt-1" style={{ color: 'var(--subtle)' }}>Member count and frequency are not exposed by the frozen ABI.</p></div><ChevronRight size={16} style={{ color: 'var(--subtle)' }} /></Link>
}
