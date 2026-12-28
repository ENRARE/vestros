# Vestros Circles Independent Security Audit Scope

## Status and review baseline

This document defines the proposed independent review scope. It is not an audit
certificate and does not authorize deployment, Testnet financial activation,
frontend integration, or changes to the frozen Circle contracts.

- Repository: `https://github.com/ENRARE/vestros`
- Authoritative review commit: `67a11648b7441763292e4533873b2c863d1b6d4f`
- Branch: `feat/collective-signatures-audit-only`
- Audit reference: `67a1164`
- Compiler: Solidity `0.8.28`, EVM `paris`, optimizer enabled, 200 runs
- Forge: `1.7.1`, commit `4072e48705af9d93e3c0f6e29e93b5e9a40caed8`
- OpenZeppelin: `@openzeppelin/contracts` `5.1.0`
- forge-std: `1.16.2`
- Arc Testnet chain ID: `5042002`
- Canonical Arc USDC: `0x3600000000000000000000000000000000000000` (6 decimals)

## Contracts and artifacts in scope

Primary contracts:

- `contracts/CircleFactory.sol`
- `contracts/CircleVault.sol`
- `contracts/CircleApprovalPolicy.sol`

Interfaces, deployment guards, and tests:

- `contracts/ICircleFactory.sol`
- `contracts/ICircleVault.sol`
- `contracts/ICircleApprovalPolicy.sol`
- `contracts/script/DeployCircleFactory.s.sol`
- `contracts/test/CircleApprovalPolicy.t.sol`
- `contracts/test/CircleFactory.t.sol`
- `contracts/test/CircleVault.t.sol`
- `contracts/test/Circle.Invariants.t.sol`
- `contracts/test/DeploymentScriptGuards.t.sol`

The auditor may use the workflow, verifier, design, plan, report, and Phase
1.7 package in the same commit as supporting evidence. The source of truth for
protocol behavior remains `docs/circles-phase1.7-audit-package.md` and the
frozen Solidity files above.

## Frozen SHA-256 manifest

These values are the expected canonical-LF hashes from the verifier in the
authoritative commit. They must not be regenerated or changed as part of the
handoff.

| File | SHA-256 |
|---|---|
| `contracts/CircleApprovalPolicy.sol` | `bd0f765beb903158bd034ca05f227b7caa4709babfd07989461f145b2db2011e` |
| `contracts/CircleFactory.sol` | `04a643cf26d9b7aa3b476cdb1edeec97aaca3c8c797e984403dd84b4988d2837` |
| `contracts/CircleVault.sol` | `f3791d44a739a87c8b7de7bd9fcfb9f4815648238c0870a764e74ab56238a564` |
| `contracts/ICircleApprovalPolicy.sol` | `dad0c33b50dc4a72c2d3daa298f4b920751bf873740521b2a9fbc7ecb059e13e` |
| `contracts/ICircleFactory.sol` | `bb73efa5522a339767d5f3f4397b60c08bf279896a37fd293757586e536124be` |
| `contracts/ICircleVault.sol` | `e4eeb30f2c7b1cf98bef4da57f0187247d472dc76d42dc06b8377b473e6e3c97` |
| `contracts/script/DeployCircleFactory.s.sol` | `087e6d12456efaba5e906484277b82a5da3026ef38920bc80acc1d462a772fef` |
| `contracts/test/Circle.Invariants.t.sol` | `63634ad09c826b30d0921595c5dfc437ea3b60b465240daf18aa3a8ce8b0dd5c` |
| `contracts/test/CircleApprovalPolicy.t.sol` | `7e78ff3ee14270c879ee4d25f564a4248ce8aa62a0615786c1588435aca8ff0c` |
| `contracts/test/CircleFactory.t.sol` | `012408970b3191a701cb73cefdd38d9346a1842a47223d4ba9f85aee928f4cde` |
| `contracts/test/CircleVault.t.sol` | `d371ae02af15f5e84d2e4efa762356e21d6bed1f9ec4280fa2bb5870aea6a89a` |
| `contracts/test/DeploymentScriptGuards.t.sol` | `78e668c0b41fee49da78ea9077421f67766074d85233f4b51f6929afc5480a6c` |

## Required review questions

The review must cover custody and 6-decimal USDC accounting; contribution,
escrow, payout, refund, solvency, transfer failure, reentrancy, and isolation
properties; 3-of-5 and 2-of-3 threshold behavior; signer membership and
versioning; proposal epochs/nonces/expiry/replay; creator versus signer
authority; pause restrictions; 72-hour recovery; permissionless recovery and
refund liveness; quorum loss and censorship; factory provenance and policy
binding; canonical chain/token guards; runtime and constructor assumptions;
and attacks by malicious creators, colluding or compromised signers, defaulting
members, timing manipulation, duplicate execution, governance griefing,
insolvency, and unusual ERC-20 behavior.

The auditor should independently validate the stated invariants rather than
treating the Foundry suite as proof of security.

## Out of scope

- Any deployed contract or deployment transaction.
- Mainnet configuration, frontend financial integration, backend/indexer
  behavior, UI correctness, and operational key custody.
- EIP-1271/off-chain signatures, ERC-4337, Safe modules, multisig wallets as
  contract signers, or signer recovery mechanisms not present in Phase 1.
- A claim that automated tests constitute an independent security audit.
