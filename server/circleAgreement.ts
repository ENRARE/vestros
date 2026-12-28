import { createHash } from 'node:crypto'
import type { CircleDraftRecord } from './circlesStorage'

export interface CircleAgreementSnapshot {
  name: string; description: string; memberLimit: number; contributionAmount: string; frequency: string; startDate: string
  contributionDeadlineDays: number; payoutDeadlineDays: number; settlementMode: string; threshold: number; members: string[]; signers: string[]
}

export function materialCircleTerms(draft: CircleDraftRecord): CircleAgreementSnapshot {
  return {
    name: draft.name, description: draft.description, memberLimit: draft.memberLimit, contributionAmount: draft.contributionAmount,
    frequency: draft.frequency, startDate: draft.startDate, contributionDeadlineDays: draft.contributionDeadlineDays,
    payoutDeadlineDays: draft.payoutDeadlineDays, settlementMode: draft.settlementMode, threshold: draft.threshold,
    members: [...draft.members].map((value) => value.toLowerCase()).sort(), signers: [...draft.signers].map((value) => value.toLowerCase()).sort(),
  }
}

export function canonicalAgreementSnapshot(draft: CircleDraftRecord): string { return JSON.stringify(materialCircleTerms(draft)) }
export function canonicalInvitationSnapshot(draft: CircleDraftRecord, proposedRole: string): string { return JSON.stringify({ ...materialCircleTerms(draft), proposedRole }) }
export function agreementHash(snapshot: string): string { return createHash('sha256').update(snapshot).digest('hex') }
