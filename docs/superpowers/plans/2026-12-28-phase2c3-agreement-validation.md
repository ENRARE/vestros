# Phase 2C.3 Five-Member Agreement Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic, wallet-bound, offchain five-member Isusu agreement engine that validates rotation schedules against the frozen CircleFactory without enabling financial transactions.

**Architecture:** A pure TypeScript rotation module will own the typed five-member model, UTC schedule generation, canonical representation, hash, and factory compatibility adapter. Bun/SQLite will persist immutable agreement versions and wallet-bound acceptance records additively, while existing invitation acceptance will record acceptance for the current agreement version. The existing Circle draft workspace will display the validated proposal, compatibility result, hash, rounds, and acceptance readiness as read-only coordination state.

**Tech Stack:** TypeScript, viem integer/address utilities, Bun, SQLite/WAL migrations, React 18, existing Circle API/auth/rate-limit/audit conventions, frozen Solidity ABI and contract source.

**Spec:** `docs/circles-phase2c2-rotation-design.md` and the Phase 2C.3 request supplied by the user.

## Global Constraints

- Exactly five unique wallet addresses and exactly five ordered payout recipients.
- Use integer USDC raw units; never use floating-point financial arithmetic.
- Weekly cadence is exactly `604800` seconds; monthly cadence is exactly `2592000` seconds.
- Schedule timestamps are UTC epoch seconds generated from an explicit UTC start time.
- Canonical agreement content includes chain ID, USDC address, schema version, member order, recipient order, signer roles, threshold, settlement mode, deadlines, and recovery terms.
- Offchain agreement hashes and acceptances do not authorize or replace onchain terms acceptance.
- `VITE_CIRCLES_FINANCIAL=false` and `CIRCLES_FINANCIAL_ENABLED=false` remain enforced.
- Frozen Circle Solidity, ABI artifacts, deployment state, audit branches, and original Phase 2 checkout remain unchanged.

## Review Focus

- Recipient order must be committed and must not be sorted away; test order changes produce different hashes and rounds.
- Equivalent address casing and equivalent normalized values must hash identically; test canonical normalization.
- A 30-day cadence must not use calendar-month arithmetic; test month boundaries and timezone-independent UTC generation.
- The factory's one-year deadline, uint48, uint128, threshold, and seven-day proposal-lifetime limits must produce structured blocking compatibility errors.
- Draft membership changes after schedule generation must invalidate agreement readiness and participant acceptance; test stale version/hash and concurrent update behavior.

### Task 1: Pure agreement model and rotation engine

**Files:**
- Create: `src/circles/circleRotation.ts`
- Test: `src/circles/circleRotation.test.ts`

**Interfaces:**
- Produces `FiveMemberAgreementInput`, `FiveMemberAgreement`, `RotationRound`, `AgreementValidationResult`, `FactoryCompatibility`, `buildFiveMemberAgreement()`, `validateFiveMemberAgreement()`, `canonicalAgreementJson()`, `agreementHash()`, and `assessFactoryCompatibility()`.
- Uses `keccak256(toHex(canonicalJson))`, lower-case normalized addresses, raw USDC strings, and explicit UTC epoch seconds.

- [ ] Write tests for exact five-member validation, duplicate/missing/repeated recipients, integer amount arithmetic, signer roles and threshold, UTC weekly/30-day schedule generation, deadline overlap, safe timestamp overflow, deterministic hash equivalence, changed recipient/signer content, and factory incompatibility.
- [ ] Run `bun test src/circles/circleRotation.test.ts` and confirm the new tests fail before implementation.
- [ ] Implement the typed model and deterministic engine with `bigint` arithmetic for raw amounts and timestamp bounds.
- [ ] Implement the frozen factory adapter for canonical Arc USDC, Arc chain IDs, five explicit rounds, payout equality, deadline bounds, proposal lifetime, signer threshold, settlement mode, and computed Solidity-compatible `termsHash`.
- [ ] Run the focused tests and confirm all pass.
- [ ] Commit as `feat(circles): add deterministic five-member rotation engine`.

### Task 2: Agreement versions, acceptance storage, and migration

**Files:**
- Create: `server/circleRotationStorage.ts`
- Modify: `server/db.ts`
- Modify: `server/circleInvitationStorage.ts`
- Test: `server/circleRotationStorage.test.ts`
- Modify: `server/circleInvitationStorage.test.ts`

