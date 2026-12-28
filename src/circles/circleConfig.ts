import { isAddress, type Address } from 'viem'
import { ARC_MAINNET_CHAIN_ID, ARC_TESTNET_CHAIN_ID, CANONICAL_ARC_USDC } from './circleRotation.ts'

export type CircleNetwork = 'testnet' | 'mainnet'
export const APPROVED_V2_MANIFEST_VERSION = '2d-experimental.1' as const
export type CircleFactoryVariant = 'legacy-v1' | 'experimental-v2' | 'unsupported'
export type CircleDeploymentAuthorization = 'unverified' | 'read-only'

export interface CircleConfigEnv {
  testnetFactory: string
  mainnetFactory: string
  financialFlag: string
  testnetV2Factory?: string
  mainnetV2Factory?: string
  v2ReleaseVersion?: string
}

export interface CircleRuntimeConfig {
  network: CircleNetwork
  factoryAddress?: Address
  factoryVariant: CircleFactoryVariant
  releaseManifestVersion?: string
  factoryAbiCompatible: boolean
  deploymentAuthorization: CircleDeploymentAuthorization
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
  const legacyCandidate = network === 'mainnet' ? env.mainnetFactory : env.testnetFactory
  const v2Candidate = network === 'mainnet' ? env.mainnetV2Factory : env.testnetV2Factory
  const legacyAddress = isAddress(legacyCandidate) ? legacyCandidate : undefined
  const v2Address = isAddress(v2Candidate ?? '') ? v2Candidate as Address : undefined
  const releaseManifestVersion = env.v2ReleaseVersion?.trim() || undefined
  const ambiguous = legacyAddress !== undefined && v2Address !== undefined
  const experimental = v2Address !== undefined && releaseManifestVersion === APPROVED_V2_MANIFEST_VERSION && !ambiguous
  const unsupportedV2 = v2Address !== undefined && !experimental
  const factoryAddress = ambiguous ? undefined : experimental ? v2Address : legacyAddress
  const factoryVariant: CircleFactoryVariant = ambiguous || unsupportedV2 ? 'unsupported' : experimental ? 'experimental-v2' : legacyAddress ? 'legacy-v1' : 'unsupported'

  return {
    network,
    factoryAddress,
    factoryVariant,
    ...(releaseManifestVersion ? { releaseManifestVersion } : {}),
    factoryAbiCompatible: factoryAddress !== undefined && factoryVariant !== 'unsupported',
    deploymentAuthorization: 'unverified',
    readsEnabled: factoryAddress !== undefined && factoryVariant !== 'unsupported',
    // Production writes remain deliberately disabled during Phase 2.
    financialWritesEnabled: false,
    message: factoryVariant === 'experimental-v2'
      ? `Connected to the experimental V2 ${network} Circle registry in read-only mode.`
      : factoryVariant === 'legacy-v1' && factoryAddress
        ? `Connected to the legacy V1 ${network} Circle registry in read-only mode.`
        : ambiguous
          ? `Both legacy V1 and experimental V2 ${network} factories are configured; read-only discovery is blocked until the choice is explicit.`
          : unsupportedV2
            ? `The configured ${network} V2 factory has an unsupported or missing release manifest version.`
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
  testnetV2Factory: readEnv('VITE_CIRCLE_FACTORY_V2_TESTNET'),
  mainnetV2Factory: readEnv('VITE_CIRCLE_FACTORY_V2_MAINNET'),
  v2ReleaseVersion: readEnv('VITE_CIRCLE_FACTORY_V2_RELEASE_VERSION'),
}

export const CIRCLE_CONFIG = resolveCircleFactoryConfig(env, activeNetwork)
