import type { Database } from 'bun:sqlite'

export type CircleSourceKind = 'factory' | 'vault' | 'policy'
export type CircleIndexStatus = 'pending' | 'running' | 'complete' | 'partial' | 'unavailable'
export type CircleConfirmationState = 'pending' | 'finalized' | 'orphaned'

export interface CircleIndexSourceRow {
  chainId: number; sourceAddress: string; sourceKind: CircleSourceKind; startBlock: string
  nextBlock: string; headBlock: string; finalizedBlock: string; confirmationDepth: number
  status: CircleIndexStatus; error: string | null; lastBlockHash: string | null
  updatedAt?: number
}

export interface CircleIndexedEvent {
  chainId: number; contractAddress: string; vaultAddress?: string; sourceKind: CircleSourceKind
  eventName: string; eventTopic: string; blockNumber: string; blockHash: string
  blockTimestamp?: number; transactionHash: string; logIndex: number; argsJson: string
  confirmationState: CircleConfirmationState
}

export interface CircleEventQuery { chainId: number; vaultAddress: string; limit?: number; cursorBlock?: string; cursorLogIndex?: number; eventName?: string }
export interface CircleVerifiedVaultRow { chainId: number; vaultAddress: string; factoryAddress: string; policyAddress?: string; creatorAddress?: string; circleId?: string; createdBlock: string; createdTxHash?: string; status: string }

function address(value: string): string { return value.toLowerCase() }

