import { encodeAbiParameters, isAddress, keccak256, parseUnits, toHex, type Address } from 'viem'

export const ROTATION_SCHEMA_VERSION = 1 as const
export const ISUSU_MEMBER_COUNT = 5 as const
export const WEEK_SECONDS = 7 * 24 * 60 * 60
export const THIRTY_DAY_SECONDS = 30 * 24 * 60 * 60
export const RECOVERY_GRACE_SECONDS = 72 * 60 * 60
export const MAX_CIRCLE_DURATION_SECONDS = 365 * 24 * 60 * 60
export const MAX_PROPOSAL_LIFETIME_SECONDS = 7 * 24 * 60 * 60
export const ARC_TESTNET_CHAIN_ID = 5_042_002
export const ARC_MAINNET_CHAIN_ID = 5_042
export const CANONICAL_ARC_USDC = '0x3600000000000000000000000000000000000000' as Address

type RotationCadence = 'weekly' | 'monthly-30-day'
export type CircleRotationSettlement = 'automatic' | 'protected'

export interface CircleSignerRole {
  address: string
  role: string
}

export interface FiveMemberAgreementInput {
  schemaVersion?: number
  chainId: number
  usdcAddress: string
  creatorAddress: string
  name: string
  description: string
  members: string[]
  rotationRecipients: string[]
  contributionAmount: string
  cadence: string
  startAt: number
  contributionDeadlineOffsetSeconds: number
  payoutDeadlineOffsetSeconds: number
  signerRoles: CircleSignerRole[]
  threshold: number
  settlementMode: string
  proposalLifetimeSeconds?: number
}

export interface RotationRound {
  roundIndex: number
  recipient: Address
  contributionAmountRaw: string
  expectedTotalPayoutRaw: string
  contributionDeadline: number
  payoutDeadline: number
  signerThreshold: number
  signerCount: number
  recoveryEligibility: {
    underfunded: 'after-contribution-deadline'
    fullyFunded: 'after-payout-deadline-plus-grace'
    gracePeriodSeconds: number
  }
}

export interface RecoveryTerms {
  gracePeriodSeconds: number
  underfundedEligibility: 'after-contribution-deadline'
  fullyFundedEligibility: 'after-payout-deadline-plus-grace'
  refundEntitlement: 'caller-unrefunded-contribution'
}

export interface FiveMemberAgreement {
  schemaVersion: 1
  chainId: number
  usdcAddress: Address
  creatorAddress: Address
  name: string
  description: string
  members: Address[]
  rotationRecipients: Address[]
  contributionAmountRaw: string
  cadence: RotationCadence
  cadenceSeconds: number
  startAt: number
  contributionDeadlineOffsetSeconds: number
  payoutDeadlineOffsetSeconds: number
  rounds: RotationRound[]
  signerRoles: CircleSignerRole[]
  threshold: number
  settlementMode: CircleRotationSettlement
  proposalLifetimeSeconds: number
  recoveryTerms: RecoveryTerms
}

export interface AgreementIssue {
  code: string
  message: string
  path?: string
  severity: 'error' | 'warning'
}

export interface AgreementValidationResult {
  ok: boolean
  errors: AgreementIssue[]
  warnings: AgreementIssue[]
  agreement?: FiveMemberAgreement
  canonicalJson?: string
  hash?: string
}

export interface FactoryConfigPreview {
  creator: Address
  members: Address[]
  signers: Address[]
  threshold: number
  settlementMode: 0 | 1
  contributionAmountRaw: string
  roundContributionDeadlines: number[]
  roundPayoutDeadlines: number[]
  roundCount: 5
  roundRecipients: Address[]
  roundPayoutsRaw: string[]
  proposalLifetimeSeconds: number
  termsHash: string
}

export interface FactoryCompatibility {
  ok: boolean
  errors: AgreementIssue[]
  warnings: AgreementIssue[]
  unsupportedSemantics: string[]
  config?: FactoryConfigPreview
}

export interface CircleRotationDraftSource {
  creatorAddress: string
  name: string
  description: string
  members: string[]
  contributionAmount: string
  frequency: string
  startDate: string
  contributionDeadlineDays: number
  payoutDeadlineDays: number
  signers: string[]
  threshold: number
  settlementMode: string
}

