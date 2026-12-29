# Circles Phase 2D.3 - Arc Foundry runtime verification

Status: **Arc-local lifecycle verified; production and release promotion remain HOLD**.

No public network, real USDC, production financial flag, frozen Circle contract, or existing deployment was changed.

## Official toolchain

Arc Foundry is the official [Circle Arc Foundry repository](https://github.com/circlefin/arc-foundry), a Foundry fork with Arc execution semantics. The pinned release is `v0.8.0-4`; the workflow downloads its Linux archive and matching `.sha256` file and verifies the checksum before extraction.

The official Arc documentation states that Arc-local validation must use `arc-anvil --network arc`, and that Arc uses one shared USDC balance exposed through an 18-decimal native interface and a 6-decimal ERC-20 interface. See [Arc EVM differences](https://docs.arc.io/arc/references/evm-differences).

## Environment investigation

Observed locally on 2026-12-28:

- Windows host: upstream `forge`, `cast`, and `anvil` exist under `C:\Users\RARE\.foundry\bin`; no `arc-*` binaries exist.
- WSL2: only the stopped `docker-desktop` distribution is present; no Ubuntu/Linux user distribution is available.
- Docker Desktop started successfully, but the official release download was incomplete/throttled locally and no partial binary was executed.
- The host's existing upstream Foundry installation was not overwritten.

## Reproducible CI path and trigger strategy

The workflow [circles-arc-foundry.yml](../.github/workflows/circles-arc-foundry.yml) uses an exact-branch `push` trigger as its bootstrap path plus `workflow_dispatch`. The push filter is limited to `circles-phase2d-factory-size-remediation`, and the job independently checks the exact ref. It has no pull-request trigger, no secrets, and `contents: read` only.

The safe execution commands are:

```bash
git push -u origin circles-phase2d-factory-size-remediation
gh run list --repo ENRARE/vestros --workflow circles-arc-foundry.yml --branch circles-phase2d-factory-size-remediation --limit 5
gh run watch RUN_ID --repo ENRARE/vestros --exit-status
```

After the first push-triggered run registers, a maintainer may explicitly dispatch the same branch with:

```bash
gh workflow run circles-arc-foundry.yml --repo ENRARE/vestros --ref circles-phase2d-factory-size-remediation
```

The workflow installs prefixed temporary binaries, builds and verifies the V2 artifacts, runs the blocking V2 Arc test suite, records the full-suite compatibility diagnostic, starts a disposable Arc node, and runs the existing lifecycle/indexer/restart/reorg/API harness. It uploads only redacted evidence; the Anvil startup log is sanitized for private-key-shaped values.

The pinned release defaults a local Anvil instance to chain ID `31337` even with `--network arc`, so the workflow explicitly supplies `--chain-id 5042002` and verifies `anvil_nodeInfo.network == "arc"`.

## Actual CI evidence

The successful run is [GitHub Actions run 52552922015](https://github.com/ENRARE/vestros/actions/runs/52552922015), at commit `1cbac7a6e18eeff291f68af906c6780d854a3e1b`.

Verified evidence:

- Official Arc Foundry checksum verification passed.
- `forge`, `cast`, and `anvil` reported `1.7.1-dev`, Arc Foundry commit `3e95efaeaaaca64d6ac9c1ee988968683dbd0d22`.
- The V2 release manifest reported `RELEASE_MANIFEST_HASHES_PASS`.
- Arc node identity reported chain ID `5042002`, network `arc`, hardfork `Zero6`.
- The blocking Arc V2 suite passed 9/9 tests.
- The disposable lifecycle deployed Factory `0x5fc8d32690cc91d4c39d9d3abcbd16989f875707`, Vault `0x61c36a8d610163660E21a8b7359e1Cac0C9133e1`, and Policy `0x64e216c1e981DeB4b33187412E3014259FCC7F56`.
- The harness recorded 26 indexed events, complete indexer restart, reorg replacement with orphan exclusion, and JSON/onchain HTTP activity API verification.
- Arc-local gas: factory deployment `1,999,000`; circle creation `8,952,882`; payout `141,330`; pause proposal `186,226`; six approvals `85,610/85,610/85,610/85,660/85,660/85,660`; pause execution `102,066`; unpause proposal `189,054`; unpause execution `102,212`.

These are disposable Arc-local measurements only.

## Full-suite limitation

The full Arc Foundry diagnostic ran 265 tests: 255 passed and 10 failed before invariant calls. Every failure was invariant setup with `transaction validation error: Blocked address` in Circle, GrantPool, SelfServiceVesting, or USDCVesting invariant contracts. This is an Arc Foundry/test-harness compatibility gap, not a passing invariant result. The full diagnostic exit code was `1` and its log is retained in the CI artifact.

The existing upstream Foundry invariant controls remain separate. The Arc workflow does not claim that those 10 invariants passed.

## Accounting and recovery limits

The current harness uses `anvil_setCode` to place `contracts/test-helpers/MockERC20.sol` at the canonical USDC address and mints mock balances. That supports disposable contract-lifecycle testing but does not prove Arc's native/ERC-20 shared-balance model. Native/ERC-20 accounting, recovery, and refunds remain untested by this fixture and must not be represented as passed.

Existing standard-Anvil measurements remain control values, not Arc evidence:

| Measurement | Standard Anvil control |
|---|---:|
| Factory creation / runtime | 48,095 / 5,941 bytes |
| Five-member Vault initcode | 43,006 bytes |
| Circle creation calldata | 44,164 bytes |
| Factory deployment gas | 1,999,000 |
| Circle creation gas | 8,952,906 |
| Payout gas | 141,330 |

## Security and promotion decision

The existing V2 Foundry adversarial suite remains the security control for modified creation code, constructor substitution, wrong USDC, replay/conflicting IDs, failed-constructor atomicity, creator/configuration gates, and provenance. The V2 subset passed under Arc Foundry; the full invariant compatibility gap remains open.

Decision: **HOLD**. Do not promote, deploy, enable creation, deposits, payouts, or public financial operations. Promotion requires a dedicated Arc-USDC accounting fixture, an Arc-compatible invariant strategy or documented runtime support, and independent security/release approval.

After evidence review, disable the temporary push bootstrap by restoring `workflow_dispatch` only (or remove the workflow in a separate authorized cleanup commit), then push that cleanup commit normally. Do not force-push or merge experimental contracts into the default branch.