export function ensureCircleIndexSchema(database: Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS circle_index_sources (
      chain_id INTEGER NOT NULL, source_address TEXT NOT NULL, source_kind TEXT NOT NULL CHECK (source_kind IN ('factory','vault','policy')),
      start_block TEXT NOT NULL DEFAULT '0', next_block TEXT NOT NULL DEFAULT '0', head_block TEXT NOT NULL DEFAULT '0',
      finalized_block TEXT NOT NULL DEFAULT '0', confirmation_depth INTEGER NOT NULL DEFAULT 12,
      status TEXT NOT NULL DEFAULT 'pending', error TEXT, last_block_hash TEXT, updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (chain_id, source_address, source_kind)
    );
    CREATE TABLE IF NOT EXISTS circle_verified_vaults (
      chain_id INTEGER NOT NULL, vault_address TEXT NOT NULL, factory_address TEXT NOT NULL, policy_address TEXT,
      creator_address TEXT, circle_id TEXT, created_block TEXT NOT NULL, created_tx_hash TEXT,
      status TEXT NOT NULL DEFAULT 'verified', updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (chain_id, vault_address)
    );
    CREATE TABLE IF NOT EXISTS circle_indexed_events (
      chain_id INTEGER NOT NULL, contract_address TEXT NOT NULL, vault_address TEXT, source_kind TEXT NOT NULL,
      event_name TEXT NOT NULL, event_topic TEXT NOT NULL, block_number TEXT NOT NULL, block_hash TEXT NOT NULL,
      block_timestamp INTEGER, tx_hash TEXT NOT NULL, log_index INTEGER NOT NULL, args_json TEXT NOT NULL,
      confirmation_state TEXT NOT NULL DEFAULT 'pending' CHECK (confirmation_state IN ('pending','finalized','orphaned')),
      indexed_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (chain_id, contract_address, tx_hash, log_index)
    );
    CREATE INDEX IF NOT EXISTS idx_circle_events_vault_block ON circle_indexed_events(chain_id, vault_address, block_number, log_index);
    CREATE INDEX IF NOT EXISTS idx_circle_events_name ON circle_indexed_events(chain_id, event_name, block_number);
  `)
}

export function insertCircleEvents(database: Database, events: readonly CircleIndexedEvent[]): void {
  if (!events.length) return
  const transaction = database.transaction(() => {
    const statement = database.prepare(`INSERT INTO circle_indexed_events
      (chain_id, contract_address, vault_address, source_kind, event_name, event_topic, block_number, block_hash, block_timestamp, tx_hash, log_index, args_json, confirmation_state)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(chain_id, contract_address, tx_hash, log_index) DO UPDATE SET
        vault_address=excluded.vault_address, source_kind=excluded.source_kind, event_name=excluded.event_name,
        event_topic=excluded.event_topic, block_number=excluded.block_number, block_hash=excluded.block_hash,
        block_timestamp=excluded.block_timestamp, args_json=excluded.args_json, confirmation_state=excluded.confirmation_state, indexed_at=unixepoch()`)
    for (const event of events) statement.run(event.chainId, address(event.contractAddress), event.vaultAddress ? address(event.vaultAddress) : null, event.sourceKind, event.eventName, event.eventTopic, event.blockNumber, event.blockHash, event.blockTimestamp ?? null, event.transactionHash.toLowerCase(), event.logIndex, event.argsJson, event.confirmationState)
  })
  transaction()
}

function insertCircleEventsInternal(database: Database, events: readonly CircleIndexedEvent[]): void {
  const statement = database.prepare(`INSERT INTO circle_indexed_events
    (chain_id, contract_address, vault_address, source_kind, event_name, event_topic, block_number, block_hash, block_timestamp, tx_hash, log_index, args_json, confirmation_state)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(chain_id, contract_address, tx_hash, log_index) DO UPDATE SET
      vault_address=excluded.vault_address, source_kind=excluded.source_kind, event_name=excluded.event_name,
      event_topic=excluded.event_topic, block_number=excluded.block_number, block_hash=excluded.block_hash,
      block_timestamp=excluded.block_timestamp, args_json=excluded.args_json, confirmation_state=excluded.confirmation_state, indexed_at=unixepoch()`)
  for (const event of events) statement.run(event.chainId, address(event.contractAddress), event.vaultAddress ? address(event.vaultAddress) : null, event.sourceKind, event.eventName, event.eventTopic, event.blockNumber, event.blockHash, event.blockTimestamp ?? null, event.transactionHash.toLowerCase(), event.logIndex, event.argsJson, event.confirmationState)
}

export function ingestCircleBatch(database: Database, events: readonly CircleIndexedEvent[], checkpoint: CircleIndexSourceRow): void {
  const transaction = database.transaction(() => {
    insertCircleEventsInternal(database, events)
    saveCircleCheckpoint(database, checkpoint)
  })
  transaction()
}

export function saveVerifiedCircleVault(database: Database, vault: CircleVerifiedVaultRow): void {
  database.prepare(`INSERT INTO circle_verified_vaults
    (chain_id,vault_address,factory_address,policy_address,creator_address,circle_id,created_block,created_tx_hash,status,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(chain_id,vault_address) DO UPDATE SET factory_address=excluded.factory_address,policy_address=excluded.policy_address,creator_address=excluded.creator_address,circle_id=excluded.circle_id,created_block=excluded.created_block,created_tx_hash=COALESCE(circle_verified_vaults.created_tx_hash,excluded.created_tx_hash),status=excluded.status,updated_at=unixepoch()`)
    .run(vault.chainId, address(vault.vaultAddress), address(vault.factoryAddress), vault.policyAddress ? address(vault.policyAddress) : null, vault.creatorAddress ? address(vault.creatorAddress) : null, vault.circleId ?? null, vault.createdBlock, vault.createdTxHash ?? null, vault.status)
}

export function readVerifiedCircleVaults(database: Database, chainId: number): CircleVerifiedVaultRow[] {
  const rows = database.prepare<Record<string, unknown>, [number]>('SELECT * FROM circle_verified_vaults WHERE chain_id = ? AND status = \'verified\' ORDER BY CAST(created_block AS INTEGER)').all(chainId)
  return rows.map(row => ({ chainId: Number(row.chain_id), vaultAddress: String(row.vault_address), factoryAddress: String(row.factory_address), policyAddress: row.policy_address == null ? undefined : String(row.policy_address), creatorAddress: row.creator_address == null ? undefined : String(row.creator_address), circleId: row.circle_id == null ? undefined : String(row.circle_id), createdBlock: String(row.created_block), createdTxHash: row.created_tx_hash == null ? undefined : String(row.created_tx_hash), status: String(row.status) }))
}

export function markCircleEventsOrphaned(database: Database, chainId: number, contractAddress: string, fromBlock: string): void {
  database.prepare(`UPDATE circle_indexed_events SET confirmation_state='orphaned', indexed_at=unixepoch() WHERE chain_id=? AND contract_address=? AND CAST(block_number AS INTEGER)>=?`).run(chainId, address(contractAddress), fromBlock)
}

export function refreshCircleConfirmationState(database: Database, chainId: number, finalizedBlock: string): void {
  database.prepare(`UPDATE circle_indexed_events SET confirmation_state='finalized', indexed_at=unixepoch() WHERE chain_id=? AND CAST(block_number AS INTEGER)<=? AND confirmation_state='pending'`).run(chainId, finalizedBlock)
}

export function reconcileCircleReorg(database: Database, chainId: number, contractAddress: string, divergenceBlock: string, rewindTo: string): void {
  const transaction = database.transaction(() => {
    markCircleEventsOrphaned(database, chainId, contractAddress, divergenceBlock)
    database.prepare(`UPDATE circle_index_sources SET next_block=?, status='partial', error='reorganization detected', last_block_hash=NULL, updated_at=unixepoch() WHERE chain_id=? AND source_address=?`).run(rewindTo, chainId, address(contractAddress))
  })
  transaction()
}

export function readCircleEvents(database: Database, query: CircleEventQuery): CircleIndexedEvent[] {
  const clauses = ['chain_id = ?', 'vault_address = ?', "confirmation_state <> 'orphaned'"]
  const params: (string | number)[] = [query.chainId, address(query.vaultAddress)]
  if (query.eventName) { clauses.push('event_name = ?'); params.push(query.eventName) }
  if (query.cursorBlock) {
    if (query.cursorLogIndex == null) { clauses.push('CAST(block_number AS INTEGER) < CAST(? AS INTEGER)'); params.push(query.cursorBlock) }
    else { clauses.push('(CAST(block_number AS INTEGER) < CAST(? AS INTEGER) OR (CAST(block_number AS INTEGER) = CAST(? AS INTEGER) AND log_index < ?))'); params.push(query.cursorBlock, query.cursorBlock, query.cursorLogIndex) }
  }
  const limit = Math.min(100, Math.max(1, query.limit ?? 50))
  const rows = database.prepare<Record<string, unknown>, (string | number)[]>(`SELECT * FROM circle_indexed_events WHERE ${clauses.join(' AND ')} ORDER BY CAST(block_number AS INTEGER) DESC, log_index DESC LIMIT ?`).all(...params, limit)
  return rows.map(row => ({ chainId: Number(row.chain_id), contractAddress: String(row.contract_address), vaultAddress: row.vault_address == null ? undefined : String(row.vault_address), sourceKind: String(row.source_kind) as CircleSourceKind, eventName: String(row.event_name), eventTopic: String(row.event_topic), blockNumber: String(row.block_number), blockHash: String(row.block_hash), blockTimestamp: row.block_timestamp == null ? undefined : Number(row.block_timestamp), transactionHash: String(row.tx_hash), logIndex: Number(row.log_index), argsJson: String(row.args_json), confirmationState: String(row.confirmation_state) as CircleConfirmationState }))
}

export function readCircleEventBlockHashes(database: Database, chainId: number, contractAddress: string, fromBlock: string, toBlock: string): Array<{ blockNumber: string; blockHash: string }> {
  return database.prepare<{ block_number: string; block_hash: string }, [number, string, string, string]>(`SELECT block_number, block_hash FROM circle_indexed_events WHERE chain_id=? AND contract_address=? AND CAST(block_number AS INTEGER)>=? AND CAST(block_number AS INTEGER)<=? GROUP BY block_number, block_hash`).all(chainId, address(contractAddress), fromBlock, toBlock).map(row => ({ blockNumber: row.block_number, blockHash: row.block_hash }))
}

export function saveCircleCheckpoint(database: Database, row: CircleIndexSourceRow): void {
  database.prepare(`INSERT INTO circle_index_sources (chain_id,source_address,source_kind,start_block,next_block,head_block,finalized_block,confirmation_depth,status,error,last_block_hash,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(chain_id,source_address,source_kind) DO UPDATE SET start_block=excluded.start_block,next_block=excluded.next_block,head_block=excluded.head_block,finalized_block=excluded.finalized_block,confirmation_depth=excluded.confirmation_depth,status=excluded.status,error=excluded.error,last_block_hash=excluded.last_block_hash,updated_at=unixepoch()`)
    .run(row.chainId, address(row.sourceAddress), row.sourceKind, row.startBlock, row.nextBlock, row.headBlock, row.finalizedBlock, row.confirmationDepth, row.status, row.error, row.lastBlockHash)
}

export function readCircleSources(database: Database, chainId?: number): CircleIndexSourceRow[] {
  const rows = chainId == null ? database.prepare<Record<string, unknown>, []>('SELECT * FROM circle_index_sources ORDER BY chain_id, source_kind, source_address').all() : database.prepare<Record<string, unknown>, [number]>('SELECT * FROM circle_index_sources WHERE chain_id = ? ORDER BY source_kind, source_address').all(chainId)
  return rows.map(row => ({ chainId: Number(row.chain_id), sourceAddress: String(row.source_address), sourceKind: String(row.source_kind) as CircleSourceKind, startBlock: String(row.start_block), nextBlock: String(row.next_block), headBlock: String(row.head_block), finalizedBlock: String(row.finalized_block), confirmationDepth: Number(row.confirmation_depth), status: String(row.status) as CircleIndexStatus, error: row.error == null ? null : String(row.error), lastBlockHash: row.last_block_hash == null ? null : String(row.last_block_hash), updatedAt: row.updated_at == null ? undefined : Number(row.updated_at) }))
}
