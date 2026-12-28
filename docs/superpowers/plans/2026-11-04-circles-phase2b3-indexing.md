# Vestros Circles Phase 2B.3 Indexing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an independently checkpointed, reorg-aware, read-only Circle event indexer and source-labeled activity timeline without changing the existing Vesting indexer or enabling financial operations.

**Architecture:** Reuse the existing Vesting indexer's operational conventions—viem RPC clients, bounded log reads, retries, overlap scans, and Bun lifecycle—but keep Circle storage, decoding, provenance, checkpoint status, and APIs in dedicated modules. Circle events are accepted only from configured Arc factories and verified vault/policy relationships; private offchain activity is joined only after server-side authorization.

**Tech Stack:** Bun, TypeScript, SQLite (`bun:sqlite`), viem, React, wagmi, existing Vestros auth/API, compiled Foundry JSON ABIs, Node test runner.

**Spec:** `docs/superpowers/specs/2026-11-04-circles-phase2b3-indexing-design.md`

## Global Constraints

- Preserve existing Vesting tables, API responses, worker behavior, and application routes.
- Index only the exact 25 events in the compiled Circle Factory, Vault, and ApprovalPolicy ABIs.
- Partition every source, checkpoint, event identity, and query by chain ID.
- Trust only server-configured factories and directly verified vault/policy relationships.
- `VITE_CIRCLES_FINANCIAL=false` and `CIRCLES_FINANCIAL_ENABLED=false` remain enforced.
- Do not modify Circle Solidity contracts, deploy, broadcast, merge, commit, or push.
- Offchain acceptance is never represented as onchain membership or financial settlement.

## Review Focus

- Malicious RPC responses or unexpected emitting addresses must be rejected by chain/provenance validation (Tasks 1–3).
- Duplicate logs and replayed batches must update one event identity rather than create duplicates (Tasks 1–2).
- Checkpoints must not advance when event persistence fails or when a batch is not finalized (Tasks 2–3).
- Reorgs must remove/reconcile orphaned records and rewind the correct chain/source only (Task 3).
- Private mixed activity must not be exposed by a public onchain query or a forged wallet parameter (Task 4).

---

### Task 1: Shared indexing utilities and Circle schema

**Files:**
- Create: `server/circleIndexStorage.ts`
- Create: `server/circleIndexerUtils.ts`
- Create: `server/circleIndexStorage.test.ts`
- Create: `server/circleIndexerUtils.test.ts`
- Modify: `server/db.ts` to add additive migration v10
- Modify: `.env.example` with Circle indexer configuration

**Interfaces:**
- Produces `CircleIndexSourceRow`, `CircleVerifiedVaultRow`, `CircleIndexedEvent`, `CircleSyncStatus`, `ensureCircleIndexSchema()`, transactional event/checkpoint helpers, canonical event identity, and chain/provenance validation helpers for later tasks.

- [ ] **Step 1: Write failing schema and utility tests** for v10 table creation, chain-partitioned primary keys, event identity, bigint-safe argument serialization, valid/invalid Arc chain configuration, confirmation-head calculation, and bounded range calculation.
- [ ] **Step 2: Run focused tests and verify the new interfaces fail as expected.**
- [ ] **Step 3: Implement the additive migration and utilities** without altering migrations v1–v9 or Vesting tables. Store event args as canonical JSON with decimal strings for bigint values; never store secrets or keys.
- [ ] **Step 4: Run focused schema and utility tests.** Expected: PASS, including fresh and migrated SQLite databases.
- [ ] **Step 5: Run the existing database migration and Vesting storage tests.** Expected: no regression.

### Task 2: ABI event inventory, decoding, provenance, and worker fixtures

**Files:**
- Create: `server/circleIndexer.ts`
- Create: `server/circleIndexer.test.ts`
- Create: `server/circleEventDecoder.ts`
- Create: `server/circleEventDecoder.test.ts`
- Modify: `server/index.ts` to schedule Circle indexing independently
- Modify: `.env.example` for per-chain factories/start blocks/confirmation depth/poll interval

