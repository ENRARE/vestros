import { concat, encodeAbiParameters, encodeFunctionData, isAddress, keccak256, type Abi, type Address, type Hex } from 'viem'
import factoryArtifact from '../../contracts/out/CircleFactoryV2Experimental.sol/CircleFactoryV2Experimental.json'
import policyArtifact from '../../contracts/out/CircleApprovalPolicy.sol/CircleApprovalPolicy.json'
import vaultArtifact from '../../contracts/out/CircleVault.sol/CircleVault.json'
import releaseManifest from '../../docs/circles-phase2d-v2-release-manifest.json'
import type { FactoryConfigPreview } from './circleRotation.ts'
import { ARC_MAINNET_CHAIN_ID, ARC_TESTNET_CHAIN_ID, CANONICAL_ARC_USDC } from './circleRotation.ts'
import { APPROVED_V2_MANIFEST_VERSION } from './circleConfig.ts'

export type V2ReleaseManifestVersion = typeof APPROVED_V2_MANIFEST_VERSION

type ArtifactJson = { abi?: unknown; bytecode?: { object?: unknown }; deployedBytecode?: { object?: unknown } }
type ReleaseContract = { creationBytes: number; runtimeBytes: number; creationKeccak256: string; runtimeKeccak256: string }
type ReleaseManifest = {
  manifestVersion: string
  status: string
  productionApproved: boolean
  compiler: { solc: string; optimizer: boolean; optimizerRuns: number; evmVersion: string }
  contracts: Record<string, ReleaseContract>
  constructorEncoding: { canonicalUsdc: string; factoryCreate: string; vaultInitCode: string }
  supportedChainIds: number[]
  deployment: { publicDeployment: boolean; financialWritesEnabled: boolean }
}
export interface V2ArtifactValidationResult {
  ok: boolean
  errors: string[]
}

export interface V2InitCodeInput {
  config: FactoryConfigPreview
  circleId: bigint
  chainId: number
  usdcAddress: Address
}

export interface V2ArtifactAdapter {
  manifestVersion: V2ReleaseManifestVersion
  factoryAbi: Abi
  factoryCreationCode: Hex
  vaultCreationCode: Hex
  encodeVaultInitCode(input: V2InitCodeInput): Hex
  validateVaultInitCode(input: V2InitCodeInput, initCode: Hex): void
  encodeCreateCircleCalldata(input: V2InitCodeInput): Hex
}

const manifest = releaseManifest as ReleaseManifest
const factory = factoryArtifact as ArtifactJson
const vault = vaultArtifact as ArtifactJson
const policy = policyArtifact as ArtifactJson
const tupleComponents = [
  { name: 'creator', type: 'address' },
  { name: 'members', type: 'address[]' },
  { name: 'signers', type: 'address[]' },
  { name: 'threshold', type: 'uint16' },
  { name: 'settlementMode', type: 'uint8' },
  { name: 'contributionAmount', type: 'uint128' },
  { name: 'roundContributionDeadlines', type: 'uint48[]' },
  { name: 'roundPayoutDeadlines', type: 'uint48[]' },
  { name: 'roundCount', type: 'uint32' },
  { name: 'roundRecipients', type: 'address[]' },
  { name: 'roundPayouts', type: 'uint128[]' },
  { name: 'proposalLifetime', type: 'uint48' },
  { name: 'termsHash', type: 'bytes32' },
] as const

const asHex = (value: unknown, label: string): Hex => {
  if (typeof value !== 'string' || !/^0x[0-9a-f]*$/i.test(value) || value.length % 2 !== 0) throw new Error(`${label} is not valid hex bytecode`)
  return value as Hex
}

const byteLength = (value: Hex): number => (value.length - 2) / 2
const max = (bits: number): bigint => (1n << BigInt(bits)) - 1n
const validBytes32 = (value: string): boolean => /^0x[0-9a-f]{64}$/i.test(value)
const validAddressList = (values: string[]): boolean => values.length > 0 && values.every((value) => isAddress(value)) && new Set(values.map((value) => value.toLowerCase())).size === values.length

