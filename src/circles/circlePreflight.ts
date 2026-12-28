import type { AgreementIssue, FactoryCompatibility, FiveMemberAgreement } from './circleRotation.ts'
import { APPROVED_V2_MANIFEST_VERSION, type CircleDeploymentAuthorization, type CircleFactoryVariant } from './circleConfig.ts'
import { ARC_MAINNET_CHAIN_ID, ARC_TESTNET_CHAIN_ID, CANONICAL_ARC_USDC, ISUSU_MEMBER_COUNT } from './circleRotation.ts'

export type CirclePreflightStatus = 'passed' | 'warning' | 'blocked' | 'unverified'
export type CirclePreflightSource = 'contract' | 'offchain' | 'deployment' | 'policy'

export interface CirclePreflightFinding {
  code: string
  status: CirclePreflightStatus
  title: string
  message: string
  source: CirclePreflightSource
}

export interface CirclePreflightReadiness {
  status: 'not_validated' | 'stale' | 'blocked' | 'awaiting_acceptance' | 'ready'
  ready: boolean
  currentVersion: number | null
  agreementDraftVersion: number | null
  allMembersAccepted: boolean
  allSignersAccepted: boolean
  errors: AgreementIssue[]
  warnings: AgreementIssue[]
}

export interface CirclePreflightRuntime {
  chainId: number
  usdcAddress: string
  factoryConfigured: boolean
  currentVaultVerified: boolean
  independentAuditApproved: boolean
  financialWritesEnabled: boolean
  factoryVariant?: CircleFactoryVariant
  releaseManifestVersion?: string
  factoryAbiCompatible?: boolean
  deploymentAuthorization?: CircleDeploymentAuthorization
}

export interface CirclePreflightInput {
  agreement: FiveMemberAgreement | null
  agreementHash: string | null
  compatibility: FactoryCompatibility | null
  readiness: CirclePreflightReadiness | null
  currentDraftVersion: number | null
  runtime: CirclePreflightRuntime
}

export interface CirclePreflightResult {
  overallStatus: CirclePreflightStatus
  activatable: false
  agreementHash: string | null
  factoryTermsHash: string | null
  findings: CirclePreflightFinding[]
  unsupportedSemantics: string[]
}

const normalized = (value: string): string => value.toLowerCase()
const sameAddress = (left: string, right: string): boolean => normalized(left) === normalized(right)
const finding = (code: string, status: CirclePreflightStatus, title: string, message: string, source: CirclePreflightSource): CirclePreflightFinding => ({ code, status, title, message, source })

function overallStatus(findings: CirclePreflightFinding[]): CirclePreflightStatus {
  if (findings.some((entry) => entry.status === 'blocked')) return 'blocked'
  if (findings.some((entry) => entry.status === 'unverified')) return 'unverified'
  if (findings.some((entry) => entry.status === 'warning')) return 'warning'
  return 'passed'
}

function agreementFindings(input: CirclePreflightInput): CirclePreflightFinding[] {
  const { agreement, runtime } = input
  if (!agreement) return [finding('AGREEMENT_MISSING', 'blocked', 'Agreement required', 'Generate and validate the five-member agreement before reviewing activation readiness.', 'offchain')]

  const results: CirclePreflightFinding[] = []
  const uniqueMembers = new Set(agreement.members.map(normalized)).size === agreement.members.length
  const uniqueRecipients = new Set(agreement.rotationRecipients.map(normalized)).size === agreement.rotationRecipients.length
  const recipientsMatch = agreement.members.length === agreement.rotationRecipients.length && agreement.members.every((member) => agreement.rotationRecipients.some((recipient) => sameAddress(member, recipient)))
  if (agreement.members.length !== ISUSU_MEMBER_COUNT || agreement.rounds.length !== ISUSU_MEMBER_COUNT) results.push(finding('MEMBER_ROUND_COUNT', 'blocked', 'Five-member shape', `The agreement must contain exactly ${ISUSU_MEMBER_COUNT} members and ${ISUSU_MEMBER_COUNT} explicit rounds.`, 'offchain'))
  else results.push(finding('MEMBER_ROUND_COUNT', 'passed', 'Five-member shape', 'Exactly five members and five explicit rounds are present.', 'offchain'))
  if (!uniqueMembers || !uniqueRecipients || !recipientsMatch) results.push(finding('RECIPIENT_SET', 'blocked', 'Recipient rotation', 'Recipients must be unique and must contain each member exactly once.', 'offchain'))
  else results.push(finding('RECIPIENT_SET', 'passed', 'Recipient rotation', 'Each of the five members has one ordered payout position.', 'offchain'))
  if (agreement.chainId !== runtime.chainId || ![ARC_TESTNET_CHAIN_ID, ARC_MAINNET_CHAIN_ID].includes(agreement.chainId)) results.push(finding('CHAIN_MISMATCH', 'blocked', 'Chain compatibility', `Agreement chain ${agreement.chainId} does not match the configured read-only chain ${runtime.chainId}.`, 'contract'))
  else results.push(finding('CHAIN_MATCH', 'passed', 'Chain compatibility', `Agreement targets supported chain ${agreement.chainId}.`, 'contract'))
  if (!sameAddress(agreement.usdcAddress, runtime.usdcAddress) || !sameAddress(agreement.usdcAddress, CANONICAL_ARC_USDC)) results.push(finding('USDC_MISMATCH', 'blocked', 'USDC compatibility', 'The agreement USDC address is not the canonical Arc USDC address configured for the frozen factory.', 'contract'))
  else results.push(finding('USDC_MATCH', 'passed', 'USDC compatibility', 'Agreement uses canonical Arc USDC.', 'contract'))
  return results
}

