import type { Database } from 'bun:sqlite'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { isAddress } from 'viem'
import { agreementHash, canonicalInvitationSnapshot } from './circleAgreement'
import { getCircleDraft, type CircleDraftRecord } from './circlesStorage'
import { recordAgreementAcceptanceWithinInvitationTransaction } from './circleRotationStorage'

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked' | 'review_required'
export type ProposedRole = 'member' | 'signer'
export interface CircleInvitationRecord {
  id: string; draftId: string; ownerAddress: string; inviteeAddress: string; proposedRole: ProposedRole; status: InvitationStatus
  draftVersion: number; snapshotHash: string; snapshot: string; expiresAt: number; createdAt: number
  acceptedAt: number | null; declinedAt: number | null; revokedAt: number | null
}
export interface InvitationCreation { invitation: CircleInvitationRecord; token: string }

export function ensureCircleInvitationSchema(database: Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS circle_invitations (
      id TEXT PRIMARY KEY, draft_id TEXT NOT NULL REFERENCES circle_drafts(id) ON DELETE CASCADE,
      owner_address TEXT NOT NULL, invitee_address TEXT NOT NULL, proposed_role TEXT NOT NULL CHECK (proposed_role IN ('member','signer')),
      token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','expired','revoked','review_required')),
      draft_version INTEGER NOT NULL, snapshot_hash TEXT NOT NULL, snapshot_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, accepted_at INTEGER, declined_at INTEGER, revoked_at INTEGER,
      UNIQUE(draft_id, invitee_address)
    );
    CREATE INDEX IF NOT EXISTS idx_circle_invites_owner ON circle_invitations(owner_address, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_circle_invites_draft_status ON circle_invitations(draft_id, status);
    CREATE TABLE IF NOT EXISTS circle_invitation_activity (
      id TEXT PRIMARY KEY, invitation_id TEXT NOT NULL REFERENCES circle_invitations(id) ON DELETE CASCADE,
      actor_address TEXT NOT NULL, action TEXT NOT NULL, draft_version INTEGER NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS circle_invitation_idempotency (
      owner_address TEXT NOT NULL, idempotency_key TEXT NOT NULL, invitation_id TEXT NOT NULL REFERENCES circle_invitations(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, PRIMARY KEY(owner_address, idempotency_key)
    );
  `)
}

type Row = Record<string, unknown>
const normalize = (value: string) => value.toLowerCase()
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
function fromRow(row: Row): CircleInvitationRecord { return {
  id: String(row.id), draftId: String(row.draft_id), ownerAddress: String(row.owner_address), inviteeAddress: String(row.invitee_address),
  proposedRole: String(row.proposed_role) as ProposedRole, status: String(row.status) as InvitationStatus, draftVersion: Number(row.draft_version),
  snapshotHash: String(row.snapshot_hash), snapshot: String(row.snapshot_json), expiresAt: Number(row.expires_at), createdAt: Number(row.created_at),
  acceptedAt: row.accepted_at == null ? null : Number(row.accepted_at), declinedAt: row.declined_at == null ? null : Number(row.declined_at), revokedAt: row.revoked_at == null ? null : Number(row.revoked_at),
} }
function row(database: Database, id: string): CircleInvitationRecord | null { const value = database.prepare<Row, [string]>(`SELECT * FROM circle_invitations WHERE id = ?`).get(id); return value ? fromRow(value) : null }
function writeActivity(database: Database, invitationId: string, actor: string, action: string, version: number) { database.prepare(`INSERT INTO circle_invitation_activity (id,invitation_id,actor_address,action,draft_version,created_at) VALUES (?,?,?,?,?,unixepoch())`).run(randomUUID(), invitationId, normalize(actor), action, version) }
function expireIfNeeded(database: Database, invitation: CircleInvitationRecord): CircleInvitationRecord {
  if (invitation.status === 'pending' && invitation.expiresAt <= Math.floor(Date.now() / 1000)) {
    database.prepare(`UPDATE circle_invitations SET status='expired' WHERE id=? AND status='pending'`).run(invitation.id)
    return row(database, invitation.id)!
  }
  return invitation
}

export function createInvitation(database: Database, ownerAddress: string, draftId: string, inviteeAddress: string, proposedRole: ProposedRole, idempotencyKey?: string, expiresInSeconds = 7 * 24 * 60 * 60): InvitationCreation {
  const owner = normalize(ownerAddress); const invitee = normalize(inviteeAddress.replace(/^0X/, '0x'))
  if (!isAddress(invitee)) throw new Error('Invalid invitee wallet address.')
  const draft = getCircleDraft(database, draftId, owner); if (!draft) throw new Error('Draft not found.')
  if (invitee === owner) throw new Error('Creator cannot invite themselves.')
  if (!['member', 'signer'].includes(proposedRole)) throw new Error('Invalid proposed role.')
  if (idempotencyKey) { const existing = database.prepare<Row, [string, string]>(`SELECT i.* FROM circle_invitation_idempotency x JOIN circle_invitations i ON i.id=x.invitation_id WHERE x.owner_address=? AND x.idempotency_key=?`).get(owner, idempotencyKey); if (existing) return { invitation: fromRow(existing), token: '' } }
  const existingInvite = database.prepare<Row, [string, string]>(`SELECT id FROM circle_invitations WHERE draft_id=? AND invitee_address=?`).get(draftId, invitee)
  if (existingInvite) throw new Error('Wallet already has an invitation for this draft.')
  const invitedCount = Number((database.prepare<{ count: number }, [string]>(`SELECT COUNT(*) as count FROM circle_invitations WHERE draft_id=? AND status NOT IN ('revoked','expired','declined')`).get(draftId)?.count ?? 0))
  if (invitedCount >= Math.max(0, draft.memberLimit - 1)) throw new Error('Circle invitation capacity has been reached.')
  const token = randomBytes(32).toString('base64url'); const now = Math.floor(Date.now() / 1000); const expiresAt = now + Math.min(Math.max(expiresInSeconds, 60), 30 * 24 * 60 * 60)
  const snapshot = canonicalInvitationSnapshot(draft, proposedRole); const id = randomUUID()
  const transaction = database.transaction(() => {
    database.prepare(`INSERT INTO circle_invitations (id,draft_id,owner_address,invitee_address,proposed_role,token_hash,status,draft_version,snapshot_hash,snapshot_json,expires_at,created_at) VALUES (?,?,?,?,?,?, 'pending',?,?,?,?,?)`).run(id, draftId, owner, invitee, proposedRole, hashToken(token), draft.version, agreementHash(snapshot), snapshot, expiresAt, now)
    if (idempotencyKey) database.prepare(`INSERT INTO circle_invitation_idempotency (owner_address,idempotency_key,invitation_id,created_at) VALUES (?,?,?,?)`).run(owner, idempotencyKey, id, now)
    writeActivity(database, id, owner, 'invitation_created', draft.version)
  }); transaction()
  return { invitation: row(database, id)!, token }
}

export function listInvitations(database: Database, ownerAddress: string, draftId: string): CircleInvitationRecord[] {
  return database.prepare<Row, [string, string]>(`SELECT * FROM circle_invitations WHERE owner_address=? AND draft_id=? ORDER BY created_at DESC`).all(normalize(ownerAddress), draftId).map((value) => expireIfNeeded(database, fromRow(value)))
}
export function findInvitationByToken(database: Database, token: string): CircleInvitationRecord | null { const value = database.prepare<Row, [string]>(`SELECT * FROM circle_invitations WHERE token_hash=?`).get(hashToken(token)); return value ? expireIfNeeded(database, fromRow(value)) : null }
export function getInvitation(database: Database, ownerAddress: string, id: string): CircleInvitationRecord | null { const value = database.prepare<Row, [string, string]>(`SELECT * FROM circle_invitations WHERE owner_address=? AND id=?`).get(normalize(ownerAddress), id); return value ? expireIfNeeded(database, fromRow(value)) : null }
export function acceptInvitation(database: Database, token: string, actorAddress: string): CircleInvitationRecord {
  const actor = normalize(actorAddress); const current = findInvitationByToken(database, token); if (!current) throw new Error('Invitation not found.')
  if (current.inviteeAddress !== actor) throw new Error('Invitation is restricted to another wallet.')
  const draft = getCircleDraft(database, current.draftId, current.ownerAddress); if (!draft) throw new Error('Draft not found.')
  const snapshot = canonicalInvitationSnapshot(draft, current.proposedRole); const currentHash = agreementHash(snapshot)
  if (current.snapshotHash !== currentHash || current.draftVersion !== draft.version) { database.prepare(`UPDATE circle_invitations SET status='review_required' WHERE id=? AND status IN ('pending','accepted')`).run(current.id); throw new Error('Circle terms changed; review and accept the updated invitation.') }
  if (current.status === 'accepted') return current
  if (!['pending', 'review_required'].includes(current.status)) throw new Error(`Invitation is ${current.status}.`)
  const accepted = Number((database.prepare<{ count: number }, [string]>(`SELECT COUNT(*) as count FROM circle_invitations WHERE draft_id=? AND status='accepted'`).get(current.draftId)?.count ?? 0))
  if (accepted >= Math.max(0, draft.memberLimit - 1)) throw new Error('Circle membership capacity has been reached.')
  const now = Math.floor(Date.now() / 1000); const transaction = database.transaction(() => { database.prepare(`UPDATE circle_invitations SET status='accepted',accepted_at=? WHERE id=? AND status IN ('pending','review_required')`).run(now, current.id); recordAgreementAcceptanceWithinInvitationTransaction(database, current.draftId, actor); writeActivity(database, current.id, actor, 'invitation_accepted', draft.version) }); transaction(); return row(database, current.id)!
}
export function declineInvitation(database: Database, token: string, actorAddress: string): CircleInvitationRecord {
  const actor = normalize(actorAddress); const current = findInvitationByToken(database, token); if (!current) throw new Error('Invitation not found.')
  if (current.inviteeAddress !== actor) throw new Error('Invitation is restricted to another wallet.')
  if (!['pending', 'review_required'].includes(current.status)) throw new Error(`Invitation is ${current.status}.`)
  const now = Math.floor(Date.now() / 1000); const transaction = database.transaction(() => { database.prepare(`UPDATE circle_invitations SET status='declined',declined_at=? WHERE id=? AND status IN ('pending','review_required')`).run(now, current.id); writeActivity(database, current.id, actor, 'invitation_declined', current.draftVersion) }); transaction(); return row(database, current.id)!
}
export function revokeInvitation(database: Database, ownerAddress: string, id: string): CircleInvitationRecord {
  const current = getInvitation(database, ownerAddress, id); if (!current) throw new Error('Invitation not found.')
  if (current.status === 'accepted') throw new Error('Accepted participation cannot be revoked silently.')
  database.prepare(`UPDATE circle_invitations SET status='revoked',revoked_at=unixepoch() WHERE id=? AND owner_address=?`).run(id, normalize(ownerAddress)); writeActivity(database, id, ownerAddress, 'invitation_revoked', current.draftVersion); return row(database, id)!
}
export function updateProposedRole(database: Database, ownerAddress: string, id: string, role: ProposedRole): CircleInvitationRecord {
  if (!['member', 'signer'].includes(role)) throw new Error('Invalid proposed role.')
  const current = getInvitation(database, ownerAddress, id); if (!current) throw new Error('Invitation not found.')
  if (['revoked', 'expired', 'declined'].includes(current.status)) throw new Error('Inactive invitation cannot change role.')
  const draft = getCircleDraft(database, current.draftId, current.ownerAddress); if (!draft) throw new Error('Draft not found.')
  const nextStatus = current.status === 'accepted' ? 'review_required' : current.status; const snapshot = canonicalInvitationSnapshot(draft, role); database.prepare(`UPDATE circle_invitations SET proposed_role=?,status=?,draft_version=?,snapshot_hash=?,snapshot_json=? WHERE id=? AND owner_address=?`).run(role, nextStatus, draft.version, agreementHash(snapshot), snapshot, id, normalize(ownerAddress)); writeActivity(database, id, ownerAddress, 'proposed_role_updated', draft.version); return row(database, id)!
}
export function invalidateInvitationVersions(database: Database, draft: CircleDraftRecord): void {
  const invitations = database.prepare<Row, [string]>(`SELECT * FROM circle_invitations WHERE draft_id=? AND status IN ('pending','accepted','review_required')`).all(draft.id)
  for (const value of invitations) { const current = fromRow(value); const hash = agreementHash(canonicalInvitationSnapshot(draft, current.proposedRole)); if (current.snapshotHash !== hash || current.draftVersion !== draft.version) database.prepare(`UPDATE circle_invitations SET status='review_required' WHERE id=?`).run(current.id) }
}