function artifactBytecode(artifact: ArtifactJson, label: string, deployed: boolean): Hex {
  return asHex(deployed ? artifact.deployedBytecode?.object : artifact.bytecode?.object, `${label} ${deployed ? 'runtime' : 'creation'} bytecode`)
}

function validateContract(name: string, artifact: ArtifactJson, expected: ReleaseContract): string[] {
  const errors: string[] = []
  try {
    const creation = artifactBytecode(artifact, name, false)
    const runtime = artifactBytecode(artifact, name, true)
    if (byteLength(creation) !== expected.creationBytes) errors.push(`${name} creation length mismatch`)
    if (byteLength(runtime) !== expected.runtimeBytes) errors.push(`${name} runtime length mismatch`)
    if (keccak256(creation).toLowerCase() !== expected.creationKeccak256.toLowerCase()) errors.push(`${name} creation hash mismatch`)
    if (keccak256(runtime).toLowerCase() !== expected.runtimeKeccak256.toLowerCase()) errors.push(`${name} runtime hash mismatch`)
  } catch (error) {
    errors.push(error instanceof Error ? error.message : `${name} artifact is invalid`)
  }
  return errors
}

export function validateV2ReleaseArtifacts(overrides: { manifest?: unknown; factoryArtifact?: ArtifactJson; vaultArtifact?: ArtifactJson; policyArtifact?: ArtifactJson } = {}): V2ArtifactValidationResult {
  const candidate = (overrides.manifest ?? manifest) as Partial<ReleaseManifest>
  const errors: string[] = []
  if (candidate.manifestVersion !== APPROVED_V2_MANIFEST_VERSION) errors.push('unknown V2 release manifest version')
  if (candidate.status !== 'experimental-local-only') errors.push('V2 release is not marked experimental-local-only')
  if (candidate.productionApproved !== false) errors.push('V2 release cannot be production approved')
  if (candidate.compiler?.solc !== '0.8.28' || candidate.compiler.optimizer !== true || candidate.compiler.optimizerRuns !== 200 || candidate.compiler.evmVersion !== 'paris') errors.push('V2 compiler settings do not match the approved manifest')
  if (candidate.constructorEncoding?.canonicalUsdc?.toLowerCase() !== CANONICAL_ARC_USDC.toLowerCase()) errors.push('V2 constructor encoding has the wrong canonical USDC')
  if (candidate.constructorEncoding?.factoryCreate !== 'createCircle(ICircleVault.CircleConfig config, bytes vaultInitCode)') errors.push('V2 factory ABI description does not match the approved manifest')
  if (candidate.deployment?.publicDeployment !== false || candidate.deployment?.financialWritesEnabled !== false) errors.push('V2 deployment policy enables a forbidden public or financial operation')
  if (!candidate.supportedChainIds?.includes(ARC_TESTNET_CHAIN_ID) || !candidate.supportedChainIds.includes(ARC_MAINNET_CHAIN_ID)) errors.push('V2 manifest does not include both supported Arc chains')
  if (!candidate.contracts?.CircleFactoryV2Experimental || !candidate.contracts.CircleVault || !candidate.contracts.CircleApprovalPolicy) errors.push('V2 manifest is missing a required contract record')
  else {
    errors.push(...validateContract('CircleFactoryV2Experimental', overrides.factoryArtifact ?? factory, candidate.contracts.CircleFactoryV2Experimental))
    errors.push(...validateContract('CircleVault', overrides.vaultArtifact ?? vault, candidate.contracts.CircleVault))
    errors.push(...validateContract('CircleApprovalPolicy', overrides.policyArtifact ?? policy, candidate.contracts.CircleApprovalPolicy))
  }
  return { ok: errors.length === 0, errors }
}