const MAX_UINT48 = (1n << 48n) - 1n
const MAX_UINT128 = (1n << 128n) - 1n
const address = (value: unknown): string => typeof value === 'string' ? value.replace(/^0X/, '0x').toLowerCase() : ''
const issue = (code: string, message: string, path?: string, severity: AgreementIssue['severity'] = 'error'): AgreementIssue => ({ code, message, ...(path ? { path } : {}), severity })
const isSafeSeconds = (value: number): boolean => Number.isSafeInteger(value) && value >= 0
const unique = (values: string[]): boolean => new Set(values.map(address)).size === values.length
const sameMultiset = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) return false
  const counts = new Map<string, number>()
  for (const value of left) counts.set(address(value), (counts.get(address(value)) ?? 0) + 1)
  for (const value of right) {
    const key = address(value)
    const count = counts.get(key) ?? 0
    if (count === 0) return false
    counts.set(key, count - 1)
  }
  return true
}

function parseRawAmount(value: string): bigint | null {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,6})?$/.test(value.trim())) return null
  try { return parseUnits(value.trim(), 6) } catch { return null }
}

function utcDateToSeconds(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const parsed = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000)
}

export function buildAgreementInputFromDraft(
  draft: CircleRotationDraftSource,
  options: { chainId: number; usdcAddress: string; rotationRecipients?: string[]; signerRoles?: CircleSignerRole[]; proposalLifetimeSeconds?: number },
): FiveMemberAgreementInput {
  const cadence = draft.frequency === 'weekly' ? 'weekly' : draft.frequency === 'monthly' ? 'monthly-30-day' : draft.frequency
  return {
    schemaVersion: ROTATION_SCHEMA_VERSION,
    chainId: options.chainId,
    usdcAddress: options.usdcAddress,
    creatorAddress: draft.creatorAddress,
    name: draft.name,
    description: draft.description,
    members: draft.members,
    rotationRecipients: options.rotationRecipients ?? draft.members,
    contributionAmount: draft.contributionAmount,
    cadence,
    startAt: utcDateToSeconds(draft.startDate) ?? -1,
    contributionDeadlineOffsetSeconds: draft.contributionDeadlineDays * 24 * 60 * 60,
    payoutDeadlineOffsetSeconds: draft.payoutDeadlineDays * 24 * 60 * 60,
    signerRoles: options.signerRoles ?? draft.signers.map((value) => ({ address: value, role: 'payout-approver' })),
    threshold: draft.threshold,
    settlementMode: draft.settlementMode,
    proposalLifetimeSeconds: options.proposalLifetimeSeconds,
  }
}

export function canonicalAgreementObject(agreement: FiveMemberAgreement): Record<string, unknown> {
  return {
    schemaVersion: agreement.schemaVersion,
    chainId: agreement.chainId,
    usdcAddress: agreement.usdcAddress,
    creatorAddress: agreement.creatorAddress,
    name: agreement.name,
    description: agreement.description,
    members: agreement.members,
    rotationRecipients: agreement.rotationRecipients,
    contributionAmountRaw: agreement.contributionAmountRaw,
    cadence: agreement.cadence,
    cadenceSeconds: agreement.cadenceSeconds,
    startAt: agreement.startAt,
    contributionDeadlineOffsetSeconds: agreement.contributionDeadlineOffsetSeconds,
    payoutDeadlineOffsetSeconds: agreement.payoutDeadlineOffsetSeconds,
    rounds: agreement.rounds,
    signerRoles: agreement.signerRoles,
    threshold: agreement.threshold,
    settlementMode: agreement.settlementMode,
    proposalLifetimeSeconds: agreement.proposalLifetimeSeconds,
    recoveryTerms: agreement.recoveryTerms,
  }
}

export function canonicalAgreementJson(agreement: FiveMemberAgreement): string {
  return JSON.stringify(canonicalAgreementObject(agreement))
}

export function agreementHash(agreementOrCanonicalJson: FiveMemberAgreement | string): string {
  const canonical = typeof agreementOrCanonicalJson === 'string' ? agreementOrCanonicalJson : canonicalAgreementJson(agreementOrCanonicalJson)
  return keccak256(toHex(canonical))
}