**Interfaces:**
- Consumes Task 1 storage/utilities and existing Vesting RPC/retry conventions.
- Produces `decodeCircleLog(log)`, `verifyCircleVaultProvenance(client, source)`, `runCircleIndexerOnce(options)`, and a worker result/status type.

- [ ] **Step 1: Add decoder tests using the compiled ABI artifacts** for all 25 event names, indexed and non-indexed arguments, classification (registration, lifecycle, governance, approval, contribution, payout, recovery, refund-related), and unknown-topic rejection.
- [ ] **Step 2: Add provenance tests** for wrong chain, unconfigured factory, non-factory `CircleCreated`, vault with mismatched factory, policy mismatch, wrong USDC, and valid test fixtures.
- [ ] **Step 3: Run decoder/provenance tests to confirm they fail before implementation.**
- [ ] **Step 4: Implement exact ABI-based decoding** using the artifact ABIs and explicit event metadata. Do not add synthetic event definitions. Reject logs from untrusted emitting addresses before decoding into trusted records.
- [ ] **Step 5: Implement the Circle worker** with independent source resolution, viem client creation, chain-id verification, bounded scans, retry behavior, configurable confirmation depth, and factory-to-vault discovery. A Circle error returns a Circle status/error and does not throw through the Vesting worker loop.
- [ ] **Step 6: Add lifecycle tests** for missing config, no invented source, wrong-chain RPC, retryable RPC errors, bounded block ranges, and independent worker failure.
- [ ] **Step 7: Run focused decoder/worker tests.** Expected: PASS.

### Task 3: Atomic checkpoints, restart recovery, and reorg reconciliation

**Files:**
- Modify: `server/circleIndexStorage.ts`
- Modify: `server/circleIndexer.ts`
- Create: `server/circleIndexerRecovery.test.ts`

**Interfaces:**
- Consumes the Task 2 worker and Task 1 transactional storage helpers.
- Produces atomic batch ingestion, checkpoint read/write, confirmation-state refresh, and reorg reconciliation behavior used by APIs.

- [ ] **Step 1: Write failing tests** for duplicate log ingestion, interrupted batch rollback, checkpoint not advancing after persistence failure, restart from saved checkpoint, overlap block-hash mismatch, orphan removal, rescan from divergence, and separate chain/source recovery.
- [ ] **Step 2: Run recovery tests and verify failure.**
- [ ] **Step 3: Implement one SQLite transaction around event upsert, orphan reconciliation, verified-vault updates, and checkpoint advancement.** Use primary key `(chain_id, contract_address, tx_hash, log_index)` and preserve block hash/timestamp.
- [ ] **Step 4: Implement overlap reconciliation** that finds the earliest divergent stored block, removes or marks later events orphaned, rewinds only the affected source, and rescans through the finalized head. Keep pending records explicit and never report them as finalized.
- [ ] **Step 5: Add RPC retry/range tests** for transient errors, oversized ranges, interrupted runs, and re-entry after failure.
- [ ] **Step 6: Run all Circle worker/storage/recovery tests plus existing Vesting indexer tests.** Expected: PASS.

### Task 4: Read-only APIs and unified authorized activity model

**Files:**
- Create: `server/circleActivity.ts`
- Create: `server/routes/circleActivity.ts`
- Create: `server/circleActivity.test.ts`
- Create: `server/routes/circleActivity.test.ts`
- Modify: `server/index.ts` to dispatch the routes

**Interfaces:**
- Consumes Circle indexed events/status and existing `circleInvitationStorage`/draft authorization plus V2 bearer auth.
- Produces typed handlers for `GET /api/circles/:vault/onchain-events`, `GET /api/circles/:vault/sync`, and `GET /api/circles/:vault/activity`.

- [ ] **Step 1: Write failing API tests** for public verified onchain reads, authenticated mixed activity, unauthorized private activity, cursor/limit validation, event-type filters, chain isolation, stale/error status, and offchain source labeling.
- [ ] **Step 2: Run focused API tests and verify failure.**
- [ ] **Step 3: Implement strict route parsing** with bounded cursor pagination, chain validation, normalized vault addresses, explicit source filters, structured errors, and rate limiting consistent with existing routes.
- [ ] **Step 4: Implement authorization** so mixed activity requires a verified session and server-derived relationship to the draft/invitation/member records; never trust a submitted wallet address. Public onchain records must not join private offchain rows.
- [ ] **Step 5: Implement chronological merge** with stable source-specific IDs, block/log ordering for onchain records, timestamps for offchain records, confirmation state, sync metadata, and human-readable summaries. Do not infer unsupported financial state.
- [ ] **Step 6: Run API/activity tests and existing auth/invitation/GrantHub tests.** Expected: PASS.