function toSolidityConfig(config: FactoryConfigPreview) {
  if (!isAddress(config.creator) || !validAddressList(config.members) || !validAddressList(config.signers) || !validAddressList(config.roundRecipients)) throw new Error('V2 config contains an invalid or duplicate address')
  if (!Number.isInteger(config.threshold) || config.threshold <= config.signers.length / 2 || config.threshold > config.signers.length || !Number.isInteger(config.settlementMode) || ![0, 1].includes(config.settlementMode)) throw new Error('V2 config has invalid signer threshold or settlement mode')
  if (config.roundCount !== config.roundContributionDeadlines.length || config.roundCount !== config.roundPayoutDeadlines.length || config.roundCount !== config.roundRecipients.length || config.roundCount !== config.roundPayoutsRaw.length || config.roundCount <= 0 || config.roundCount > 32) throw new Error('V2 config round arrays do not match roundCount')
  const contributionAmount = BigInt(config.contributionAmountRaw)
  const proposalLifetime = BigInt(config.proposalLifetimeSeconds)
  if (contributionAmount <= 0n || contributionAmount > max(128) || proposalLifetime <= 0n || proposalLifetime > 7n * 24n * 60n * 60n || !validBytes32(config.termsHash)) throw new Error('V2 config contains an invalid amount, lifetime, or terms hash')
  const contributionDeadlines = config.roundContributionDeadlines.map(BigInt)
  const payoutDeadlines = config.roundPayoutDeadlines.map(BigInt)
  const payouts = config.roundPayoutsRaw.map(BigInt)
  if ([...contributionDeadlines, ...payoutDeadlines].some((value) => value < 0n || value > max(48)) || payouts.some((value) => value <= 0n || value > max(128))) throw new Error('V2 config exceeds an integer boundary')
  return {
    creator: config.creator as Address,
    members: config.members as Address[],
    signers: config.signers as Address[],
    threshold: config.threshold,
    settlementMode: config.settlementMode,
    contributionAmount,
    roundContributionDeadlines: contributionDeadlines,
    roundPayoutDeadlines: payoutDeadlines,
    roundCount: config.roundCount,
    roundRecipients: config.roundRecipients as Address[],
    roundPayouts: payouts,
    proposalLifetime,
    termsHash: config.termsHash as Hex,
  }
}

export function getApprovedV2ArtifactAdapter(): V2ArtifactAdapter {
  const validation = validateV2ReleaseArtifacts()
  if (!validation.ok) throw new Error(`V2 release validation failed: ${validation.errors.join('; ')}`)
  const factoryAbi = factory.abi as Abi
  const encodeVaultInitCode = ({ config, circleId, chainId, usdcAddress }: V2InitCodeInput): Hex => {
    if (!(manifest.supportedChainIds ?? []).includes(chainId)) throw new Error(`Unsupported V2 chain ID: ${chainId}`)
    if (!isAddress(usdcAddress) || usdcAddress.toLowerCase() !== CANONICAL_ARC_USDC.toLowerCase()) throw new Error('V2 initcode requires canonical Arc USDC')
    if (circleId < 0n || circleId > max(256)) throw new Error('V2 circle ID is outside uint256')
    const solidityConfig = toSolidityConfig(config)
    const args = encodeAbiParameters([
      { type: 'address' },
      { type: 'uint256' },
      { type: 'tuple', components: tupleComponents },
    ], [usdcAddress, circleId, solidityConfig] as never)
    return concat([artifactBytecode(vault, 'CircleVault', false), args])
  }
  return {
    manifestVersion: APPROVED_V2_MANIFEST_VERSION,
    factoryAbi,
    factoryCreationCode: artifactBytecode(factory, 'CircleFactoryV2Experimental', false),
    vaultCreationCode: artifactBytecode(vault, 'CircleVault', false),
    encodeVaultInitCode,
    validateVaultInitCode: (input, initCode) => {
      const expected = encodeVaultInitCode(input)
      if (initCode.toLowerCase() !== expected.toLowerCase()) throw new Error('V2 deployment payload does not match the approved complete initcode')
    },
    encodeCreateCircleCalldata: (input) => {
      const initCode = encodeVaultInitCode(input)
      return encodeFunctionData({ abi: factoryAbi, functionName: 'createCircle', args: [toSolidityConfig(input.config), initCode] } as never)
    },
  }
}
