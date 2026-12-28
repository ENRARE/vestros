# Vestros Circles Auditor Handoff

## Executive overview

Vestros Circles is a USDC-powered group savings protocol for Arc. A factory
creates circles with bounded members, signers, thresholds, contribution terms,
and deadlines. A vault holds member contributions and pays a fixed round
recipient automatically or after constrained signer quorum approval. If a round
cannot settle, permissionless recovery and exact contributor refunds provide a
fund-safe exit after the contribution deadline or the payout deadline plus a
fixed 72-hour grace period.

This is an audit handoff, not an audit report. No independent audit has yet
occurred, and financial activation is blocked.

## Audit objectives

Please independently assess:

1. custody, 6-decimal USDC accounting, escrow solvency, failed transfers,
   reentrancy, double spend, refund entitlement, and cross-circle/round
   isolation;
2. signer identity, 3-of-5 and 2-of-3 thresholds, proposal identity,
   versioning, epochs, nonces, expiry, replay protection, creator/signer
   boundaries, pause governance, and unauthorized payout prevention;
3. contribution and payout deadlines, 72-hour recovery, permissionless
   recovery while paused, contributor refunds, payout/recovery exclusion,
   quorum loss, censorship, and economic disadvantage after recovery;
4. factory registration, vault provenance, policy binding, initialization,
   standalone-vault distinction, chain/token guards, runtime bytecode, and
   deployment assumptions; and
5. malicious creators, colluding or compromised signers, defaulting members,
   timing manipulation, duplicate execution, governance griefing, insolvency,
   and unexpected ERC-20 behavior.

## Repository and exact reference

- Repository: `https://github.com/ENRARE/vestros`
- Commit: `67a11648b7441763292e4533873b2c863d1b6d4f`
- Branch: `feat/collective-signatures-audit-only`
- PR: `https://github.com/ENRARE/vestros/pull/3`
- Scope manifest and hashes: `AUDIT-SCOPE.md`
- Architecture: `ARCHITECTURE.md`
- Threat model: `THREAT-MODEL.md`
- Existing protocol source of truth: `docs/circles-phase1.7-audit-package.md`

## Reproducibility

Use `TESTING.md`. The pinned environment is Solidity `0.8.28`, Paris EVM,
optimizer 200, Forge `1.7.1` (`4072e487…`), forge-std `1.16.2`, and OpenZeppelin
`5.1.0`. GitHub Actions run `41764525144` on Ubuntu 24.04 passed all recorded
commands, including aggregate Forge, with uploaded logs.

## Suggested review sequence

1. Validate the commit, dependency lockfile, toolchain, and frozen hashes.
2. Review factory creation and provenance/initialization assumptions.
3. Review vault lifecycle, accounting, token interactions, and state machine.
4. Review policy hashing, quorum counting, epochs, expiry, and signer changes.
5. Build adversarial tests around boundaries, failures, pauses, recovery, and
   cross-instance confusion.
6. Reconcile findings against the known limitations and activation blockers.

## Requested deliverables

Please provide:

- written scope confirmation and exclusions;
- quotation and estimated delivery schedule;
- auditor identities, relevant custody/multisig experience, and conflicts;
- testing methodology, tooling, fuzzing/invariant depth, and manual review
  approach;
- severity classification definitions and risk-rating methodology;
- issue register with impact, likelihood, exploit scenario, severity,
  affected commit/file/line, and remediation recommendation;
- final written report suitable for release review; and
- remediation review or retest after fixes.

Please do not assume that Foundry test success is an audit conclusion. Do not
deploy, transact, or enable financial operations as part of the engagement
without a separately approved written procedure.
