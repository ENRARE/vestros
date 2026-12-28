# Phase 2C.4 Browser QA and Read-only Activation Preflight

## Scope

Add a read-only activation preflight to the existing five-member Circle draft workspace and prepare reproducible browser QA without changing frozen Circle contracts, deployment artifacts, or financial write policy.

## Design

1. Add a pure `circlePreflight` model that combines the generated agreement, frozen-factory compatibility result, acceptance readiness, and runtime factory configuration.
   - Preserve the agreement hash and factory `termsHash` as separate values.
   - Classify each check as `passed`, `warning`, `blocked`, or `unverified`.
   - Treat missing deployment configuration, missing current-vault verification, stale/incomplete acceptance, and any compatibility error as non-activatable.
   - State which checks are offchain and which are contract-enforced; never infer member enumeration or transaction history from absent ABI data.
   - Include the financial-disabled policy as an explicit hard restriction.
2. Add focused unit tests for passed, warning, blocked, and unverified findings, including wrong chain/USDC, duplicate members, stale acceptance, factory mismatch, absent factory configuration, and disabled financial writes.
3. Add a dedicated preflight panel to `CircleDraftPage` using the existing design system. Show technical factory values, both hashes, acceptance status, unsupported semantics, and a prominent read-only restriction.
4. Add a Playwright spec template and manual QA checklist covering creation, exact-wallet invitations, acceptance, wallet switching, activity synchronization, responsive layout, accessibility, and error handling. Do not add a dependency or claim execution when the runtime is unavailable.
5. Re-run Circle/backend tests, TypeScript, targeted lint, production build, Foundry Circle tests, local Anvil E2E, audit-baseline verification, whitespace checks, and frozen-file checks.

## Commits

- Plan and preflight model/tests.
- Draft workspace preflight UI.
- Browser QA spec/checklist and verification evidence.

## Safety gates

- No Solidity, ABI, deployment, audit-only branch, push, merge, or deployment changes.
- `VITE_CIRCLES_FINANCIAL` and `CIRCLES_FINANCIAL_ENABLED` remain false.
- No browser QA step may click a financial write control; all activation language remains read-only and unverified until separately approved.