export function validateFiveMemberAgreement(input: FiveMemberAgreementInput, referenceTimestamp = Math.floor(Date.now() / 1000)): AgreementValidationResult {
  const errors: AgreementIssue[] = []
  const warnings: AgreementIssue[] = []
  const schemaVersion = input.schemaVersion ?? ROTATION_SCHEMA_VERSION
  if (schemaVersion !== ROTATION_SCHEMA_VERSION) errors.push(issue('UNSUPPORTED_SCHEMA_VERSION', `Agreement schema version must be ${ROTATION_SCHEMA_VERSION}.`, 'schemaVersion'))
  if (!Number.isInteger(input.chainId) || input.chainId <= 0) errors.push(issue('INVALID_CHAIN_ID', 'Chain ID must be a positive integer.', 'chainId'))

  const normalizedUsdc = address(input.usdcAddress)
  if (!isAddress(normalizedUsdc) || normalizedUsdc === address('0x0000000000000000000000000000000000000000')) errors.push(issue('INVALID_USDC_ADDRESS', 'USDC address must be a non-zero wallet address.', 'usdcAddress'))
  const creator = address(input.creatorAddress)
  if (!isAddress(creator) || creator === address('0x0000000000000000000000000000000000000000')) errors.push(issue('INVALID_CREATOR_ADDRESS', 'Creator address must be a non-zero wallet address.', 'creatorAddress'))

  const members = Array.isArray(input.members) ? input.members.map(address) : []
  const recipients = Array.isArray(input.rotationRecipients) ? input.rotationRecipients.map(address) : []
  if (members.length !== ISUSU_MEMBER_COUNT) errors.push(issue('MEMBER_COUNT', 'The Isusu agreement requires exactly five members.', 'members'))
  if (recipients.length !== ISUSU_MEMBER_COUNT) errors.push(issue('RECIPIENT_COUNT', 'The rotation requires exactly five ordered recipients.', 'rotationRecipients'))
  if (members.some((value) => !isAddress(value) || value === address('0x0000000000000000000000000000000000000000'))) errors.push(issue('INVALID_MEMBER', 'Every member must be a non-zero wallet address.', 'members'))
  if (recipients.some((value) => !isAddress(value) || value === address('0x0000000000000000000000000000000000000000'))) errors.push(issue('INVALID_RECIPIENT', 'Every recipient must be a non-zero wallet address.', 'rotationRecipients'))
  if (!unique(members)) errors.push(issue('DUPLICATE_MEMBER', 'Members must be unique.', 'members'))
  if (!unique(recipients)) errors.push(issue('DUPLICATE_RECIPIENT', 'Recipients must be unique and each member must receive once.', 'rotationRecipients'))
  if (members.length === ISUSU_MEMBER_COUNT && recipients.length === ISUSU_MEMBER_COUNT && unique(members) && unique(recipients) && !sameMultiset(members, recipients)) {
    errors.push(issue('RECIPIENT_SET_MISMATCH', 'The ordered recipient list must contain every member exactly once.', 'rotationRecipients'))
  }

  const contributionRaw = parseRawAmount(input.contributionAmount)
  if (contributionRaw == null || contributionRaw <= 0n) errors.push(issue('INVALID_CONTRIBUTION_AMOUNT', 'Contribution must be a positive USDC amount with at most six decimals.', 'contributionAmount'))
  const payoutRaw = contributionRaw == null ? null : contributionRaw * BigInt(ISUSU_MEMBER_COUNT)
  if (payoutRaw != null && payoutRaw > MAX_UINT128) errors.push(issue('PAYOUT_OVERFLOW', 'The five-member payout exceeds the uint128 factory limit.', 'contributionAmount'))

  const cadenceSeconds = input.cadence === 'weekly' ? WEEK_SECONDS : input.cadence === 'monthly-30-day' ? THIRTY_DAY_SECONDS : 0
  if (cadenceSeconds === 0) errors.push(issue('UNSUPPORTED_CADENCE', 'Cadence must be weekly or an explicit 30-day cadence.', 'cadence'))
  if (!isSafeSeconds(input.startAt)) errors.push(issue('INVALID_START_TIME', 'Start time must be a non-negative UTC epoch-second integer.', 'startAt'))
  if (!Number.isSafeInteger(input.contributionDeadlineOffsetSeconds) || input.contributionDeadlineOffsetSeconds <= 0) errors.push(issue('INVALID_CONTRIBUTION_DEADLINE', 'Contribution deadline offset must be a positive integer number of seconds.', 'contributionDeadlineOffsetSeconds'))
  if (!Number.isSafeInteger(input.payoutDeadlineOffsetSeconds) || input.payoutDeadlineOffsetSeconds <= input.contributionDeadlineOffsetSeconds) errors.push(issue('INVALID_PAYOUT_DEADLINE', 'Payout deadline offset must be after the contribution deadline offset.', 'payoutDeadlineOffsetSeconds'))
  if (isSafeSeconds(input.startAt) && input.startAt < referenceTimestamp) warnings.push(issue('START_TIME_IN_PAST', 'The proposed start time is before the current validation time.', 'startAt', 'warning'))

  const signerRoles = Array.isArray(input.signerRoles) ? input.signerRoles.map((entry) => {
    const roleValue: unknown = entry?.role
    return { address: address(entry?.address), role: typeof roleValue === 'string' ? roleValue.trim() : '' }
  }) : []
  if (signerRoles.length === 0 || signerRoles.length > 16) errors.push(issue('INVALID_SIGNER_COUNT', 'The signer set must contain between one and sixteen signers.', 'signerRoles'))
  if (signerRoles.some((entry) => !isAddress(entry.address) || entry.address === address('0x0000000000000000000000000000000000000000'))) errors.push(issue('INVALID_SIGNER', 'Every signer must be a non-zero wallet address.', 'signerRoles'))
  if (!unique(signerRoles.map((entry) => entry.address))) errors.push(issue('DUPLICATE_SIGNER', 'Signer addresses must be unique.', 'signerRoles'))
  if (signerRoles.some((entry) => entry.role.length === 0 || entry.role.length > 80)) errors.push(issue('INVALID_SIGNER_ROLE', 'Every signer role must contain between one and eighty characters.', 'signerRoles'))
  if (!Number.isInteger(input.threshold) || input.threshold <= signerRoles.length / 2 || input.threshold > signerRoles.length) errors.push(issue('INVALID_THRESHOLD', 'Threshold must be a strict majority and cannot exceed signer count.', 'threshold'))
  if (input.settlementMode !== 'automatic' && input.settlementMode !== 'protected') errors.push(issue('INVALID_SETTLEMENT_MODE', 'Settlement mode must be automatic or protected.', 'settlementMode'))
  const proposalLifetimeSeconds = input.proposalLifetimeSeconds ?? MAX_PROPOSAL_LIFETIME_SECONDS
  if (!Number.isSafeInteger(proposalLifetimeSeconds) || proposalLifetimeSeconds <= 0 || proposalLifetimeSeconds > MAX_PROPOSAL_LIFETIME_SECONDS) errors.push(issue('INVALID_PROPOSAL_LIFETIME', 'Proposal lifetime must be between one second and seven days.', 'proposalLifetimeSeconds'))

  const canGenerate = errors.length === 0 && contributionRaw != null && payoutRaw != null && cadenceSeconds > 0
  if (!canGenerate) return { ok: false, errors, warnings }

  const rounds: RotationRound[] = []
  let previousPayout = -1n
  for (let index = 0; index < ISUSU_MEMBER_COUNT; index += 1) {
    const start = BigInt(input.startAt) + BigInt(index) * BigInt(cadenceSeconds)
    const contributionDeadline = start + BigInt(input.contributionDeadlineOffsetSeconds)
    const payoutDeadline = start + BigInt(input.payoutDeadlineOffsetSeconds)
    if (contributionDeadline > MAX_UINT48 || payoutDeadline > MAX_UINT48) errors.push(issue('TIMESTAMP_OVERFLOW', 'A generated deadline exceeds the uint48 contract limit.', `rounds.${index}`))
    if (contributionDeadline <= previousPayout) errors.push(issue('OVERLAPPING_ROUND_DEADLINES', 'Each next contribution deadline must be after the previous payout deadline.', `rounds.${index}`))
    previousPayout = payoutDeadline
    if (contributionDeadline > BigInt(Number.MAX_SAFE_INTEGER) || payoutDeadline > BigInt(Number.MAX_SAFE_INTEGER)) continue
    rounds.push({
      roundIndex: index,
      recipient: recipients[index] as Address,
      contributionAmountRaw: contributionRaw.toString(),
      expectedTotalPayoutRaw: payoutRaw.toString(),
      contributionDeadline: Number(contributionDeadline),
      payoutDeadline: Number(payoutDeadline),
      signerThreshold: input.threshold,
      signerCount: signerRoles.length,
      recoveryEligibility: { underfunded: 'after-contribution-deadline', fullyFunded: 'after-payout-deadline-plus-grace', gracePeriodSeconds: RECOVERY_GRACE_SECONDS },
    })
  }
  if (rounds.length !== ISUSU_MEMBER_COUNT) errors.push(issue('ROUND_GENERATION_FAILED', 'The five-round schedule could not be represented with safe explicit timestamps.', 'rounds'))
  if (errors.length > 0) return { ok: false, errors, warnings }

  const agreement: FiveMemberAgreement = {
    schemaVersion: ROTATION_SCHEMA_VERSION,
    chainId: input.chainId,
    usdcAddress: normalizedUsdc as Address,
    creatorAddress: creator as Address,
    name: input.name.trim(),
    description: input.description.trim(),
    members: members as Address[],
    rotationRecipients: recipients as Address[],
    contributionAmountRaw: contributionRaw.toString(),
    cadence: input.cadence as RotationCadence,
    cadenceSeconds,
    startAt: input.startAt,
    contributionDeadlineOffsetSeconds: input.contributionDeadlineOffsetSeconds,
    payoutDeadlineOffsetSeconds: input.payoutDeadlineOffsetSeconds,
    rounds,
    signerRoles,
    threshold: input.threshold,
    settlementMode: input.settlementMode as CircleRotationSettlement,
    proposalLifetimeSeconds,
    recoveryTerms: { gracePeriodSeconds: RECOVERY_GRACE_SECONDS, underfundedEligibility: 'after-contribution-deadline', fullyFundedEligibility: 'after-payout-deadline-plus-grace', refundEntitlement: 'caller-unrefunded-contribution' },
  }
  const canonicalJson = canonicalAgreementJson(agreement)
  return { ok: true, errors, warnings, agreement, canonicalJson, hash: agreementHash(canonicalJson) }
}

