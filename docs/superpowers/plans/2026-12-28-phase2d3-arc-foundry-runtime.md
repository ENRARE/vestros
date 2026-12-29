# Phase 2D.3 Arc Foundry Runtime Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a reproducible, checksum-verified Arc Foundry validation path and capture an honest GO/HOLD result for the five-member V2 lifecycle without public deployment or financial activation.

**Architecture:** Use the official Arc Foundry `v0.8.0-4` x86_64 Linux release in a manually dispatched Ubuntu GitHub Actions job. The workflow installs prefixed binaries beside any stock Foundry, runs `arc-forge --network arc`, starts `arc-anvil --network arc`, executes the existing V2 lifecycle/indexer/reorg/API harness, and uploads logs. The local Windows runner is documented as unable to complete the same path when the official archive cannot be fetched reliably; no unverified fallback binary is executed.

**Tech Stack:** GitHub Actions Ubuntu 24.04, official Arc Foundry release binaries, `arc-forge`, `arc-anvil`, `arc-cast`, Bun, viem, Foundry artifacts, existing Circle V2 E2E harness.

**Spec:** `C:\Users\RARE\.codex\attachments\44e7f036-dcc9-4915-a7c6-32a4c4efa869\Pasted text.txt`

## Global Constraints

- Do not deploy to Arc Testnet or Mainnet or transfer real USDC.
- Keep production financial flags disabled and use disposable local accounts only.
- Do not overwrite existing Foundry binaries or change frozen Circle Solidity/deployments.
- Do not bypass code-size enforcement or claim Arc compatibility from standard Anvil.
- Pin Arc Foundry to `v0.8.0-4` and verify the official `.sha256` asset before execution.
- Use only the exact verification-branch push bootstrap plus `workflow_dispatch`; do not add a pull-request trigger, automatically commit, push, merge, or deploy.
- Upload only test logs and numeric evidence; never upload private keys, `.env`, or database files.

## Review Focus

- Official archive integrity: checksum failure must stop before any Arc binary executes.
- Arc mode selection: `arc-forge --network arc` and `arc-anvil --network arc` must be checked explicitly, including chain/runtime identification.
- Disposable runtime lifecycle: node startup failure, wrong chain ID, and unsupported RPC methods must fail the job rather than downgrade to standard Anvil.
- Native/ERC-20 USDC accounting: the report must distinguish 18-decimal native balance from 6-decimal ERC-20 views and avoid treating them as separate funds.
- Evidence safety: logs must exclude secrets and temporary SQLite paths; a failed lifecycle must produce HOLD, not a compatibility claim.

### Task 1: Arc Foundry manual-dispatch workflow

**Files:**
- Create: `.github/workflows/circles-arc-foundry.yml`

**Interfaces:**
- Consumes: official release archive/checksum, repository lockfile, `contracts/`, and `scripts/circles-factory-v2-anvil-e2e.ts`.
- Produces: a manually dispatched Ubuntu job that verifies binaries, runs Arc Foundry tests, executes the local lifecycle, and uploads redacted logs.

- [ ] Download `arc-foundry-v0.8.0-4-x86_64-unknown-linux-gnu.tar.gz` and its matching `.sha256` from the official GitHub release.
- [ ] Verify `sha256sum -c` before extracting and install `forge`, `cast`, and `anvil` under a temporary `arc-` prefix on `PATH`.
- [ ] Record `arc-forge --version`, `arc-anvil --version`, `arc-cast --version`, resolved Arc config, and `anvil_nodeInfo` network.
- [ ] Run `arc-forge test --network arc`, start `arc-anvil --network arc` on the harness RPC port, verify chain ID, run the existing V2 E2E, and upload only safe logs.
- [ ] Keep the workflow limited to the exact verification-branch push bootstrap plus `workflow_dispatch`, and fail if the harness silently connects to non-Arc or real-network RPC.

### Task 2: Arc compatibility evidence report

**Files:**
- Create: `docs/circles-phase2d3-arc-foundry-runtime.md`

**Interfaces:**
- Consumes: local environment results, official Arc Foundry/release documentation, and workflow commands.
- Produces: an evidence record with exact local outcome, CI reproduction steps, known standard-Anvil controls, size/gas expectations, USDC accounting caveats, and GO/HOLD decision.

- [ ] Record Docker/WSL/tool discovery, official release pin, checksum status, and the reason local execution is or is not complete.
- [ ] Separate actual Arc-local measurements from prior standard-Anvil measurements and mark unavailable Arc values as unmeasured.
- [ ] Document Arc’s shared native/ERC-20 USDC balance model: native 18 decimals, ERC-20 6 decimals, and no independent double-counting.
- [ ] State the promotion gate: HOLD until the workflow produces Arc-local lifecycle, gas, accounting, and security evidence plus independent approval.

### Task 3: Verification and repository safety

**Files:**
- Review: changed workflow/report/plan and the existing Phase 2D.2 tree.

**Interfaces:**
- Consumes: Tasks 1–2 and the existing manifest, audit verifier, tests, and frozen contract inventory.
- Produces: uncommitted, reviewable changes only; no automatic Git mutation beyond the requested files.

- [ ] Validate YAML shape, Git whitespace, manifest hashes, frozen audit baseline, TypeScript/frontend/backend tests, and the existing V2 security suite.
- [ ] Confirm no Solidity, deployment, environment-secret, database, cache, or generated artifact is changed.
- [ ] Report actual exit codes, local Arc failure modes, and the workflow's unexecuted status without claiming Arc compatibility.
