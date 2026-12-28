import { useMemo } from 'react'
import { type Address } from 'viem'
import { useReadContract, useReadContracts } from 'wagmi'
import { ACTIVE_ARC_CHAIN } from '@/arcChains'
import { CIRCLE_CONFIG, CIRCLE_ZERO_ADDRESS } from '@/circles/circleConfig'
import { CIRCLE_FACTORY_ABI } from '@/circles/abis'

const MAX_DISCOVERY = 50

export function useCircleRegistry() {
  const enabled = CIRCLE_CONFIG.readsEnabled
  const countRead = useReadContract({ address: CIRCLE_CONFIG.factoryAddress ?? CIRCLE_ZERO_ADDRESS, abi: CIRCLE_FACTORY_ABI, functionName: 'circleCount', chainId: ACTIVE_ARC_CHAIN.id, query: { enabled } })
  const count = typeof countRead.data === 'bigint' ? countRead.data : 0n
  const indexes = useMemo(() => Array.from({ length: Math.min(Number(count), MAX_DISCOVERY) }, (_, index) => BigInt(index)), [count])
  const circlesRead = useReadContracts({ contracts: indexes.map((index) => ({ address: CIRCLE_CONFIG.factoryAddress ?? CIRCLE_ZERO_ADDRESS, abi: CIRCLE_FACTORY_ABI, functionName: 'circleAt' as const, args: [index] as const, chainId: ACTIVE_ARC_CHAIN.id })), query: { enabled: enabled && indexes.length > 0 } })
  const vaults = (circlesRead.data ?? []).flatMap((result) => typeof result.result === 'string' ? [result.result as Address] : [])
  return { count, vaults, isLoading: countRead.isLoading || circlesRead.isLoading, isError: countRead.isError || circlesRead.isError, enabled }
}