**Interfaces:**
- `ensureCircleRotationSchema(database)` creates additive `circle_agreement_versions` and `circle_agreement_acceptances` tables.
- `upsertCircleAgreement(database, draft, input, actor)` persists immutable version/hash/canonical JSON and returns compatibility/readiness data.
- `getCurrentCircleAgreement`, `listAgreementAcceptances`, `recordAgreementAcceptance`, and `agreementReadiness` expose only current-version records.
- Existing invitation acceptance records the exact actor's acceptance for the current agreement inside the same SQLite transaction when a current agreement exists.

- [ ] Write tests for version creation, idempotent revalidation, material-change versioning, per-wallet acceptance, stale-version rejection, creator impersonation rejection, invitation-bound acceptance, and transactional concurrent update conflicts.
- [ ] Run the focused storage tests and confirm failure before implementation.
- [ ] Add schema version 11 additively; never alter or delete existing tables/data.
- [ ] Integrate invitation acceptance with current agreement version/hash and mark prior acceptance state as review-required after material changes.
- [ ] Run focused storage and invitation tests.
- [ ] Commit as `feat(circles): persist versioned agreement acceptance`.

### Task 3: Agreement, preview, readiness, and acceptance APIs

**Files:**
- Modify: `server/routes/circles.ts`
- Modify: `server/routes/circleInvitations.ts`
- Modify: `server/circleAgreement.ts`
- Modify: `src/circles/circleApi.ts`
- Test: `server/routes/circles.test.ts`
- Test: `server/routes/circleInvitations.test.ts`

**Interfaces:**
- `POST /api/circles/drafts/:id/agreement/validate` validates and stores a proposed agreement for the authenticated draft owner.
- `GET /api/circles/drafts/:id/agreement`, `/rotation-preview`, and `/readiness` return current hash, rounds, compatibility, acceptance status, and blocking errors to authorized draft participants/owner.
- `POST /api/circles/drafts/:id/agreement/accept` records acceptance for only the authenticated wallet; request bodies cannot specify another participant.
- Existing invitation `POST /api/circles/invitations/:token/accept` records agreement acceptance for that exact invitee when an agreement exists.

- [ ] Add route tests for authentication, owner isolation, rate limiting, unauthorized participant access, exact-wallet acceptance, stale agreements, malformed input, factory incompatibility, and financial-disabled responses.
- [ ] Implement additive routes using existing `requireAuth`, rate limits, audit logging, JSON error codes, and optimistic draft-version checks.
- [ ] Add typed frontend API methods for validation, preview, agreement retrieval, readiness, and acceptance.
- [ ] Run route tests and the complete server Circle test set.
- [ ] Commit as `feat(circles): expose agreement validation APIs`.

### Task 4: Creation wizard and Circle workspace integration

**Files:**
- Create: `src/circles/components/CircleRotationAgreementPanel.tsx`
- Modify: `src/circles/components/CircleCreationWizard.tsx`
- Modify: `src/circles/pages/CircleDraftPage.tsx`
- Modify: `src/circles/circleConfig.ts`
- Test: `src/circles/circleRotation.test.ts`

**Interfaces:**
- The wizard shows a proposed five-round preview when the local draft is a valid five-member weekly/30-day proposal.
- The backend draft workspace provides a read-only panel for roster, recipient order, obligations, deadlines, hash, compatibility, acceptance progress, signer roles, and unresolved errors.
- No component creates a vault, approves USDC, contributes, proposes, approves, executes, recovers, or refunds.

- [ ] Add component-level data mapping using the pure rotation engine and existing Vestros design primitives.
- [ ] Add explicit copy distinguishing proposed offchain agreement state from onchain terms acceptance.
- [ ] Add tests for five-round display, compatibility errors, acceptance progress, and financial-disabled state where the existing test setup supports it.
- [ ] Run frontend Circle tests and typecheck.
- [ ] Commit as `feat(circles): show proposed rotation agreement workspace`.

### Task 5: Full verification and checkpoint

**Files:**
- Modify only verified Phase 2C.3 implementation files and plan documents.

- [ ] Run backend tests, frontend Circle tests, TypeScript, targeted Oxlint, Foundry Circle tests/invariants, local Anvil E2E, production build, frozen baseline verifier, secret scan, and `git diff --check`.
- [ ] Confirm no `contracts/` or deployment source changes and financial flags remain false.
- [ ] Review the complete diff and commit only verified Phase 2C.3 files.
- [ ] Report browser QA availability and remaining semantic/onchain limitations.
