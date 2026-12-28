# Vestros Phase 2C.2 Integration and Rotation Design Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a consolidated local Circle development branch from the audit-only baseline and define a five-member Isusu experience without overstating frozen-contract enforcement.

**Architecture:** Apply the existing Phase 2 commits in order on a new integration branch, inspect conflicts manually, and preserve the six audit documents in a separate documentation commit. Keep the product split between immutable onchain facts, indexed activity context, and explicitly labeled offchain agreement proposals.

**Tech Stack:** Git worktrees, React/TypeScript, wagmi/viem, Bun/SQLite, Foundry/Anvil.

**Spec:** User-provided Phase 2C.2 preparation and safe Git integration request.

## Global Constraints

- Do not modify frozen Circle Solidity, deployment scripts, ABIs, or Mainnet deployments.
- Keep all Circle and GrantHub financial writes disabled.
- Do not treat offchain agreement acceptance as onchain authorization.
- Do not invent member enumeration, signer identities, payout history, or contractual enforcement.
- Do not push, merge PR #3, or rewrite existing branches.

## Review Focus

- Payout recipient and round order must be traced to actual constructor/configuration and vault state.
- Indexed approval evidence must remain contextual; direct policy reads are authoritative.
- A material offchain rotation change must create a new agreement version and renewed acceptance.
- Recovery/refund display must distinguish direct balances, indexed events, and unavailable data.
- Integration conflicts must be resolved by content review, never automatic ours/theirs selection.

### Task 1: Isolated Git integration

**Files:** Git worktree and commit history only.

- [ ] Verify the integration worktree starts at `origin/feat/collective-signatures-audit-only` / `67a1164`.
- [ ] Apply `57bb64a`, `be4e381`, and `868f4b4` in order with manual conflict review.
- [ ] Verify frozen 12-file hashes and inspect all contract/deployment diffs.
- [ ] Run regression checks and create local integration commits only after verification.

### Task 2: Audit documentation

**Files:** `docs/security/circles-audit/*.md`.

- [ ] Copy the six preserved documents without content changes.
- [ ] Verify source references, deployment assumptions, and canonical hashes.
- [ ] Create a separate documentation-only commit.

### Task 3: Contract-grounded rotation model

**Files:** `contracts/ICircleVault.sol`, `contracts/CircleVault.sol`, `contracts/CircleFactory.sol`, `contracts/ICircleApprovalPolicy.sol`, relevant tests/ABIs; read-only analysis unless a UI fix is required.

- [ ] Trace recipient selection, round advancement, deadline checks, creator mutability, execution authorization, recovery, and refunds.
- [ ] Record unsupported product assumptions, especially schedule enumeration, member/signer enumeration, and rotation enforcement.

### Task 4: Phase 2C.2 read-only workspace

**Files:** existing Circle detail panels, pure projection helpers, backend activity API, and focused tests only.

- [ ] Render pending proposals, direct recipient/status/expiry reads, threshold/quorum, connected-wallet signer authorization where verifiable, signer-set version, governance context, recovery, refunds, and activity.
- [ ] Label offchain roles and schedule proposals separately from onchain authorization.
- [ ] Keep all transaction controls absent or disabled.

### Task 5: Release verification

- [ ] Run backend/frontend/auth/agreement tests, Foundry/invariants, Anvil E2E, TypeScript, targeted lint, production build, whitespace, secret, and frozen-file checks.
- [ ] Record browser QA as pending if no browser automation is available.

## Recommended implementation order

Task 1 → Task 2 → Task 3 → Task 4 → Task 5. Stop before committing if a conflict touches financial logic, frozen contracts, or missing dependencies.
