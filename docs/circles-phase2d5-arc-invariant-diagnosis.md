# Phase 2D.5 — Arc invariant diagnosis and independent financial gates

## Checkpoint

- Branch: `circles-phase2d-factory-size-remediation`
- Verified baseline HEAD: `240b4e940c59f8c3b9381d4829a34ada1d0417bb`
- Remote remains at the same commit before this diagnostic work.
- No Circle Solidity contract, deployment file, audit baseline file, or release manifest was changed.

## Minimal reproducer

`contracts/test/ArcInvariantReproducer.t.sol` contains no Circle or token logic. It has:

1. An ordinary handler call.
2. A targeted handler with one `ping(uint256)` selector.
3. A trivial invariant that observes the handler code.
4. Redacted-safe context logs for `msg.sender`, `tx.origin`, `block.coinbase`, and the handler address.

Fresh local standard Foundry results under `FOUNDRY_PROFILE=arc-ci`:

- Ordinary test: 1 passed, 0 failed.
- Invariant test: 1 passed, 0 failed.
- Invariant executions: 256 runs, 128,000 handler calls, 0 reverts.
- Context: sender and origin `0x1804...d1f38`; configured coinbase `0xf39...2266`.

The local explicit `--sender 0x1111...1111` control run also completed successfully, but the test context continued to report Foundry's test sender `0x1804...d1f38`; this is recorded as a runner behavior to compare against the pinned Arc binary rather than treated as proof that the sender override is effective for test calls.

The existing full local regression also passed 267 tests, including all Circle, vesting, GrantPool, and new probe tests. This does not constitute Arc Foundry Linux evidence; the pinned Linux binary must execute the probe in CI.

## Failure boundary

The previous Arc Foundry run `52678332023` failed with:

```text
Could not make raw evm call: EVM error; transaction validation error: Blocked address
```

All ten invariant failures had zero runs, calls, and reverts. The same run proved that:

- `FOUNDRY_PROFILE=arc-ci` was active.
- `block_coinbase` was `0xf39...2266` at the Arc Foundry config boundary.
- Arc Foundry was `v0.8.0-4`, commit `3e95efaeaaaca64d6ac9c1ee988968683dbd0d22`.
- V2 tests, build, checksum, and release-manifest checks passed.

Pinned-source inspection shows the invariant executor calls raw EVM with Arc Foundry's internal caller `0x1804...d1f38`. Arc localdev genesis contains a blocklist entry for canonical USDC, but the storage checks for the configured coinbase, internal caller, and local fee recipient are clear. The evidence therefore distinguishes this from a Circle invariant assertion and does not yet prove which transaction-validation address is rejected.

## Independent CI gates

The workflow now uses a fail-fast-disabled matrix with five strict gates:

- `v2-security`: CircleFactory V2 contract and security tests.
- `invariant-compatibility`: minimal probe plus mandatory invariants.
- `native-accounting`: disposable Arc Anvil native/ERC-20 balance, precision, gas, contribution, and payout fixture.
- `recovery-refunds`: disposable recovery, expiry, quorum failure, pause, refund, and duplicate-refund fixture.
- `lifecycle-indexing-api`: factory lifecycle, provenance, indexer restart, reorg replacement, and activity API fixture.

Each gate installs and verifies the official Arc Foundry release independently and uploads redacted evidence. No mandatory step uses `continue-on-error`. A failed invariant gate still makes the workflow fail, while the independent financial gates are allowed to execute and report their own results.

## Current status

- Verified locally: standard Foundry probe, full standard regression, build, audit baseline, release manifest, YAML syntax.
- Not yet verified: pinned Arc Foundry Linux probe, Arc-native accounting, recovery/refunds, Arc Anvil lifecycle, indexing, API, and Arc-local gas measurements.
- Reason: the workflow changes have not been pushed, and the local Windows environment does not contain the official Linux Arc Foundry binaries.

Release readiness remains **HOLD** until the Arc invariant gate and all applicable financial gates produce evidence tied to the same commit.
