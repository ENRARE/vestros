# Vestros Circles Phase 2B.3 Indexing Design

## Intent

Add a dedicated, read-only Circle blockchain indexer and unified activity API without changing the existing Vesting indexer, Circle Solidity contracts, or any financial write path. The indexer will reconstruct only events emitted by trusted Circle deployments and will combine those verified onchain records with authorized offchain draft and invitation activity.

## Goals

- Persist Circle event records, verified vault registrations, and independent per-chain synchronization checkpoints.
- Reuse the existing Vesting indexer's RPC client conventions, retry behavior, bounded log scans, overlap handling, and worker lifecycle without sharing Vesting tables or response contracts.
- Verify configured Arc chain identity, factory provenance, vault provenance, and Circle contract relationships before indexing a vault.
- Make event ingestion idempotent, transactional, restartable, and reorganization-aware.
- Expose typed, read-only Circle activity and synchronization status endpoints.
- Integrate a source-labeled Activity timeline into the existing Circle workspace.
- Keep offchain private activity authorization separate from public onchain activity.

## Non-goals and anti-goals

- No Circle contract changes, deployments, transactions, USDC transfers, or financial activation.
- No fabricated members, balances, deposits, payouts, refunds, or unsupported event types.
- No replacement or migration of the existing Vesting indexer tables, API, or behavior.
- No assumption that an emitted event proves finality; records remain pending until the configured confirmation depth is reached.
- No public exposure of private draft or invitation data without existing wallet authentication and participant authorization.

## Constraints

- Use the compiled artifacts under `contracts/out/CircleFactory.sol/CircleFactory.json`, `contracts/out/CircleVault.sol/CircleVault.json`, and `contracts/out/CircleApprovalPolicy.sol/CircleApprovalPolicy.json` as the event source of truth.
- Supported chain configuration is independently partitioned for Arc Testnet (`5042002`) and Arc Mainnet (`5042`). Missing factory or start-block configuration must produce an unavailable/partial status rather than an invented source.
- `VITE_CIRCLES_FINANCIAL=false` and `CIRCLES_FINANCIAL_ENABLED=false` remain enforced.
- Existing Phase 2B.1/2B.2 uncommitted work must be preserved.

## Exact event inventory

### CircleFactory

- `CircleCreated(uint256 indexed circleId, address indexed creator, address indexed circle)` — trusted registration discovery.

### CircleVault

- `CircleActivated(uint256 indexed circleId, bytes32 indexed termsHash)` — lifecycle/terms activation.
- `CircleCancelled(bytes32 indexed reasonHash)` — lifecycle cancellation.
- `CircleTerminated(uint256 indexed circleId, uint256 indexed roundId, uint64 indexed recoveryEpoch)` — lifecycle termination.
- `ContributionReceived(uint256 indexed roundId, address indexed member, uint128 amount)` — contribution accounting event; not independently treated as a transfer receipt.
- `ContributionRefunded(uint256 indexed roundId, address indexed member, uint128 amount, uint128 remainingRoundEscrowed, uint256 totalRefunded)` — refund accounting event.
- `MemberInvited(address indexed member)` — onchain invitation signal, not membership confirmation.
- `MetadataHashUpdated(bytes32 indexed previousHash, bytes32 indexed newHash)` — metadata commitment update.
- `PayoutExecuted(bytes32 indexed proposalId, uint256 indexed roundId, address indexed recipient, uint128 amount)` — payout execution event.
- `PayoutExpired(bytes32 indexed proposalId)` — proposal lifecycle event.
- `PayoutProposalInvalidated(bytes32 indexed proposalId, uint256 indexed roundId, uint64 indexed recoveryEpoch)` — proposal lifecycle event.
- `PayoutProposed(bytes32 indexed proposalId, uint256 indexed roundId, address indexed recipient, uint128 amount)` — proposal lifecycle event, not a transfer.
- `RoundRecoveryActivated(uint256 indexed roundId, uint64 indexed recoveryEpoch, uint128 roundEscrowed, uint128 refundableAmount)` — recovery lifecycle event.
- `RoundRecoveryEligible(uint256 indexed roundId, uint48 eligibleAt, uint128 roundEscrowed, uint128 requiredFunding, bool fullyFunded)` — recovery eligibility event, not a refund.
- `RoundTerminated(uint256 indexed roundId, uint128 remainingEscrowed, uint64 recoveryEpoch)` — round lifecycle event.
- `TermsAccepted(address indexed member, bytes32 indexed termsHash)` — onchain terms acceptance, not offchain invitation acceptance.

