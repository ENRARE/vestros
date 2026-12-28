import type { Database } from 'bun:sqlite'
import { readCircleEvents, readCircleSources, type CircleIndexedEvent } from './circleIndexStorage.ts'

export interface CircleActivityRecord {
  id: string; source: 'offchain' | 'onchain'; type: string; summary: string; timestamp?: number
  chainId?: number; blockNumber?: string; transactionHash?: string; logIndex?: number
  confirmationState?: 'pending' | 'finalized'; argsJson?: string
}
export interface CircleOnchainActivityResult { records: CircleActivityRecord[]; hasMore: boolean; nextCursor?: string; source: 'onchain'; chainId: number; vaultAddress: string }
export interface CircleSyncStatus { status: 'complete' | 'partial' | 'running' | 'pending' | 'unavailable'; headBlock?: string; finalizedBlock?: string; nextBlock?: string; lag?: string; stale: boolean; error?: string | null; updatedAt?: number | null }

function summary(event: CircleIndexedEvent): string {
  const labels: Record<string, string> = {
    CircleCreated: 'Circle registered by the configured factory', CircleActivated: 'Circle terms activated', CircleCancelled: 'Circle cancelled', CircleTerminated: 'Circle terminated',
    ContributionReceived: 'Contribution recorded by the Circle vault', ContributionRefunded: 'Contribution refund recorded by the Circle vault', MemberInvited: 'Member invited onchain', MetadataHashUpdated: 'Circle metadata commitment updated',
    PayoutExecuted: 'Payout execution recorded', PayoutExpired: 'Payout proposal expired', PayoutProposalInvalidated: 'Payout proposal invalidated', PayoutProposed: 'Payout proposal created',
    RoundRecoveryActivated: 'Round recovery activated', RoundRecoveryEligible: 'Round recovery became eligible', RoundTerminated: 'Round terminated', TermsAccepted: 'Circle terms accepted onchain',
    GovernanceProposalApproved: 'Governance proposal approved', GovernanceProposalExecuted: 'Governance action executed', GovernanceProposalInvalidated: 'Governance proposal invalidated', GovernanceProposalProposed: 'Governance proposal created',
    PayoutApproved: 'Payout approval recorded', SignerSetApproved: 'Signer-set approval recorded', SignerSetExecuted: 'Signer set executed', SignerSetProposed: 'Signer-set change proposed',
  }
  return labels[event.eventName] ?? `Verified ${event.eventName} event`
}

export function queryCircleOnchainActivity(database: Database, query: { chainId: number; vaultAddress: string; limit?: number; cursorBlock?: string; eventName?: string }): CircleOnchainActivityResult {
  const limit = Math.min(100, Math.max(1, query.limit ?? 50))
  const rows = readCircleEvents(database, { ...query, limit: limit + 1 })
  const records = rows.slice(0, limit).map(event => ({ id: `${event.chainId}:${event.contractAddress}:${event.transactionHash}:${event.logIndex}`, source: 'onchain' as const, type: event.eventName, summary: summary(event), timestamp: event.blockTimestamp, chainId: event.chainId, blockNumber: event.blockNumber, transactionHash: event.transactionHash, logIndex: event.logIndex, confirmationState: event.confirmationState === 'orphaned' ? 'pending' : event.confirmationState, argsJson: event.argsJson }))
  const last = records.at(-1)
  return { records, hasMore: rows.length > limit, nextCursor: last?.blockNumber && last.logIndex != null ? `${last.blockNumber}:${last.logIndex}` : undefined, source: 'onchain', chainId: query.chainId, vaultAddress: query.vaultAddress.toLowerCase() }
}

export function queryCircleSyncStatus(database: Database, chainId: number, vaultAddress: string): CircleSyncStatus {
  const sources = readCircleSources(database, chainId).filter(source => source.sourceAddress === vaultAddress.toLowerCase())
  if (!sources.length) return { status: 'unavailable', stale: true, error: 'No Circle indexer source is configured for this vault.' }
  const source = sources[0]
  let lag: string | undefined
  try { lag = (BigInt(source.headBlock) - BigInt(source.nextBlock)).toString() } catch { lag = undefined }
  return { status: source.status, headBlock: source.headBlock, finalizedBlock: source.finalizedBlock, nextBlock: source.nextBlock, lag, stale: source.status !== 'complete' || lag !== '0', error: source.error, updatedAt: source.updatedAt ?? null }
}

export function isDraftActivityAuthorized(database: Database, draftId: string, walletAddress: string): boolean {
  const normalized = walletAddress.toLowerCase()
  return database.prepare<{ ok: number }, [string, string, string]>(`SELECT 1 as ok FROM circle_drafts d WHERE d.id=? AND d.owner_address=? UNION SELECT 1 as ok FROM circle_invitations i WHERE i.draft_id=? AND i.invitee_address=?`).get(draftId, normalized, draftId, normalized) != null
}

export function queryPrivateCircleActivity(database: Database, draftId: string, walletAddress: string): CircleActivityRecord[] {
  if (!isDraftActivityAuthorized(database, draftId, walletAddress)) return []
  const rows = database.prepare<Record<string, unknown>, [string]>(`SELECT id, action, draft_version, created_at FROM circle_invitation_activity WHERE invitation_id IN (SELECT id FROM circle_invitations WHERE draft_id=?) ORDER BY created_at DESC`).all(draftId)
  const draftRows = database.prepare<Record<string, unknown>, [string]>(`SELECT id, action, created_at FROM audit_log WHERE entity='circle_draft' AND entity_id=? AND action IN ('circle.draft.created','circle.draft.updated') ORDER BY created_at DESC`).all(draftId)
  return [...rows.map(row => ({ id: `offchain:${String(row.id)}`, source: 'offchain' as const, type: String(row.action), summary: `Offchain ${String(row.action).replace(/_/g, ' ')}`, timestamp: Number(row.created_at), argsJson: JSON.stringify({ draftVersion: Number(row.draft_version) }) })), ...draftRows.map(row => ({ id: `offchain:${String(row.id)}`, source: 'offchain' as const, type: String(row.action), summary: `Offchain ${String(row.action).replace(/\./g, ' ')}`, timestamp: Number(row.created_at) }))]
}
