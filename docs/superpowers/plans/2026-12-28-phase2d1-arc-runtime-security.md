# Phase 2D.1 Arc Runtime Validation and Factory V2 Security Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Validate the experimental CircleFactory V2 against available Arc tooling, harden and adversarially test its caller-supplied initcode boundary, and produce a reproducible experimental release manifest without changing frozen contracts or public financial configuration.

**Architecture:** Keep `CircleFactoryV2Experimental` additive and isolated. The factory remains authoritative: it validates the exact frozen CircleVault creation-code hash, exact typed constructor suffix, factory-originated CREATE, and post-deployment vault/policy bindings. Arc-specific tests are run only if the official binaries are installed; otherwise the absence and required next check are documented explicitly.

**Tech Stack:** Solidity 0.8.28, Foundry, Anvil, Bun/TypeScript, viem, SQLite activity indexer, Arc Foundry when available.

**Spec:** User-provided Phase 2D.1 request pasted in conversation.

## Global Constraints

- Continue from `e63ca675f88a99fc814a06c5fa8553a49999a472` on the isolated Phase 2D branch.
- Preserve original audit commits, frozen Circle Solidity/deployment files, audit manifests, and existing Mainnet deployments.
- Use disposable local fixtures only; do not deploy publicly, transfer real USDC, enable financial features, merge, force-push, or rewrite history.
- Do not claim Arc compatibility when `arc-forge` or `arc-anvil` is unavailable.
- Keep V2 experimental and separately documented from the frozen audit baseline.

## Review Focus

- Any one-byte prefix mutation, truncation, appended byte, metadata/compiler mismatch, or constructor-encoding ambiguity must fail before CREATE.
- A valid frozen initcode with substituted typed arguments must not be accepted against a different config or circle ID.
- Constructor failure or malicious revert behavior must leave `circleCount`, registry mappings, and events unchanged.
- Replayed initcode must fail after the circle ID changes; a deliberately repeated configuration with the correct new ID must remain an explicit independent-circle behavior.
- Successful deployment must retain factory provenance, canonical USDC, creator binding, policy binding, signer threshold, recipients, payouts, and round accounting.
- Calldata, initcode, gas, and artifact headroom must be measured and release-pinned, not inferred from a frontend build.

### Task 1: Baseline and Arc toolchain assessment

**Files:**
- Read: Git worktree, `foundry.toml`, `contracts/CircleFactoryV2Experimental.sol`, Arc documentation.
- Create: `docs/superpowers/plans/2026-12-28-phase2d1-arc-runtime-security.md`.

- [x] Verify branch, HEAD, clean state, audit-baseline status, and availability of `arc-forge`, `arc-anvil`, and `arc-cast`.
- [x] Run a fresh default Foundry build and record exact V2, vault, and policy sizes/hashes.
- [x] Record Arc-specific tests as executed or explicitly blocked; do not substitute standard Anvil evidence for Arc evidence.

### Task 2: V2 adversarial boundary tests

**Files:**
- Modify: `contracts/test/CircleFactoryV2Experimental.t.sol` or create a focused V2 adversarial test file.

- [x] Add tests for truncation, appended bytes, mutated prefixes, metadata mismatch, constructor argument substitution, length mismatch, ABI mismatch, replay, and conflicting IDs.
- [x] Add tests for wrong creator, wrong USDC, wrong policy/runtime, malicious constructor failure, crafted revert behavior, and unauthorized configurations.
- [x] Assert failed deployment atomicity: no registry entry, no count increment, no `CircleCreated` event, and no leaked usable deployment.
- [x] Run the focused suite and then the full Circle unit/invariant suite.

### Task 3: Runtime and gas telemetry

**Files:**
- Modify: `scripts/circles-factory-v2-anvil-e2e.ts`.

- [x] Record factory creation/runtime bytecode, vault initcode including constructor args, policy creation/runtime bytecode, CREATE calldata bytes, factory deployment gas, circle creation gas, payout gas, and governance gas.
- [x] Exercise at least one protected payout and one signer-governed pause/unpause cycle on disposable normal-limit Anvil.
- [x] Preserve the existing indexer restart, reorg, provenance, and local API checks.

### Task 4: Reproducible experimental release manifest

**Files:**
- Create: `docs/circles-phase2d-v2-release-manifest.json`.
- Modify: `docs/circles-phase2d-factory-size-remediation.md`.

- [x] Pin solc, optimizer, EVM, source commit, compiler command, creation/runtime hashes, bytecode-pair hashes, constructor encoding, supported chain IDs, and explicit experimental status.
- [x] Keep the manifest separate from the original audit manifest and state that the frozen audit does not cover V2.

### Task 5: Integration and final verification

**Files:**
- Modify only documentation unless a minimal nonfinancial test adapter is required.

- [x] Document exact ABI/frontend/backend/indexer/deployment changes required by `createCircle(config, initCode)`.
- [x] Run backend/frontend regression tests, TypeScript, targeted lint, production build, audit verifier, whitespace checks, secret scan, and Git status/diff checks.
- [x] Commit only verified additive Phase 2D.1 files locally; do not push or deploy.