const factoryTuple = [{ type: 'tuple', components: [
  { name: 'creator', type: 'address' }, { name: 'members', type: 'address[]' }, { name: 'signers', type: 'address[]' },
  { name: 'threshold', type: 'uint16' }, { name: 'settlementMode', type: 'uint8' }, { name: 'contributionAmount', type: 'uint128' },
  { name: 'roundContributionDeadlines', type: 'uint48[]' }, { name: 'roundPayoutDeadlines', type: 'uint48[]' }, { name: 'roundCount', type: 'uint32' },
  { name: 'roundRecipients', type: 'address[]' }, { name: 'roundPayouts', type: 'uint128[]' }, { name: 'proposalLifetime', type: 'uint48' }, { name: 'termsHash', type: 'bytes32' },
] }] as const

export function assessFactoryCompatibility(agreement: FiveMemberAgreement, referenceTimestamp = Math.floor(Date.now() / 1000)): FactoryCompatibility {
  const errors: AgreementIssue[] = []
  const warnings: AgreementIssue[] = [
    issue('EXPLICIT_TIMESTAMP_ONLY', 'The frozen factory enforces explicit timestamps, not a weekly or monthly semantic cadence.', 'cadence', 'warning'),
    issue('OFFCHAIN_RECIPIENT_UNIQUENESS', 'The frozen factory does not prove that five unique members appear exactly once as recipients; this validator enforces it offchain.', 'rotationRecipients', 'warning'),
  ]
  const unsupportedSemantics = ['weekly/monthly cadence is represented by explicit timestamps only', 'member and signer enumeration is not exposed by the frozen vault ABI', 'offchain acceptance and agreement hash are not onchain authorization']
  if (![ARC_TESTNET_CHAIN_ID, ARC_MAINNET_CHAIN_ID].includes(agreement.chainId)) errors.push(issue('UNSUPPORTED_CHAIN', 'The Circle factory adapter supports only Arc Testnet or Arc Mainnet chain IDs.', 'chainId'))
  if (address(agreement.usdcAddress) !== address(CANONICAL_ARC_USDC)) errors.push(issue('UNSUPPORTED_USDC', 'The frozen CircleFactory requires canonical Arc USDC.', 'usdcAddress'))
  if (agreement.members.length !== 5 || agreement.rounds.length !== 5) errors.push(issue('FACTORY_ROUND_COUNT', 'The proposed Isusu configuration must map to exactly five members and five rounds.'))
  if (agreement.proposalLifetimeSeconds <= 0 || agreement.proposalLifetimeSeconds > MAX_PROPOSAL_LIFETIME_SECONDS) errors.push(issue('FACTORY_PROPOSAL_LIFETIME', 'Proposal lifetime exceeds the frozen factory seven-day limit.', 'proposalLifetimeSeconds'))
  const maxDeadline = BigInt(referenceTimestamp) + BigInt(MAX_CIRCLE_DURATION_SECONDS)
  const contributionDeadlines: number[] = []
  const payoutDeadlines: number[] = []
  for (const round of agreement.rounds) {
    const contribution = BigInt(round.contributionDeadline)
    const payout = BigInt(round.payoutDeadline)
    if (contribution <= BigInt(referenceTimestamp)) errors.push(issue('DEADLINE_NOT_FUTURE', 'Contribution deadlines must be future at activation.', `rounds.${round.roundIndex}.contributionDeadline`))
    if (payout > maxDeadline) errors.push(issue('DEADLINE_EXCEEDS_FACTORY_WINDOW', 'Payout deadlines must be within 365 days of activation.', `rounds.${round.roundIndex}.payoutDeadline`))
    if (payout + BigInt(RECOVERY_GRACE_SECONDS) > MAX_UINT48) errors.push(issue('PAYOUT_GRACE_OVERFLOW', 'Payout deadline plus the immutable recovery grace exceeds uint48.', `rounds.${round.roundIndex}.payoutDeadline`))
    contributionDeadlines.push(round.contributionDeadline)
    payoutDeadlines.push(round.payoutDeadline)
  }
  const signers = agreement.signerRoles.map((entry) => entry.address as Address)
  const configWithoutHash = {
    creator: agreement.creatorAddress,
    members: agreement.members,
    signers,
    threshold: agreement.threshold,
    settlementMode: agreement.settlementMode === 'protected' ? 1 : 0,
    contributionAmount: BigInt(agreement.contributionAmountRaw),
    roundContributionDeadlines: contributionDeadlines,
    roundPayoutDeadlines: payoutDeadlines,
    roundCount: 5,
    roundRecipients: agreement.rotationRecipients,
    roundPayouts: agreement.rounds.map((round) => BigInt(round.expectedTotalPayoutRaw)),
    proposalLifetime: agreement.proposalLifetimeSeconds,
    termsHash: `0x${'0'.repeat(64)}`,
  }
  const termsHash = keccak256(encodeAbiParameters(factoryTuple, [configWithoutHash] as never))
  const config: FactoryConfigPreview = {
    creator: agreement.creatorAddress,
    members: agreement.members,
    signers,
    threshold: agreement.threshold,
    settlementMode: configWithoutHash.settlementMode as 0 | 1,
    contributionAmountRaw: agreement.contributionAmountRaw,
    roundContributionDeadlines: contributionDeadlines,
    roundPayoutDeadlines: payoutDeadlines,
    roundCount: 5,
    roundRecipients: agreement.rotationRecipients,
    roundPayoutsRaw: agreement.rounds.map((round) => round.expectedTotalPayoutRaw),
    proposalLifetimeSeconds: agreement.proposalLifetimeSeconds,
    termsHash,
  }
  return { ok: errors.length === 0, errors, warnings, unsupportedSemantics, ...(errors.length === 0 ? { config } : { config }) }
}
