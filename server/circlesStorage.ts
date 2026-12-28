import type { Database } from 'bun:sqlite'
import { randomUUID } from 'node:crypto'
import { validateCircleDraftInput, type CircleDraftInput, type ValidatedCircleDraft } from './circlesValidation'

export interface CircleDraftRecord extends ValidatedCircleDraft {
  id: string; ownerAddress: string; version: number; createdAt: number; updatedAt: number
}

export function ensureCircleSchema(database: Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS circle_drafts (
      id TEXT PRIMARY KEY, owner_address TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
      circle_type TEXT NOT NULL, visibility TEXT NOT NULL, member_limit INTEGER NOT NULL,
      contribution_amount TEXT NOT NULL, frequency TEXT NOT NULL, start_date TEXT NOT NULL,
      contribution_deadline_days INTEGER NOT NULL, payout_deadline_days INTEGER NOT NULL,
      settlement_mode TEXT NOT NULL, threshold INTEGER NOT NULL, members_json TEXT NOT NULL,
      signers_json TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('draft','pending')),
      version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_circle_drafts_owner_updated ON circle_drafts(owner_address, updated_at DESC);
    CREATE TABLE IF NOT EXISTS circle_draft_idempotency (
      owner_address TEXT NOT NULL, idempotency_key TEXT NOT NULL, draft_id TEXT NOT NULL REFERENCES circle_drafts(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, PRIMARY KEY (owner_address, idempotency_key)
    );
  `)
}

type Row = Record<string, unknown>
const normalize = (address: string) => address.toLowerCase()
function fromRow(row: Row): CircleDraftRecord {
  return {
    id: String(row.id), ownerAddress: String(row.owner_address), name: String(row.name), description: String(row.description),
    circleType: String(row.circle_type) as CircleDraftRecord['circleType'], visibility: String(row.visibility) as CircleDraftRecord['visibility'],
    memberLimit: Number(row.member_limit), contributionAmount: String(row.contribution_amount), frequency: String(row.frequency) as CircleDraftRecord['frequency'],
    startDate: String(row.start_date), contributionDeadlineDays: Number(row.contribution_deadline_days), payoutDeadlineDays: Number(row.payout_deadline_days),
    settlementMode: String(row.settlement_mode) as CircleDraftRecord['settlementMode'], threshold: Number(row.threshold),
    members: JSON.parse(String(row.members_json)) as string[], signers: JSON.parse(String(row.signers_json)) as string[], status: String(row.status) as CircleDraftRecord['status'],
    version: Number(row.version), createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
  }
}
function valid(input: CircleDraftInput): ValidatedCircleDraft { const result = validateCircleDraftInput(input); if (!result.ok) throw new Error(result.errors.join(' ')); return result.value }

export function createCircleDraft(database: Database, ownerAddress: string, input: CircleDraftInput, idempotencyKey?: string): CircleDraftRecord {
  const owner = normalize(ownerAddress)
  const existing = idempotencyKey ? database.prepare<Row, [string, string]>(`SELECT d.* FROM circle_draft_idempotency i JOIN circle_drafts d ON d.id = i.draft_id WHERE i.owner_address = ? AND i.idempotency_key = ?`).get(owner, idempotencyKey) : null
  if (existing) return fromRow(existing)
  const value = valid(input); const now = Math.floor(Date.now() / 1000); const id = randomUUID()
  const transaction = database.transaction(() => {
    database.prepare(`INSERT INTO circle_drafts (id,owner_address,name,description,circle_type,visibility,member_limit,contribution_amount,frequency,start_date,contribution_deadline_days,payout_deadline_days,settlement_mode,threshold,members_json,signers_json,status,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, owner, value.name, value.description, value.circleType, value.visibility, value.memberLimit, value.contributionAmount, value.frequency, value.startDate, value.contributionDeadlineDays, value.payoutDeadlineDays, value.settlementMode, value.threshold, JSON.stringify(value.members), JSON.stringify(value.signers), value.status, 1, now, now)
    if (idempotencyKey) database.prepare(`INSERT INTO circle_draft_idempotency (owner_address,idempotency_key,draft_id,created_at) VALUES (?,?,?,?)`).run(owner, idempotencyKey, id, now)
  })
  transaction(); return getCircleDraft(database, id, owner)!
}

export function getCircleDraft(database: Database, id: string, ownerAddress: string): CircleDraftRecord | null {
  const row = database.prepare<Row, [string, string]>(`SELECT * FROM circle_drafts WHERE id = ? AND owner_address = ?`).get(id, normalize(ownerAddress)); return row ? fromRow(row) : null
}
export function getCircleDraftById(database: Database, id: string): CircleDraftRecord | null {
  const row = database.prepare<Row, [string]>(`SELECT * FROM circle_drafts WHERE id = ?`).get(id); return row ? fromRow(row) : null
}
export function listCircleDrafts(database: Database, ownerAddress: string): CircleDraftRecord[] {
  return database.prepare<Row, [string]>(`SELECT * FROM circle_drafts WHERE owner_address = ? ORDER BY updated_at DESC`).all(normalize(ownerAddress)).map(fromRow)
}
export function updateCircleDraft(database: Database, ownerAddress: string, id: string, input: CircleDraftInput, expectedVersion: number): CircleDraftRecord {
  const value = valid(input); const result = database.prepare(`UPDATE circle_drafts SET name=?,description=?,circle_type=?,visibility=?,member_limit=?,contribution_amount=?,frequency=?,start_date=?,contribution_deadline_days=?,payout_deadline_days=?,settlement_mode=?,threshold=?,members_json=?,signers_json=?,status=?,version=version+1,updated_at=? WHERE id=? AND owner_address=? AND version=?`).run(value.name, value.description, value.circleType, value.visibility, value.memberLimit, value.contributionAmount, value.frequency, value.startDate, value.contributionDeadlineDays, value.payoutDeadlineDays, value.settlementMode, value.threshold, JSON.stringify(value.members), JSON.stringify(value.signers), value.status, Math.floor(Date.now() / 1000), id, normalize(ownerAddress), expectedVersion)
  if (result.changes === 0) throw new Error('Draft not found or version conflict.')
  return getCircleDraft(database, id, ownerAddress)!
}
export function deleteCircleDraft(database: Database, ownerAddress: string, id: string): boolean {
  return database.prepare(`DELETE FROM circle_drafts WHERE id = ? AND owner_address = ?`).run(id, normalize(ownerAddress)).changes > 0
}
