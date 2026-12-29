# Circles Phase 2D.4 - Arc invariants, native USDC, and recovery verification

Status: **LOCAL PREPARATION ONLY; Arc CI and production promotion remain HOLD**.

No public network, real USDC, production financial flag, frozen Circle contract, audit branch, or existing deployment was changed. This document records the local harness changes awaiting an authorized push and a fresh Linux Arc run.

## Invariant failure diagnosis

The ten failures in Arc Foundry runs [52552922015](https://github.com/ENRARE/vestros/actions/runs/52552922015) and [52564891749](https://github.com/ENRARE/vestros/actions/runs/52564891749) occurred before invariant calls. Arc Foundry's invariant executor uses the fixed raw-call caller `0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38`, while Arc Node validates the block beneficiary before executing a transaction. The Arc Foundry `arc` configuration left the block coinbase at the zero address. Arc Node rejects that block beneficiary as `Blocked address`.

This is a Foundry/Arc block-beneficiary configuration incompatibility, not a CircleVault, Factory, accounting, or invariant assertion failure. The tests and invariants remain enabled. The workflow now selects the isolated `arc-ci` Foundry profile, which sets the disposable, non-blocklisted local account `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` as `block_coinbase`; the explicit CLI flag remains on both V2 and full invariant commands.

## Native USDC fixture

`scripts/circles-factory-v2-anvil-e2e.ts` now has an explicit fixture mode:

- `CIRCLES_E2E_USDC_MODE=native` is the Arc CI default. It does not use `anvil_setCode` or mint calls. It checks the canonical Arc USDC runtime, six ERC20 decimals, shared native/ERC20 balances, 10^12 precision scaling, vault escrow, payout emptying, gas paid in native units, and a disposable sub-unit truncation case.
- `CIRCLES_E2E_USDC_MODE=mock` is an explicit standard-Anvil control only. Its output is labeled as non-Arc accounting evidence.

Native and ERC20 values are reconciled as two views of one balance. Gas is recorded separately; it is not added as a second financial balance. The native fixture has not yet passed until the official Arc Foundry CI run executes it.

## Recovery and refund fixture

`scripts/circles-factory-v2-arc-recovery-e2e.ts` creates disposable real CircleFactoryV2/CircleVault/CircleApprovalPolicy instances and covers:

- contribution deadline and late-transaction rejection;
- expired payout proposals;
- quorum failure;
- recovery activation and eligibility;
- five contributor refunds and duplicate-refund rejection;
- recovery while governance is paused;
- payout/recovery mutual exclusion;
- creator and signer authorization checks.

The real Arc token path is used. A malicious-token callback is not substituted into this fixture; Solidity `nonReentrant` coverage remains in the standard Foundry tests. The script reconciles refund totals and escrow, then checks that recovery and refund events are indexed from the verified factory source.

## CI gate changes

The workflow keeps the existing V2 lifecycle gate, asserts that the checked-out commit equals `GITHUB_SHA`, sets native mode explicitly, and adds a mandatory full Arc Foundry tests/invariants step. Recovery/refund evidence is uploaded separately with database paths redacted. The workflow remains restricted to the isolated branch, uses `contents: read`, has no secrets, and has no public deployment commands.

## Local verification

Completed locally:

- `forge test --match-path contracts/test/CircleVault.t.sol`: 26 passed, exit 0.
- `forge test`: 265 passed, 0 failed, 0 skipped, exit 0 (18 suites; approximately 24m43s). Circle, GrantHub, SelfService, USDCVesting, fuzz, and invariant suites passed.
- `bun run typecheck`: exit 0.
- `bun run scripts/circles-factory-v2-anvil-e2e.ts` with explicit `CIRCLES_E2E_USDC_MODE=mock`: exit 0; lifecycle/indexer/restart/reorg/API control passed.
- Native Arc execution: pending official Linux Arc Foundry CI; it cannot be claimed from standard Windows Anvil.

The successful earlier Arc lifecycle run remains the baseline. This Phase 2D.4 change set is not a production-readiness approval until a new authorized CI run demonstrates the invariant, native accounting, and recovery gates.
