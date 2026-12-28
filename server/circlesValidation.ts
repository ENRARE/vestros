import { isAddress, parseUnits } from 'viem'

export type CircleDraftStatus = 'draft' | 'pending'
export interface CircleDraftInput {
  name: string; description: string; circleType: 'rotating' | 'savings'; visibility: 'invite-only' | 'private' | 'discoverable'
  memberLimit: number; contributionAmount: string; frequency: 'daily' | 'weekly' | 'monthly'; startDate: string
  contributionDeadlineDays: number; payoutDeadlineDays: number; settlementMode: 'automatic' | 'protected'; threshold: number
  members: string[]; signers: string[]; status?: CircleDraftStatus; vault?: string
}
export interface ValidatedCircleDraft extends Omit<CircleDraftInput, 'status' | 'vault' | 'members' | 'signers'> {
  members: string[]; signers: string[]; status: CircleDraftStatus
}
export type ValidationResult = { ok: true; value: ValidatedCircleDraft } | { ok: false; errors: string[] }

const MAX_NAME = 120
const MAX_DESCRIPTION = 2000
const addressSet = (values: string[]) => new Set(values.map((value) => value.toLowerCase()))
const canonicalAddress = (value: string) => value.replace(/^0X/, '0x')
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

export function validateCircleDraftInput(input: CircleDraftInput): ValidationResult {
  const errors: string[] = []
  if (typeof input.name !== 'string' || input.name.trim().length === 0 || input.name.trim().length > MAX_NAME) errors.push('Name must be between 1 and 120 characters.')
  if (typeof input.description !== 'string' || input.description.length > MAX_DESCRIPTION) errors.push('Description must not exceed 2,000 characters.')
  if (!['rotating', 'savings'].includes(input.circleType)) errors.push('Unsupported circle type.')
  if (!['invite-only', 'private', 'discoverable'].includes(input.visibility)) errors.push('Unsupported visibility.')
  if (!Number.isInteger(input.memberLimit) || input.memberLimit < 1 || input.memberLimit > 32) errors.push('Member limit must be between 1 and 32.')
  if (!Array.isArray(input.members) || input.members.length !== input.memberLimit) errors.push('Members must match the configured member limit.')
  if (!Array.isArray(input.members) || input.members.some((address) => !isAddress(canonicalAddress(address)))) errors.push('Every member must be a valid wallet address.')
  if (Array.isArray(input.members) && addressSet(input.members).size !== input.members.length) errors.push('Members must be unique.')
  if (input.circleType === 'rotating' && input.memberLimit < 3) errors.push('Rotating circles require at least 3 members.')
  if (typeof input.contributionAmount !== 'string' || !/^\d+(\.\d{1,6})?$/.test(input.contributionAmount.trim())) errors.push('Contribution amount must be a positive USDC value with at most 6 decimals.')
  else if (parseUnits(input.contributionAmount, 6) <= 0n) errors.push('Contribution amount must be greater than zero.')
  if (!['daily', 'weekly', 'monthly'].includes(input.frequency)) errors.push('Unsupported contribution frequency.')
  if (!validDate(input.startDate)) errors.push('Start date must use YYYY-MM-DD format.')
  if (!Number.isInteger(input.contributionDeadlineDays) || input.contributionDeadlineDays <= 0) errors.push('Contribution deadline must be positive.')
  if (!Number.isInteger(input.payoutDeadlineDays) || input.payoutDeadlineDays <= input.contributionDeadlineDays) errors.push('Payout deadline must be after the contribution deadline.')
  if (!['automatic', 'protected'].includes(input.settlementMode)) errors.push('Unsupported settlement mode.')
  if (!Array.isArray(input.signers) || ![3, 5].includes(input.signers.length)) errors.push('Signer count must match a supported 2-of-3 or 3-of-5 preset.')
  if (!Array.isArray(input.signers) || input.signers.some((address) => !isAddress(canonicalAddress(address)))) errors.push('Every signer must be a valid wallet address.')
  if (Array.isArray(input.signers) && addressSet(input.signers).size !== input.signers.length) errors.push('Signers must be unique.')
  if (!Number.isInteger(input.threshold) || !Array.isArray(input.signers) || input.threshold <= input.signers.length / 2 || input.threshold > input.signers.length) errors.push('Threshold must be a strict majority of signers.')
  if (input.status !== undefined && input.status !== 'draft' && input.status !== 'pending') errors.push('Client cannot set an onchain draft status.')
  if (input.vault !== undefined) errors.push('Client cannot attach an onchain vault to a draft.')
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { ...input, name: input.name.trim(), members: input.members.map((address) => address.toLowerCase()), signers: input.signers.map((address) => address.toLowerCase()), status: input.status ?? 'draft' } }
}