export function buildCircleActivationPreflight(input: CirclePreflightInput): CirclePreflightResult {
  const findings = agreementFindings(input)
  const config = input.compatibility?.config
  const factoryTermsHash = config?.termsHash ?? null

  if (!input.compatibility) findings.push(finding('FACTORY_COMPATIBILITY_UNAVAILABLE', 'unverified', 'Factory compatibility', 'Frozen-factory compatibility has not been evaluated for this agreement.', 'contract'))
  else {
    for (const entry of input.compatibility.errors) findings.push(finding(`FACTORY_${entry.code}`, 'blocked', 'Factory constraint', entry.message, 'contract'))
    if (input.compatibility.errors.length === 0) findings.push(finding('FACTORY_COMPATIBLE', 'passed', 'Factory compatibility', 'The proposed values fit the checked frozen factory limits.', 'contract'))
    for (const entry of input.compatibility.warnings) findings.push(finding(`FACTORY_${entry.code}`, 'warning', 'Factory limitation', entry.message, 'offchain'))
  }

  if (input.agreementHash && factoryTermsHash) findings.push(finding('HASH_SEPARATION', 'passed', 'Hash separation', 'The offchain agreement hash and factory termsHash are displayed as separate values; neither is treated as an activation transaction.', 'offchain'))
  else findings.push(finding('HASHES_UNVERIFIED', 'unverified', 'Hash separation', 'One or both agreement hashes are unavailable, so the proposed terms cannot be independently compared.', 'offchain'))

  const readiness = input.readiness
  if (!readiness) findings.push(finding('ACCEPTANCE_UNAVAILABLE', 'unverified', 'Acceptance readiness', 'Participant acceptance state is unavailable. No acceptance or signer authorization is inferred.', 'offchain'))
  else if (readiness.status === 'ready' && readiness.ready && readiness.allMembersAccepted && readiness.allSignersAccepted && readiness.currentVersion === input.currentDraftVersion && readiness.agreementDraftVersion === input.currentDraftVersion) findings.push(finding('ACCEPTANCE_READY', 'passed', 'Acceptance readiness', 'All recorded member and signer acceptances match the current draft version.', 'offchain'))
  else if (readiness.status === 'stale' || readiness.errors.some((entry) => entry.code === 'STALE_AGREEMENT') || readiness.agreementDraftVersion !== input.currentDraftVersion) findings.push(finding('ACCEPTANCE_STALE', 'blocked', 'Acceptance readiness', 'The acceptance snapshot is stale relative to the current draft and must be regenerated.', 'offchain'))
  else if (readiness.status === 'blocked' || readiness.errors.length > 0) findings.push(finding('ACCEPTANCE_BLOCKED', 'blocked', 'Acceptance readiness', 'Acceptance validation reports a blocker; the draft is not eligible for activation review.', 'offchain'))
  else findings.push(finding('ACCEPTANCE_PENDING', 'blocked', 'Acceptance readiness', 'One or more required members or signers have not accepted this agreement version.', 'offchain'))

  if (input.runtime.factoryConfigured) findings.push(finding('FACTORY_CONFIGURATION', 'passed', 'Factory configuration', 'A network-specific factory address is configured for read-only inspection.', 'deployment'))
  else findings.push(finding('FACTORY_CONFIGURATION', 'unverified', 'Factory configuration', 'No trusted network-specific factory address is configured; onchain registration cannot be verified.', 'deployment'))
  const factoryVariant = input.runtime.factoryVariant ?? (input.runtime.factoryConfigured ? 'legacy-v1' : 'unsupported')
  if (factoryVariant === 'unsupported') findings.push(finding('FACTORY_VARIANT', 'blocked', 'Factory variant', 'The configured factory is unsupported or ambiguous. Select one explicitly versioned factory before any read-only integration.', 'deployment'))
  else findings.push(finding('FACTORY_VARIANT', 'passed', 'Factory variant', factoryVariant === 'experimental-v2' ? 'The configured factory is the explicitly versioned experimental V2 release.' : 'The configured factory is the frozen legacy V1 release.', 'deployment'))
  if (factoryVariant === 'experimental-v2') {
    if (input.runtime.releaseManifestVersion !== APPROVED_V2_MANIFEST_VERSION) findings.push(finding('V2_RELEASE_MANIFEST', 'blocked', 'V2 release manifest', 'Experimental V2 requires the exact approved release manifest version; unknown versions are not trusted.', 'deployment'))
    else findings.push(finding('V2_RELEASE_MANIFEST', 'passed', 'V2 release manifest', `Experimental V2 is pinned to ${APPROVED_V2_MANIFEST_VERSION}; this does not authorize deployment or financial writes.`, 'deployment'))
  }
  if (input.runtime.factoryAbiCompatible === false) findings.push(finding('FACTORY_ABI', 'blocked', 'Factory ABI compatibility', 'The configured factory ABI has not been verified against the selected factory variant.', 'contract'))
  else if (factoryVariant !== 'unsupported') findings.push(finding('FACTORY_ABI', 'passed', 'Factory ABI compatibility', 'The selected read-only factory ABI matches its configured variant.', 'contract'))
  const authorization = input.runtime.deploymentAuthorization ?? 'unverified'
  findings.push(finding('DEPLOYMENT_AUTHORIZATION', authorization === 'read-only' ? 'passed' : 'unverified', 'Deployment authorization', authorization === 'read-only' ? 'The factory is authorized only for read-only inspection in this workspace.' : 'No deployment authorization is inferred from configuration or artifacts.', 'deployment'))
  if (input.runtime.currentVaultVerified) findings.push(finding('CURRENT_VAULT', 'passed', 'Current vault verification', 'A current vault has been independently verified against the configured factory.', 'contract'))
  else findings.push(finding('CURRENT_VAULT', 'unverified', 'Current vault verification', 'This draft has no independently verified current vault. Agreement readiness is not deployment or transaction history.', 'contract'))
  if (input.runtime.independentAuditApproved) findings.push(finding('AUDIT_GATE', 'passed', 'Independent approval', 'The independent activation approval gate is recorded as satisfied.', 'policy'))
  else findings.push(finding('AUDIT_GATE', 'blocked', 'Independent approval', 'Independent audit and activation approval are not satisfied; production financial activation remains prohibited.', 'policy'))
  if (input.runtime.financialWritesEnabled) findings.push(finding('FINANCIAL_POLICY', 'blocked', 'Financial policy', 'Financial writes must remain disabled in this phase.', 'policy'))
  else findings.push(finding('FINANCIAL_POLICY', 'blocked', 'Financial policy', 'Financial writes are deliberately disabled. This preflight can only inspect proposed values and cannot activate a Circle.', 'policy'))

  const unsupportedSemantics = input.compatibility?.unsupportedSemantics ?? [
    'member and signer enumeration is not exposed by the frozen vault ABI',
    'offchain acceptance and agreement hashes are not onchain authorization',
  ]
  for (const semantic of unsupportedSemantics) findings.push(finding(`UNSUPPORTED_${findings.length}`, 'warning', 'Capability boundary', semantic, 'contract'))

  return { overallStatus: overallStatus(findings), activatable: false, agreementHash: input.agreementHash, factoryTermsHash, findings, unsupportedSemantics }
}