### Task 5: Circle Activity frontend and integration regression tests

**Files:**
- Create: `src/circles/circleActivity.ts`
- Create: `src/circles/circleActivity.test.ts`
- Create or modify: `src/circles/components/CircleActivityTimeline.tsx`
- Modify: `src/circles/pages/CircleDetailPage.tsx`
- Modify: `src/circles/circleApi.ts` and types as needed
- Modify: relevant Circle route/preservation tests

**Interfaces:**
- Consumes typed read-only APIs from Task 4 and existing Circle detail reads/auth state.
- Produces source-labeled Activity tab with filters, cursor pagination, sync/stale/error states, and verified explorer links only.

- [ ] **Step 1: Write failing frontend tests** for mixed chronology, source labels, all loading/empty/error/stale states, event filters, pagination, pending versus finalized badges, and preservation of invitation/auth route behavior.
- [ ] **Step 2: Run focused frontend tests and verify failure.**
- [ ] **Step 3: Implement typed Circle activity API methods** with explicit backend-unavailable handling; never treat SPA HTML fallback as a successful JSON response.
- [ ] **Step 4: Implement the Activity timeline** using existing Vestros design primitives, with no fabricated balances or transactions and clear offchain/onchain copy.
- [ ] **Step 5: Integrate sync status and refresh behavior** into the Circle detail Activity tab without changing the existing read-only financial views.
- [ ] **Step 6: Run focused frontend tests, TypeScript, targeted lint, and production build.** Expected: PASS; existing non-blocking build warnings may remain documented.

### Task 6: End-to-end verification and browser QA

**Files:**
- Create or modify: local fixture/test helpers only as required by prior tasks
- No Solidity contract files

- [ ] **Step 1: Run all Circle backend tests, existing server tests, database migration tests, frontend Circle tests, and route-preservation tests.**
- [ ] **Step 2: Run `npm.cmd run typecheck`, targeted oxlint without `--fix`, and `npm.cmd run build`.** Record exact results and distinguish pre-existing broad server type-aware lint findings from new failures.
- [ ] **Step 3: If the approved browser environment is available, exercise the Circle detail Activity tab and invitation/auth regression journey; otherwise report browser QA as not performed, not passed.**
- [ ] **Step 4: Run `git diff --check` and inspect `git status --short` to confirm only intended docs/backend/frontend files changed and no contracts/deployments were touched.**

## Verification commands

```powershell
node --experimental-strip-types --test server/circleIndexerUtils.test.ts server/circleIndexStorage.test.ts server/circleEventDecoder.test.ts server/circleIndexer.test.ts server/circleIndexerRecovery.test.ts server/circleActivity.test.ts server/routes/circleActivity.test.ts
bun test server/db-migration.test.ts
npm.cmd run test:server
node --experimental-strip-types --test src/circles/*.test.ts
npm.cmd run typecheck
npm.cmd exec -- oxlint --type-aware src/circles server/circleIndexer.ts server/circleEventDecoder.ts server/circleIndexStorage.ts server/circleActivity.ts server/routes/circleActivity.ts
npm.cmd run build
git diff --check
```

## Self-review

- Spec coverage: event inventory, storage, provenance, checkpointing, reorg recovery, APIs, activity merge, frontend states, security, financial restrictions, and verification are covered by Tasks 1–6.
- Type consistency: decoder output feeds storage, storage feeds activity queries, and activity API output feeds the frontend timeline.
- No task changes frozen contracts or existing Vesting schemas.
- The five review-focus failure modes each have explicit tests in Tasks 1–4.
- Public onchain and private mixed activity are deliberately separate API paths to avoid accidental disclosure.
