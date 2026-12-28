# CircleFactory Size Remediation Implementation Plan

> **For agentic workers:** Follow the verification-before-completion guidance and do not claim a candidate is safe without a normal-limit deployment test.

## Goal

Determine whether the Phase 2 CircleFactory can deploy under the normal EIP-170 runtime limit without weakening the frozen CircleVault, CircleApprovalPolicy, creator authorization, factory provenance, canonical USDC restriction, or registry/indexer behavior. Implement only a clearly safe experimental candidate on this isolated branch; otherwise leave the frozen implementation unchanged and report HOLD.

## Scope and constraints

- Base: verified Phase 2C5 integration HEAD `f8998c76445c73f5cddf1775e22fab5d4b17bfd4`.
- Frozen Circle Solidity sources and deployment scripts are read-only for this experiment.
- No public deployment, push, merge, audit-branch modification, real USDC, or production financial enablement.
- Local Anvil testing must use normal code-size rules; a disabled size limit is diagnostic only.
- Existing frontend/indexer APIs must remain compatible unless a candidate is explicitly marked incompatible and rejected.
- Any prototype remains unaudited and cannot be represented as production-approved.

## Investigation sequence

1. Establish the baseline factory, vault, and policy bytecode sizes and reproduce the normal-limit deployment failure.
2. Measure compiler-only variants: optimizer runs, `via_ir`, EVM target, metadata settings, and safe combinations. Do not edit the frozen compiler configuration as part of this comparison.
3. Trace the bytecode composition and trust boundaries created by nested `new CircleVault` and `new CircleApprovalPolicy` operations.
4. Compare candidate architectures: compiler-only reduction, separate deployment modules, externally supplied initcode with strict provenance, and other minimal designs.
5. Select a candidate only if it preserves typed configuration validation, creator-only creation, canonical USDC, factory provenance, policy/vault binding, and deterministic registration.
6. If selected, add only additive experimental contracts/tests/scripts and run lifecycle, indexer/event, restart, and reorg checks on normal-limit Anvil.
7. Re-run Circle contract tests/invariants and repository checks, inspect the diff for frozen-file changes, and document the release/audit/frontend consequences.

## Security review focus

- A caller cannot impersonate the creator or register an arbitrary vault.
- The deployed vault records the intended factory and creator, and its policy is bound to that vault.
- Signer uniqueness, threshold, member uniqueness, round bounds, deadline bounds, and canonical USDC checks remain equivalent.
- No external deployment helper can be abused to bypass factory validation or provenance.
- Event payloads and `isCircle`, `circleAt`, and `circleOf` registration semantics remain indexer-compatible.
- No proxy, delegatecall, arbitrary bytecode, mutable implementation, or new financial authority is introduced.

## Deliverables

- Compiler and architecture comparison with measured bytecode sizes.
- Official Arc compatibility/constraint references, explicitly separating confirmed facts from unresolved assumptions.
- Normal-limit Anvil evidence for the frozen baseline and any prototype.
- Experimental source/tests only when the security and lifecycle criteria pass.
- Final GO/HOLD recommendation, audit/deployment blockers, and next milestone.
