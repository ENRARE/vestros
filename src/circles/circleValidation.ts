import { isAddress, parseUnits } from 'viem'

export type CircleFrequency = 'daily' | 'weekly' | 'monthly'
export type CircleVisibility = 'invite-only' | 'private' | 'discoverable'
export type CircleSettlement = 'automatic' | 'protected'

export interface CircleDraft {
  name: string
  description: string
  type: 'rotating' | 'savings'
  visibility: CircleVisibility
  memberLimit: number
  contributionAmount: string
  frequency: CircleFrequency
  startDate: string
  contributionDeadlineDays?: number
  payoutDeadlineDays?: number
  settlementMode: CircleSettlement
  members: string[]
  signers: string[]
  threshold: number
  proposalLifetimeDays?: number
}

export const DEFAULT_CIRCLE_DRAFT: CircleDraft = {
  name: '', description: '', type: 'rotating', visibility: 'invite-only',
  memberLimit: 3, contributionAmount: '100', frequency: 'monthly', startDate: '',
  contributionDeadlineDays: 7, payoutDeadlineDays: 14, settlementMode: 'protected',
  members: [], signers: [], threshold: 2,
}

const unique = (values: string[]) => new Set(values.map((value) => value.toLowerCase())).size === values.length

export function validateCircleDraft(draft: CircleDraft): string[] {
  const errors: string[] = []
  if (!draft.name.trim()) errors.push('Circle name is required.')
  if (!Number.isInteger(draft.memberLimit) || draft.memberLimit < 1 || draft.memberLimit > 32) errors.push('Member limit must be between 1 and 32.')
  if (draft.members.length > draft.memberLimit) errors.push('Members cannot exceed the member limit.')
  if (draft.members.length < draft.memberLimit) errors.push('Add members until the member limit is reached.')
  if (draft.type === 'rotating' && (draft.memberLimit < 3 || draft.members.length < 3)) errors.push('A rotating circle needs at least 3 members.')
  if (draft.type === 'rotating' && draft.members.length < 3) errors.push('At least 3 members are required for a rotating circle.')
  if (draft.members.some((member) => !isAddress(member))) errors.push('Every member must be a valid wallet address.')
  if (!unique(draft.members)) errors.push('Members must be unique.')
  if (!draft.contributionAmount.trim()) errors.push('Contribution amount is required.')
  else {
    try {
      parseUnits(draft.contributionAmount, 6)
      if (!/^\d+(\.\d{1,6})?$/.test(draft.contributionAmount.trim())) errors.push('Contribution amount must use at most 6 decimals.')
      else if (parseUnits(draft.contributionAmount, 6) <= 0n) errors.push('Contribution amount must be greater than zero.')
    } catch { errors.push('Contribution amount must use at most 6 decimals.') }
  }
  if (![3, 5].includes(draft.signers.length)) errors.push('Signer count must match a supported 2-of-3 or 3-of-5 preset.')
  if (draft.signers.some((signer) => !isAddress(signer))) errors.push('Every signer must be a valid wallet address.')
  if (!unique(draft.signers)) errors.push('Signers must be unique.')
  if (!Number.isInteger(draft.threshold) || draft.threshold <= draft.signers.length / 2 || draft.threshold > draft.signers.length) errors.push('Threshold must be a strict majority of signers.')
  if (![2, 3].includes(draft.threshold) && [3, 5].includes(draft.signers.length)) errors.push('Choose the supported 2-of-3 or 3-of-5 signing threshold.')
  if (draft.contributionDeadlineDays !== undefined && draft.payoutDeadlineDays !== undefined && (draft.contributionDeadlineDays <= 0 || draft.payoutDeadlineDays <= draft.contributionDeadlineDays)) errors.push('Payout deadline must be after the contribution deadline.')
  return errors
}
