import type { Database } from 'bun:sqlite'
import { randomUUID } from 'node:crypto'
import {
  assessFactoryCompatibility,
  buildAgreementInputFromDraft,
  validateFiveMemberAgreement,
  type AgreementIssue,
  type FactoryCompatibility,
  type FiveMemberAgreement,
  type FiveMemberAgreementInput,
  type CircleRotationDraftSource,
} from '../src/circles/circleRotation.ts'
import type { CircleDraftRecord } from './circlesStorage'

export interface CircleAgreementVersionRecord {
  draftId: string
  version: number
  draftVersion: number
  hash: string
  canonicalJson: string
  agreement: FiveMemberAgreement
  createdBy: string
  createdAt: number
}

export interface CircleAgreementAcceptanceRecord {
  draftId: string
  agreementVersion: number
  agreementHash: string
  participantAddress: string
  acceptedAt: number
}

export interface CircleParticipantAcceptance {
  address: string
  roles: string[]
  accepted: boolean
  acceptedAt: number | null
  invitationStatus: string | null
}

export interface CircleAgreementReadiness {
  status: 'not_validated' | 'stale' | 'blocked' | 'awaiting_acceptance' | 'ready'
  ready: boolean
  currentVersion: number | null
  agreementHash: string | null
  draftVersion: number
  agreementDraftVersion: number | null
  allMembersAccepted: boolean
  allSignersAccepted: boolean
  participants: CircleParticipantAcceptance[]
  errors: AgreementIssue[]
  warnings: AgreementIssue[]
}

export interface CircleAgreementEvaluation {
  validation: ReturnType<typeof validateFiveMemberAgreement>
  compatibility?: FactoryCompatibility
  stored?: CircleAgreementVersionRecord
}

type Row = Record<string, unknown>
const normalize = (value: string) => value.replace(/^0X/, '0x').toLowerCase()

