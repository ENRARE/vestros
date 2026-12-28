# Phase 2D.2 Arc Compatibility and V2 Integration Preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only, manifest-pinned V2 artifact adapter and activation-preflight model while documenting the Arc Foundry runtime blocker and preserving the frozen Circle baseline.

**Architecture:** Reuse `FactoryConfigPreview` and the existing Circle agreement validator as the single source of constructor data. A small adapter validates the committed V2 release manifest and compiled artifacts, then deterministically encodes vault initcode and V2 factory calldata for inspection/tests only. Circle runtime configuration and preflight will explicitly distinguish legacy V1, experimental V2, and unsupported/ambiguous factories; no write path or production financial flag will be enabled.

**Tech Stack:** React/Vite/TypeScript, Bun tests, viem ABI/hash encoding, Bun/SQLite Circle indexer, Solidity/Foundry artifacts, JSON release manifest.

**Spec:** `C:\Users\RARE\.codex\attachments\7b162dc4-b816-4a4c-8413-3fdc6fb5bd57\Pasted text.txt`

## Global Constraints

- Keep all frozen Circle Solidity contracts and deployment files unchanged.
- Keep public Circle financial writes disabled; adapter and preflight are read-only and must not submit transactions.
- Treat `docs/circles-phase2d-v2-release-manifest.json` as the only approved experimental V2 release description.
- Reject unknown manifest versions, artifact hash/length mismatches, wrong Arc chain IDs, and non-canonical Arc USDC.
- Do not deploy, transfer real USDC, push, merge audit branches, or rewrite existing history.
- Preserve audit-only commits and uncommitted audit-handoff documents.
- Record the official Arc Foundry installation result; do not install a system toolchain or overwrite upstream Foundry as a workaround.

## Review Focus

- Modified/truncated V2 bytecode: adapter tests must reject hash or exact-length mismatches.
- Unknown or production-marked manifest: adapter/preflight tests must reject it and preserve the financial-disabled state.
- Legacy/V2/ambiguous factory configuration: config tests must expose the variant and block unsupported ambiguity.
- Wrong constructor chain, USDC, or ABI arguments: deterministic encoding tests must reject them before any write boundary.
- V2 event compatibility: backend/indexer tests must prove the shared `CircleCreated` event shape remains decodable without changing the indexer write behavior.

### Task 1: Arc runtime assessment and Phase 2D.2 evidence

**Files:**
- Create: `docs/circles-phase2d2-arc-compatibility.md`
- Modify: `docs/superpowers/plans/2026-12-28-phase2d2-arc-compatibility-v2-integration.md`

**Interfaces:**
- Consumes: official `circlefin/arc-foundry` release/install guidance and the current Windows/WSL environment.
- Produces: reproducible tool commands, exact blocked/successful outcomes, and the explicit non-deployment boundary.

- [ ] Record the official Arc Foundry release/repository links, required commands, and current tool discovery results.
- [ ] Record why Arc runtime validation is blocked if the Windows C++ toolchain and usable Linux distro remain unavailable.
- [ ] Run the existing standard Anvil and contract boundary checks only as controls; do not treat them as Arc runtime proof.
- [ ] Commit the evidence document separately from source changes if the resulting inventory supports safe separation.

### Task 2: Typed V2 artifact adapter

**Files:**
- Create: `src/circles/v2ArtifactAdapter.ts`
- Create: `src/circles/v2ArtifactAdapter.test.ts`
- Use: `docs/circles-phase2d-v2-release-manifest.json`, `contracts/out/CircleFactoryV2Experimental.sol/CircleFactoryV2Experimental.json`, `contracts/out/CircleVault.sol/CircleVault.json`

**Interfaces:**
- Consumes: `FactoryConfigPreview`, `Address`, the pinned release manifest, and compiled artifact JSON.
- Produces: `getApprovedV2ArtifactAdapter()`, `validateV2ReleaseArtifacts()`, `encodeVaultInitCode({ config, circleId, chainId, usdcAddress })`, `validateVaultInitCode(input, initCode)`, and `encodeCreateCircleCalldata(input)`; all return typed data or throw a validation error and perform no RPC/write.

- [ ] Test approved-manifest loading, exact creation/runtime lengths and keccak hashes, deterministic initcode, and the V2 `createCircle` ABI shape.
- [ ] Test rejection of unknown version, production-approved status, modified/truncated bytecode or deployment payload, wrong chain, wrong USDC, malformed config, and disabled financial writes.
- [ ] Implement exact `abi.encodePacked(CircleVault.creationCode, abi.encode(usdc, circleId, config))` semantics with viem and validate payloads before encoding.
- [ ] Keep the adapter scoped to payload construction/verification; do not call wallet, public client, or write hooks.

### Task 3: Runtime configuration and activation preflight

**Files:**
- Modify: `src/circles/circleConfig.ts`
- Modify: `src/circles/circleConfig.test.ts`
- Modify: `src/circles/circlePreflight.ts`
- Modify: `src/circles/circlePreflight.test.ts`
- Modify: `src/circles/components/CircleActivationPreflightPanel.tsx`
- Modify: `.env.example`

**Interfaces:**
- Consumes: the adapter’s approved release result and existing V1 factory settings.
- Produces: explicit `legacy-v1`, `experimental-v2`, or `unsupported` factory variant, release version, ABI compatibility, and deployment-authorization status in runtime/preflight output.

- [ ] Add separate optional V2 factory address/version environment fields without populating production addresses or enabling writes.
- [ ] Test legacy resolution, approved experimental V2 resolution, unknown-version blocking, and simultaneous V1/V2 ambiguity.
- [ ] Extend preflight findings for factory variant, manifest, ABI, and authorization while retaining agreement/factory/current-vault/audit/financial-policy checks.
- [ ] Test that every V2 preflight remains non-activatable while `financialWritesEnabled` is false.
- [ ] Render the new read-only findings in the existing panel without adding a new workflow or transaction control.

### Task 4: Backend and indexer read compatibility

**Files:**
- Create or modify: `server/circleFactoryCompatibility.test.ts`
- Modify only if required by the test: `server/circleEventDecoder.ts`, `server/circleIndexer.ts`

**Interfaces:**
- Consumes: V1 and V2 ABIs and the existing event decoder/indexer inventory.
- Produces: a test-backed assertion that V2 `CircleCreated`/shared lifecycle event definitions remain readable and that unsupported V2 versions do not become trusted write sources.

- [ ] Compare the V1 and V2 `CircleCreated` event signatures and decode a representative event with both ABIs.
- [ ] Verify configured factory provenance remains the trust boundary and no V2 address is trusted merely because an artifact exists.
- [ ] Leave database migrations and financial routes unchanged unless a concrete read-only compatibility defect is demonstrated.

### Task 5: Regression verification and Git checkpoint

**Files:**
- Review all changed Phase 2D.2 files and frozen-contract inventory.

**Interfaces:**
- Consumes: tasks 1–4 and the existing Phase 2D.1 tests/evidence.
- Produces: verified local commits only, no push/merge/deployment.

- [ ] Run adapter/config/preflight/backend tests, Circle Foundry tests/invariants, local Anvil controls, TypeScript, targeted Oxlint, production build, manifest/hash validation, audit-baseline validation, and `git diff --check`.
- [ ] Separate pre-existing Oxlint warnings/unsafe-type diagnostics from new failures; do not suppress legitimate errors.
- [ ] Inspect complete inventory, staged diff, secret scan, and frozen contract/deployment diff before committing.
- [ ] Create clear local Phase 2D.2 commits only after verification; report hashes and any remaining files.
