# Circles Phase 2C.1 Read-Only Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only Isusu workspace to the existing Circle detail page that explains round progress, collective payout proposals, quorum state, recovery boundaries, and refunds without inventing unavailable financial data or enabling writes.

**Architecture:** Reuse the frozen Circle ABIs for direct vault/policy reads and the existing verified onchain Activity API for event-derived proposal/refund context. Keep all financial interpretation in pure bigint-safe projection helpers, then render the projections as focused panels inside the existing Schedule and Signatures tabs.

**Tech Stack:** React 18, TypeScript, wagmi/viem, Bun test runner, existing Vestros DesignSystem primitives.

**Spec:** Phase 2C requirements in the active user request; frozen interfaces in `contracts/ICircleVault.sol`, `contracts/ICircleApprovalPolicy.sol`, and `docs/circles-phase1.7-audit-package.md`.

## Global Constraints

- Do not modify frozen Circle Solidity, deployment scripts, or contract ABIs.
- Keep `VITE_CIRCLES_FINANCIAL=false` and `CIRCLES_FINANCIAL_ENABLED=false` fail-closed.
- Do not add wallet writes, contribution buttons, payout execution, approvals, refunds, or recovery transactions.
- Use direct onchain reads for round, policy, proposal, and refund state when available.
- Label indexed activity as verified onchain and distinguish unavailable/partial backend data.
- Never infer member enumeration, signer identity, frequency, or historical transactions that the frozen contracts do not expose.
- Keep all amount arithmetic in `bigint`; percentages may use bounded integer basis points only.

## Review Focus

- Underfunded versus fully funded recovery boundaries must use the contract's strict `>` deadline semantics and fixed 72-hour grace period; test equality boundaries.
- Missing or stale Activity API data must leave direct onchain snapshots usable and visibly label the missing context.
- Proposal approval counts must prefer the direct policy `approvalCount` read and never treat indexed approvals as authoritative.
- Refund totals must come from the vault round/aggregate reads; event records may explain history but must not create balances.
- Unknown ABI enum/status values must render as unknown rather than being mapped to a guessed state.

### Task 1: Bigint-safe Phase 2C.1 projections

**Files:**
- Create: `src/circles/circlePhase2C1.ts`
- Create: `src/circles/circlePhase2C1.test.ts`

**Interfaces:**
- Consumes: `CircleActivityRecord`, normalized vault `Round`, normalized vault `PayoutProposal`, policy proposal status, threshold, signer count, and recovery grace period.
- Produces: `projectCirclePhase2C1(input)`, `normalizeCircleRound(value, roundId)`, and `normalizeCirclePayoutProposal(value)`.

- [ ] **Step 1: Write failing tests** for contribution progress, recipient projection, strict recovery countdown boundaries, proposal lifecycle/approval evidence, refund totals, unknown statuses, and missing activity.
- [ ] **Step 2: Run the focused test and confirm it fails before implementation.**
- [ ] **Step 3: Implement bigint-safe normalizers and the pure projection model.** Use basis points for progress, expose explicit `unknown`/`unavailable` states, and parse event arguments only as explanatory context.
- [ ] **Step 4: Run `bun test src/circles/circlePhase2C1.test.ts` and confirm all projection tests pass.**

### Task 2: Direct Circle detail reads

**Files:**
- Modify: `src/circles/pages/CircleDetailPage.tsx`

**Interfaces:**
- Consumes: frozen `CIRCLE_VAULT_ABI` and `CIRCLE_POLICY_ABI`.
- Produces: normalized current-round, recovery, policy, and aggregate snapshots for the Phase 2C.1 panels.

- [ ] **Step 1: Add read-only reads** for `round(currentRoundId)`, `RECOVERY_GRACE_PERIOD`, `recoveryEpoch`, `totalDeposited`, `totalPaid`, `totalRefunded`, `signerCount`, `signerSetVersion`, and `signerSetHash`.
- [ ] **Step 2: Normalize the ABI tuple outputs through the pure helpers.** Do not assume member or signer enumeration exists.
- [ ] **Step 3: Run TypeScript and the existing Circle frontend tests.**

### Task 3: Isusu, signatures, and recovery panels

**Files:**
- Create: `src/circles/components/CirclePhase2C1Panels.tsx`
- Modify: `src/circles/pages/CircleDetailPage.tsx`
- Modify: `src/circles/circleActivity.ts` only if a shared display type is required.

**Interfaces:**
- Consumes: normalized snapshots from Task 2, the existing onchain Activity API, and `projectCirclePhase2C1`.
- Produces: read-only Schedule, Signatures, and Recovery sections inside the existing Circle detail workspace.

- [ ] **Step 1: Add a read-only Activity fetch** with explicit unavailable/stale/error states; no backend availability must not hide direct reads.
- [ ] **Step 2: Add direct proposal reads** only when a verified `PayoutProposed` event provides a proposal ID; use vault `proposal`, policy `approvalCount`, and policy `payoutProposalStatus`.
- [ ] **Step 3: Render current recipient, contribution progress, round/deadline state, approval threshold/progress, proposal expiry/status, recovery countdown, and claimed/unclaimed refund totals using existing DesignSystem primitives.**
- [ ] **Step 4: Keep missing frequency/member enumeration/signature identity explicitly labeled as unavailable rather than fabricating a five-member schedule.**
- [ ] **Step 5: Run frontend tests, TypeScript, targeted lint, and production build.**

### Task 4: Browser and release verification

**Files:**
- Create or modify: focused browser QA notes only if browser automation is available.

- [ ] **Step 1: Exercise Circle detail Schedule, Signatures, Activity, mobile layout, wallet switching, backend unavailable, stale indexer, and invalid-address states in a real browser session when available.**
- [ ] **Step 2: Run backend, frontend, Foundry, Anvil E2E, TypeScript, lint, build, and `git diff --check`.**
- [ ] **Step 3: Confirm no contract/deployment files changed and financial flags remain disabled.**

## Recommended implementation order

Task 1 → Task 2 → Task 3 → Task 4. Each task remains independently readable and testable; no integration branch or audit-only branch operation is required for this slice.