export function ensureCircleRotationSchema(database: Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS circle_agreement_versions (
      draft_id TEXT NOT NULL REFERENCES circle_drafts(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      draft_version INTEGER NOT NULL,
      agreement_hash TEXT NOT NULL,
      canonical_json TEXT NOT NULL,
      agreement_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (draft_id, version)
    );
    CREATE INDEX IF NOT EXISTS idx_circle_agreements_latest ON circle_agreement_versions(draft_id, version DESC);
    CREATE TABLE IF NOT EXISTS circle_agreement_acceptances (
      draft_id TEXT NOT NULL REFERENCES circle_drafts(id) ON DELETE CASCADE,
      agreement_version INTEGER NOT NULL,
      agreement_hash TEXT NOT NULL,
      participant_address TEXT NOT NULL,
      accepted_at INTEGER NOT NULL,
      PRIMARY KEY (draft_id, agreement_version, participant_address),
      FOREIGN KEY (draft_id, agreement_version) REFERENCES circle_agreement_versions(draft_id, version) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_circle_agreement_acceptances_current ON circle_agreement_acceptances(draft_id, agreement_version, participant_address);
  `)
}

function fromAgreementRow(row: Row): CircleAgreementVersionRecord {
  return {
    draftId: String(row.draft_id),
    version: Number(row.version),
    draftVersion: Number(row.draft_version),
    hash: String(row.agreement_hash),
    canonicalJson: String(row.canonical_json),
    agreement: JSON.parse(String(row.agreement_json)) as FiveMemberAgreement,
    createdBy: String(row.created_by),
    createdAt: Number(row.created_at),
  }
}

function currentRow(database: Database, draftId: string): Row | null {
  try {
    return database.prepare<Row, [string]>(`SELECT * FROM circle_agreement_versions WHERE draft_id=? ORDER BY version DESC LIMIT 1`).get(draftId) ?? null
  } catch {
    return null
  }
}

export function getCurrentCircleAgreement(database: Database, draftId: string): CircleAgreementVersionRecord | null {
  const row = currentRow(database, draftId)
  return row ? fromAgreementRow(row) : null
}

function inputFromDraft(draft: CircleDraftRecord, input: Omit<FiveMemberAgreementInput, 'creatorAddress' | 'name' | 'description' | 'members' | 'contributionAmount' | 'cadence' | 'startAt' | 'contributionDeadlineOffsetSeconds' | 'payoutDeadlineOffsetSeconds' | 'signerRoles' | 'threshold' | 'settlementMode'> & Partial<Pick<FiveMemberAgreementInput, 'rotationRecipients' | 'signerRoles' | 'proposalLifetimeSeconds'>>): FiveMemberAgreementInput {
  const source: CircleRotationDraftSource = {
    creatorAddress: draft.ownerAddress,
    name: draft.name,
    description: draft.description,
    members: draft.members,
    contributionAmount: draft.contributionAmount,
    frequency: draft.frequency,
    startDate: draft.startDate,
    contributionDeadlineDays: draft.contributionDeadlineDays,
    payoutDeadlineDays: draft.payoutDeadlineDays,
    signers: draft.signers,
    threshold: draft.threshold,
    settlementMode: draft.settlementMode,
  }
  return buildAgreementInputFromDraft(source, {
    chainId: input.chainId,
    usdcAddress: input.usdcAddress,
    rotationRecipients: input.rotationRecipients,
    signerRoles: input.signerRoles,
    proposalLifetimeSeconds: input.proposalLifetimeSeconds,
  })
}

export function evaluateCircleAgreement(draft: CircleDraftRecord, input: FiveMemberAgreementInput, referenceTimestamp = Math.floor(Date.now() / 1000)): CircleAgreementEvaluation {
  const validation = validateFiveMemberAgreement(input, referenceTimestamp)
  if (!validation.ok || !validation.agreement) return { validation }
  return { validation, compatibility: assessFactoryCompatibility(validation.agreement, referenceTimestamp) }
}

export function evaluateCircleDraftAgreement(
  draft: CircleDraftRecord,
  input: Omit<FiveMemberAgreementInput, 'creatorAddress' | 'name' | 'description' | 'members' | 'contributionAmount' | 'cadence' | 'startAt' | 'contributionDeadlineOffsetSeconds' | 'payoutDeadlineOffsetSeconds' | 'signerRoles' | 'threshold' | 'settlementMode'> & Partial<Pick<FiveMemberAgreementInput, 'rotationRecipients' | 'signerRoles' | 'proposalLifetimeSeconds'>>,
  referenceTimestamp = Math.floor(Date.now() / 1000),
): CircleAgreementEvaluation {
  return evaluateCircleAgreement(draft, inputFromDraft(draft, input), referenceTimestamp)
}

export function upsertCircleAgreement(database: Database, draft: CircleDraftRecord, input: FiveMemberAgreementInput, actorAddress: string, referenceTimestamp = Math.floor(Date.now() / 1000)): CircleAgreementEvaluation {
  const evaluation = evaluateCircleAgreement(draft, input, referenceTimestamp)
  if (!evaluation.validation.ok || !evaluation.validation.agreement || !evaluation.validation.canonicalJson || !evaluation.validation.hash || !evaluation.compatibility) return evaluation
  const actor = normalize(actorAddress)
  const previous = getCurrentCircleAgreement(database, draft.id)
  if (previous?.draftVersion === draft.version && previous.hash === evaluation.validation.hash) return { ...evaluation, stored: previous }
  const nextVersion = (previous?.version ?? 0) + 1
  const now = Math.floor(Date.now() / 1000)
  const transaction = database.transaction(() => {
    database.prepare(`INSERT INTO circle_agreement_versions (draft_id,version,draft_version,agreement_hash,canonical_json,agreement_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`).run(
      draft.id, nextVersion, draft.version, evaluation.validation.hash, evaluation.validation.canonicalJson, JSON.stringify(evaluation.validation.agreement), actor, now,
    )
    const acceptedInvitations = database.prepare<{ id: string }, [string]>(`SELECT id FROM circle_invitations WHERE draft_id=? AND status='accepted'`).all(draft.id)
    database.prepare(`UPDATE circle_invitations SET status='review_required' WHERE draft_id=? AND status='accepted'`).run(draft.id)
    for (const invitation of acceptedInvitations) database.prepare(`INSERT INTO circle_invitation_activity (id,invitation_id,actor_address,action,draft_version,created_at) VALUES (?,?,?,?,?,?)`).run(
      randomUUID(), invitation.id, actor, 'agreement_review_required', draft.version, now,
    )
  })
  transaction()
  return { ...evaluation, stored: getCurrentCircleAgreement(database, draft.id) ?? undefined }
}

function currentDraftVersion(database: Database, draftId: string): number | null {
  const row = database.prepare<{ version: number }, [string]>(`SELECT version FROM circle_drafts WHERE id=?`).get(draftId)
  return row ? Number(row.version) : null
}

function isAcceptedInvitation(database: Database, draftId: string, participant: string): boolean {
  const row = database.prepare<{ ok: number }, [string, string]>(`SELECT 1 as ok FROM circle_invitations WHERE draft_id=? AND invitee_address=? AND status='accepted' LIMIT 1`).get(draftId, normalize(participant))
  return row != null
}

export function recordAgreementAcceptance(
  database: Database,
  draftId: string,
  participantAddress: string,
  options: { expectedVersion?: number; expectedHash?: string; allowOwner?: boolean; requireInvitation?: boolean } = {},
): CircleAgreementAcceptanceRecord {
  const current = validateAcceptance(database, draftId, participantAddress, options)
  const transaction = database.transaction(() => writeAgreementAcceptance(database, current, participantAddress))
  return transaction() as CircleAgreementAcceptanceRecord
}

function validateAcceptance(
  database: Database,
  draftId: string,
  participantAddress: string,
  options: { expectedVersion?: number; expectedHash?: string; requireInvitation?: boolean },
): CircleAgreementVersionRecord {
  const current = getCurrentCircleAgreement(database, draftId)
  if (!current) throw new Error('Circle agreement has not been validated.')
  const actor = normalize(participantAddress)
  const draftVersion = currentDraftVersion(database, draftId)
  if (draftVersion == null || draftVersion !== current.draftVersion) throw new Error('Circle agreement is stale; validate the current draft before accepting.')
  if (options.expectedVersion !== undefined && options.expectedVersion !== current.version) throw new Error('Circle agreement version is stale.')
  if (options.expectedHash !== undefined && options.expectedHash !== current.hash) throw new Error('Circle agreement hash is stale.')
  const member = current.agreement.members.includes(actor)
  const signer = current.agreement.signerRoles.some((entry) => entry.address === actor)
  if (!member && !signer) throw new Error('Wallet is not a proposed member or signer for this agreement.')
  const owner = database.prepare<{ owner_address: string }, [string]>(`SELECT owner_address FROM circle_drafts WHERE id=?`).get(draftId)?.owner_address?.toLowerCase()
  if (options.requireInvitation !== false && actor !== owner && !isAcceptedInvitation(database, draftId, actor)) throw new Error('Accept the exact-wallet invitation before accepting the agreement.')
  return current
}

function writeAgreementAcceptance(database: Database, current: CircleAgreementVersionRecord, participantAddress: string): CircleAgreementAcceptanceRecord {
  const actor = normalize(participantAddress)
  const acceptedAt = Math.floor(Date.now() / 1000)
  database.prepare(`INSERT INTO circle_agreement_acceptances (draft_id,agreement_version,agreement_hash,participant_address,accepted_at) VALUES (?,?,?,?,?) ON CONFLICT(draft_id,agreement_version,participant_address) DO UPDATE SET agreement_hash=excluded.agreement_hash,accepted_at=excluded.accepted_at`).run(current.draftId, current.version, current.hash, actor, acceptedAt)
  return { draftId: current.draftId, agreementVersion: current.version, agreementHash: current.hash, participantAddress: actor, acceptedAt }
}

export function recordAgreementAcceptanceWithinInvitationTransaction(database: Database, draftId: string, participantAddress: string): CircleAgreementAcceptanceRecord | null {
  if (!getCurrentCircleAgreement(database, draftId)) return null
  const current = validateAcceptance(database, draftId, participantAddress, { requireInvitation: true })
  return writeAgreementAcceptance(database, current, participantAddress)
}

export function listAgreementAcceptances(database: Database, draftId: string): CircleAgreementAcceptanceRecord[] {
  const current = getCurrentCircleAgreement(database, draftId)
  if (!current) return []
  return database.prepare<Row, [string, number, string]>(`SELECT * FROM circle_agreement_acceptances WHERE draft_id=? AND agreement_version=? AND agreement_hash=? ORDER BY participant_address`).all(draftId, current.version, current.hash).map((row) => ({
    draftId: String(row.draft_id), agreementVersion: Number(row.agreement_version), agreementHash: String(row.agreement_hash), participantAddress: String(row.participant_address), acceptedAt: Number(row.accepted_at),
  }))
}

export function agreementReadiness(database: Database, draft: CircleDraftRecord, referenceTimestamp = Math.floor(Date.now() / 1000)): CircleAgreementReadiness {
  const current = getCurrentCircleAgreement(database, draft.id)
  if (!current) return { status: 'not_validated', ready: false, currentVersion: null, agreementHash: null, draftVersion: draft.version, agreementDraftVersion: null, allMembersAccepted: false, allSignersAccepted: false, participants: [], errors: [{ code: 'AGREEMENT_NOT_VALIDATED', message: 'Validate the five-member agreement before collecting acceptance.', severity: 'error' }], warnings: [] }
  const compatibility = assessFactoryCompatibility(current.agreement, referenceTimestamp)
  const accepted = new Map(listAgreementAcceptances(database, draft.id).map((entry) => [entry.participantAddress, entry]))
  const roles = new Map<string, Set<string>>()
  for (const member of current.agreement.members) roles.set(member, new Set(['member']))
  for (const signer of current.agreement.signerRoles) {
    const set = roles.get(signer.address) ?? new Set<string>()
    set.add(`signer:${signer.role}`)
    roles.set(signer.address, set)
  }
  const participants: CircleParticipantAcceptance[] = [...roles.entries()].map(([address, values]) => {
    const row = accepted.get(address)
    const invitation = database.prepare<{ status: string }, [string, string]>(`SELECT status FROM circle_invitations WHERE draft_id=? AND invitee_address=? ORDER BY created_at DESC LIMIT 1`).get(draft.id, address)
    return { address, roles: [...values], accepted: row != null, acceptedAt: row?.acceptedAt ?? null, invitationStatus: invitation?.status ?? null }
  })
  const allMembersAccepted = current.agreement.members.every((member) => accepted.has(member))
  const allSignersAccepted = current.agreement.signerRoles.every((signer) => accepted.has(signer.address))
  const errors = [...compatibility.errors]
  if (current.draftVersion !== draft.version) errors.push({ code: 'STALE_AGREEMENT', message: 'Draft changed after this agreement was generated; revalidate before accepting.', severity: 'error' })
  if (!allMembersAccepted) errors.push({ code: 'MEMBER_ACCEPTANCE_PENDING', message: 'Every proposed member must accept the current agreement version and hash.', severity: 'error' })
  if (!allSignersAccepted) errors.push({ code: 'SIGNER_ACCEPTANCE_PENDING', message: 'Every proposed signer must accept the current agreement version and hash.', severity: 'error' })
  const status: CircleAgreementReadiness['status'] = current.draftVersion !== draft.version ? 'stale' : !compatibility.ok ? 'blocked' : allMembersAccepted && allSignersAccepted ? 'ready' : 'awaiting_acceptance'
  return { status, ready: status === 'ready', currentVersion: current.version, agreementHash: current.hash, draftVersion: draft.version, agreementDraftVersion: current.draftVersion, allMembersAccepted, allSignersAccepted, participants, errors, warnings: [...compatibility.warnings] }
}