### CircleApprovalPolicy

- `GovernanceProposalApproved(bytes32 indexed proposalId, address indexed signer, uint64 signerSetVersion)`
- `GovernanceProposalExecuted(bytes32 indexed proposalId, bool indexed pause, uint64 signerSetVersion)`
- `GovernanceProposalInvalidated(bytes32 indexed proposalId, uint64 indexed recoveryEpoch)`
- `GovernanceProposalProposed(bytes32 indexed proposalId, bool indexed pause, uint256 indexed governanceNonce, uint48 expiresAt, uint64 signerSetVersion, uint64 recoveryEpoch)`
- `PayoutApproved(bytes32 indexed proposalId, address indexed signer, uint64 signerSetVersion)`
- `PayoutProposalInvalidated(bytes32 indexed proposalId, uint256 indexed roundId, uint64 indexed recoveryEpoch)`
- `SignerSetApproved(bytes32 indexed changeId, address indexed signer)`
- `SignerSetExecuted(bytes32 indexed changeId, bytes32 previousHash, bytes32 nextHash, uint16 threshold, uint64 version)`
- `SignerSetProposed(bytes32 indexed changeId, uint64 indexed signerSetVersion, uint48 executeAfter)`

There is no standalone refund-claim event in the compiled ABI; refund coverage is limited to `ContributionRefunded`. There is no generic round-activation event; round activity is represented by the available recovery, contribution, payout, and lifecycle events. No event is inferred from a read-only method or from an offchain record.

## Architecture

The existing `server/vestingIndexer.ts` remains the operational reference and keeps its current storage/API contract. New shared helpers will be extracted only where their behavior is generic and tests preserve existing Vesting behavior: bounded log range calculation, retry classification, chain-id verification, confirmation-head calculation, and checkpoint/reorg primitives. Circle-specific code will live in new `server/circleIndexer.ts` and `server/circleIndexStorage.ts` modules.

The Circle worker will:

1. Resolve explicitly configured Arc chain sources.
2. Verify the RPC chain ID equals the configured chain ID.
3. Scan only the configured Circle factory and discovered vault/policy addresses.
4. Decode logs using the compiled Circle ABIs and reject unknown topics.
5. Verify each `CircleCreated` vault using factory registration and direct vault `factory()`/`policy()`/`usdc()` reads where available.
6. Scan only blocks through `head - confirmationDepth` and retain an overlap window.
7. Insert events and advance the source checkpoint in one SQLite transaction.
8. Compare stored block hashes during overlap scans, remove orphaned rows, and rescan from the earliest divergent block.

The worker is scheduled by the existing Bun server lifecycle but has its own enable flag, poll interval, source configuration, status rows, and error reporting. A failed Circle run must not stop or alter the Vesting worker.

## Storage model

Add an additive migration after v9 with tables equivalent to:

- `circle_index_sources`: `(chain_id, source_address, source_kind, start_block, next_block, head_block, finalized_block, confirmation_depth, status, error, updated_at, last_block_hash)`.
- `circle_verified_vaults`: `(chain_id, vault_address, factory_address, policy_address, creator_address, circle_id, created_block, created_tx_hash, status, updated_at)`.
- `circle_indexed_events`: `(chain_id, contract_address, vault_address, source_kind, event_name, event_topic, block_number, block_hash, block_timestamp, tx_hash, log_index, args_json, confirmation_state, orphaned, indexed_at, PRIMARY KEY(chain_id, contract_address, tx_hash, log_index))`.

