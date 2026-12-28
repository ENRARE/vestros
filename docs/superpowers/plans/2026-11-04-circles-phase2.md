# Vestros Circles Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete, premium Vestros Circles product experience around the frozen Phase 1 contracts while keeping production financial writes disabled until final audit and activation approval.

**Architecture:** Add a `src/circles/` feature boundary for Circle types, ABI/configuration, read/write hooks, pure UI models, and pages. Integrate it through the existing `App.tsx` route table and `navConfig`, reusing the Vestros design system and wagmi/viem query patterns. Add additive server tables/routes for indexed Circle events, activity, notifications, and reporting; no Circle Solidity source changes are part of Phase 2.

**Tech Stack:** React 18, TypeScript, React Router, Tailwind/CSS variables, wagmi v2, viem v2, TanStack Query, Bun/SQLite, Foundry/Anvil, mock ERC-20 USDC.

**Spec:** User request: “VESTROS — PROCEED WITH PHASE 2 PRODUCT DEVELOPMENT” (2026-11-04)

## Global Constraints

- Preserve the frozen Phase 1 Circle source and audit snapshot commit `67a11648b7441763292e4533873b2c863d1b6d4f`.
- Do not deploy contracts, broadcast transactions, merge audit PRs, or enable real-money financial operations.
- Circle financial semantics remain defined by `docs/circles-phase1.7-audit-package.md` and the frozen Circle ABI/source.
- Production Circle write paths must remain disabled behind an explicit feature flag and safe environment checks.
- Use canonical Arc USDC and 6-decimal formatting wherever Circle amounts are displayed.
- Existing Vesting, Treasury, Analytics, GrantHub, and account routes must remain functional.
- All new production behavior must have a focused test before implementation and a full relevant suite run before handoff.

## Review Focus

- Missing or unset Circle factory configuration must produce a clear read-only/ not-configured state, never a write attempt. Test in `circleConfig.test.ts` and the workspace page.
- Invalid or non-Arc vault addresses must not trigger unsafe reads or be presented as official Circles. Test address/config guards and detail-page gating.
- BigInt USDC values must not pass through JavaScript `Number` for accounting or percentages. Test formatters and derived metrics with values above `Number.MAX_SAFE_INTEGER`.
- Historical/indexer gaps must be visible as partial coverage rather than silently presented as complete activity. Test server coverage and UI banners.
- Wallet, chain, and transaction state must remain explicit and recoverable on rejected, pending, reverted, or stale transactions. Test pure transaction-state reducers before write UI work.

## File Map

- `src/circles/` — Circle feature boundary: ABI exports, config, types, pure models, hooks, pages, components, and tests.
- `src/appRoutes.ts`, `src/App.tsx`, `src/components/layout/navConfig.ts`, `src/components/layout/Sidebar.tsx` — route and navigation integration only.
- `server/circlesIndexer.ts`, `server/circlesStorage.ts`, `server/routes/circles.ts`, `server/routes/notifications.ts`, `server/db.ts` — additive indexing/activity/reporting support.
- `contracts/test/` and `scripts/` — local Anvil/mock-USDC verification harness only; frozen financial source remains unchanged.
- `docs/superpowers/plans/2026-11-04-circles-phase2.md` — this execution record.

## Milestones

### Task 1: Read-only product foundation

**Files:** Create `src/circles/circleConfig.ts`, `src/circles/abis.ts`, `src/circles/types.ts`, `src/circles/circleRoutes.ts`, `src/circles/pages/CirclesHomePage.tsx`, `src/circles/pages/CircleDetailPage.tsx`, `src/circles/components/CircleStatusBadge.tsx`; modify `src/appRoutes.ts`, `src/App.tsx`, `src/components/layout/navConfig.ts`, `src/components/layout/Sidebar.tsx`; test config and route utilities.

**Deliverable:** `/circles` and `/circles/:vault` exist in the existing workspace shell, use the real Circle artifacts for read-only reads when an optional factory/vault is configured, and show an explicit disabled/not-configured state otherwise.

### Task 2: Circle discovery and contract read hooks

**Files:** Create `src/circles/hooks/useCircleFactory.ts`, `src/circles/hooks/useCircleVault.ts`, `src/circles/circleReadModels.ts` and tests.

**Deliverable:** Safe batched reads for factory metadata, vault provenance, policy configuration, round summaries, and totals; all derived amounts remain bigint-safe and chain-gated.

### Task 3: Creation and membership journey

**Files:** Create form schemas, address/member editors, invitation/member components, and transaction-state utilities/tests.

**Deliverable:** Premium creation, invitation, exact-term acceptance, and member-management flows rendered end-to-end with disabled production writes; Anvil-only enablement is isolated from production config.

### Task 4: Contribution schedule and rotating payout visualization

**Files:** Create schedule timeline, Isusu rotation table, round cards, deadline/recovery eligibility models, and tests.

**Deliverable:** Users can understand round order, recipient, contribution requirement, funding progress, payout deadline, recovery boundary, and their own status without ambiguous financial language.

### Task 5: Multisig approval workspace

**Files:** Create policy read hooks, proposal/approval components, signer-set views, pending approval state model, and tests.

**Deliverable:** 2-of-3 and 3-of-5 approval interfaces show signer identity, threshold progress, proposal freshness, expiry, epochs, and transaction states. Writes remain disabled outside the local harness.

### Task 6: Recovery and refund experiences

**Files:** Create recovery eligibility/refund components and pure state tests; connect read-only event/status history.

**Deliverable:** Recovery, contributor refund, paused-state, quorum-loss, and payout-censorship states are visible and explainable; no UI implies recipient compensation where the protocol does not provide it.

### Task 7: Backend indexing, activity, notifications, and reports

**Files:** Add Circle event storage/schema migration, paginated indexer, REST routes, notifications, and financial report projections with server tests.

**Deliverable:** Indexed Circle events are independently marked complete/partial/unavailable, activity is scoped by chain/vault/wallet, notifications are additive, and reports reconcile onchain totals without replacing onchain authority.

### Task 8: Local Anvil/mock-USDC integration harness

**Files:** Add local deployment/config scripts and frontend/server integration tests; do not alter deployed Circle source.

**Deliverable:** Creation, invitations, contributions, approvals, payout, recovery, refund, failed-transfer, pause, and rejected-transaction paths run locally against Anvil and mock USDC. No Arc broadcast is involved.

### Task 9: Release hardening and audit handoff delta

**Files:** Add route regression coverage, accessibility/responsive checks, production flag assertions, and Phase 2 audit-delta documentation.

**Deliverable:** Existing application areas remain green, production writes remain disabled, and the final independent auditor receives stable product/contract interface documentation before commissioning.

## Verification Strategy

Each task follows RED → GREEN → REFACTOR. Use focused Node/Bun tests for pure utilities, `npm run typecheck`, `npm run build`, relevant server tests, and the existing `npm run check`/contract suites where touched. Anvil integration is the only environment in which Circle write workflows may be enabled during Phase 2.

## Explicit non-goals

- No Circle contract redesign, patch, redeployment, or hash regeneration.
- No production financial activation, Arc Testnet broadcast, or Mainnet deployment.
- No replacement of existing Vesting/Treasury/GrantHub architecture.
- No claim that local or automated tests substitute for the postponed independent audit.
