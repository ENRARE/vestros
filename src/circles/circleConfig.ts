import { isAddress, type Address } from 'viem'
import { ARC_MAINNET_CHAIN_ID, ARC_TESTNET_CHAIN_ID, CANONICAL_ARC_USDC } from './circleRotation.ts'

export type CircleNetwork = 'testnet' | 'mainnet'

export interface CircleConfigEnv {
  testnetFactory: string
  mainnetFactory: string
  financialFlag: string
}

export interface CircleRuntimeConfig {
  network: CircleNetwork
  factoryAddress?: Address
  readsEnabled: boolean
  financialWritesEnabled: false
  message: string
}

export const CIRCLE_ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as Address
export const CIRCLE_CHAIN_ID = import.meta.env?.VITE_CHAIN_ENV === 'mainnet' ? ARC_MAINNET_CHAIN_ID : ARC_TESTNET_CHAIN_ID
export const CIRCLE_USDC_ADDRESS = CANONICAL_ARC_USDC

const activeNetwork: CircleNetwork = import.meta.env?.VITE_CHAIN_ENV === 'mainnet' ? 'mainnet' : 'testnet'

export function resolveCircleFactoryConfig(
  env: CircleConfigEnv,
  network: CircleNetwork,
): CircleRuntimeConfig {
  const candidate = network === 'mainnet' ? env.mainnetFactory : env.testnetFactory
  const factoryAddress = isAddress(candidate) ? candidate : undefined

  return {
    network,
    factoryAddress,
    readsEnabled: factoryAddress !== undefined,
    // Production writes remain deliberately disabled during Phase 2.
    financialWritesEnabled: false,
    message: factoryAddress
      ? `Connected to the ${network} Circle registry in read-only mode.`
      : `Circle ${network} factory is not configured. Read-only discovery is unavailable.`,
  }
}

const readEnv = (key: string): string => {
  const value: unknown = import.meta.env?.[key]
  return typeof value === 'string' ? value : ''
}

const env: CircleConfigEnv = {
  testnetFactory: readEnv('VITE_CIRCLE_FACTORY_TESTNET'),
  mainnetFactory: readEnv('VITE_CIRCLE_FACTORY_MAINNET'),
  financialFlag: readEnv('VITE_CIRCLES_FINANCIAL'),
}

export const CIRCLE_CONFIG = resolveCircleFactoryConfig(env, activeNetwork)