Indexes partition by chain/vault, block chronology, event name, and confirmation/orphan state. Event arguments are canonical JSON produced from decoded ABI values (bigints serialized as decimal strings). SQLite transactions cover event inserts, orphan removals, and checkpoint advancement together.

## Provenance and trust

The indexer trusts only factory addresses supplied by server configuration for the matching chain. A `CircleCreated` event is eligible for registration only when the log came from the configured factory, the RPC chain ID matches, and direct contract reads confirm the vault's factory, canonical USDC, and policy relationship. A user-supplied vault in an API query can filter records but cannot create or authorize an indexed source.

## APIs

The read-only Circle API family will add typed endpoints following existing route conventions:

- `GET /api/circles/:vault/activity` — authorized mixed activity for the connected creator/member/invitation participant, with `source=offchain|onchain`, event filtering, cursor pagination, and sync metadata.
- `GET /api/circles/:vault/sync` — verified synchronization status, last indexed/finalized block, lag, errors, and stale flag.
- `GET /api/circles/:vault/onchain-events` — verified onchain events only, with chain and event-type filters and cursor pagination.

Public onchain records may be returned without authentication only when the vault is verified and no private offchain activity is joined. Mixed activity requires an authenticated session and server-side authorization through the existing draft/invitation/member records or verified onchain relationship where supported.

## Unified activity model

Each activity record has `source: 'offchain' | 'onchain'`, a stable event type, human-readable summary, timestamp/block ordering metadata, and a source-specific reference. Offchain entries originate only from existing Circle draft/invitation activity records. Onchain entries originate only from committed, non-orphaned decoded logs. Pending and finalized confirmation states remain explicit. The UI will display source labels, synchronization lag, stale/error warnings, and explorer links only for verified chain configuration.

## Reorganization behavior

Each source scans an overlap window. Stored block hashes are checked before trusting rows in the overlap. On divergence, events at and after the earliest divergent block are marked orphaned or removed transactionally, the checkpoint is rewound, and the range is rescanned. Events are uniquely identified by chain, emitting contract, transaction hash, and log index; duplicate delivery is an update, not a second activity item. Unfinalized rows are never presented as finalized.

## Security and financial boundary

No private key is required by the indexer. RPC URLs remain server-side. API inputs are validated for address, chain, event filter, cursor, and limit. Private offchain activity uses existing bearer-session authentication and server-side authorization; the frontend cannot elevate access by submitting a wallet address. All financial server routes remain fail-closed under `CIRCLES_FINANCIAL_ENABLED=false`, and this phase adds no financial route.

## Testing and acceptance criteria

- Unit tests decode every supported ABI event and reject unknown topics.
- Storage tests prove duplicate-log idempotency, chain partitioning, transactional checkpointing, restart recovery, and orphan removal.
- Worker tests cover wrong chain, missing factory configuration, bounded ranges, retryable RPC failures, confirmation depth, provenance failures, and reorg rewind.
- API tests cover authorization, cursor pagination, filters, stale/sync status, and separation of public onchain from private mixed activity.
- Frontend tests cover source labels, empty/loading/error/stale states, pagination, and preservation of invitation/auth routes.
- Run targeted backend/frontend tests, TypeScript, targeted lint, and production build. Browser QA is reported only if an actual browser session is available and exercised.

## Limitations

The current frozen contracts do not expose member enumeration, signer enumeration, a generic refund-claim event, or complete historical metadata in events. The indexer cannot reconstruct facts that are not emitted or readable. Contribution and payout events are recorded as protocol accounting/lifecycle events; actual token transfer settlement is not independently asserted by the event indexer. Offchain acceptance remains an intention and never becomes onchain membership merely by appearing in the activity timeline.
