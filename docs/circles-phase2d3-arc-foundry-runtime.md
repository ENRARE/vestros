# Circles Phase 2D.3 — Arc Foundry runtime verification

Status: **HOLD — Arc-specific execution was not completed in this Windows session**.

No public network, real USDC, production financial flag, frozen Circle contract, or existing deployment was changed.

## Official toolchain

Arc Foundry is the official [Circle Arc Foundry repository](https://github.com/circlefin/arc-foundry), a Foundry fork with Arc execution semantics. Its documentation requires the prefixed tools `arc-forge`, `arc-cast`, and `arc-anvil`; its release instructions require a matching `.sha256` file before extraction. The pinned release for the reproducible workflow is `v0.8.0-4`, whose release page is [here](https://github.com/circlefin/arc-foundry/releases/tag/v0.8.0-4).

The official Arc documentation states that ordinary Anvil runs a standard EVM and cannot reproduce Arc-specific behavior; Arc-local validation must use `arc-anvil --network arc`. It also documents that Arc uses one shared USDC balance exposed through an 18-decimal native interface and a 6-decimal ERC-20 interface. See [Arc EVM differences](https://docs.arc.io/arc/references/evm-differences).

## Environment investigation

Observed locally on 2026-12-28:

- Windows host: upstream `forge`, `cast`, and `anvil` exist under `C:\Users\RARE\.foundry\bin`; no `arc-*` binaries exist.
- WSL2: only the stopped `docker-desktop` distribution is present; no Ubuntu/Linux user distribution is available.
- Docker Desktop: initially stopped, then started successfully with Docker Server `29.7.2`, Linux engine, x86_64, WSL2 kernel `6.18.58.1`.
- Official release URL: the x86_64 Linux archive URL resolved, but the 78.8 MB transfer stalled at a few KB/s and was stopped rather than executed partially.
- Disposable Alpine attempt: package index retrieval returned a temporary mirror error before any Arc binary was downloaded.
- Disposable curl-image attempt: the image pull ended with `unexpected EOF` before the release request ran.
- No checksum passed and no Arc Foundry binary was executed. Therefore `arc-forge --version`, `arc-anvil --version`, and `arc-cast --version` remain unmeasured locally.

The host’s existing upstream Foundry installation was not overwritten.

## Reproducible CI path and trigger strategy

The workflow [circles-arc-foundry.yml](../.github/workflows/circles-arc-foundry.yml) uses an exact-branch `push` trigger as its bootstrap path, plus `workflow_dispatch`. The push filter is limited to `circles-phase2d-factory-size-remediation` and the job independently checks the exact ref. It has no pull-request trigger, no secrets, and `contents: read` only. This avoids `pull_request_target` and avoids executing untrusted fork code with elevated credentials.

GitHub documents that `workflow_dispatch` is only available when the workflow file exists on the default branch; after a workflow has run once, it can be dispatched against another branch. Therefore the safe sequence is:

```bash
git push -u origin circles-phase2d-factory-size-remediation
gh run list --repo ENRARE/vestros --workflow circles-arc-foundry.yml --branch circles-phase2d-factory-size-remediation --limit 5
gh run watch RUN_ID --repo ENRARE/vestros --exit-status
```

After the first push-triggered run registers successfully, a maintainer may explicitly rerun the same branch with:

```bash
gh workflow run circles-arc-foundry.yml --repo ENRARE/vestros --ref circles-phase2d-factory-size-remediation
```

The workflow:

1. Downloads the pinned official Linux archive and `.sha256` file over HTTPS.
2. Runs `sha256sum -c` before extracting anything.
3. Installs only temporary `arc-forge`, `arc-cast`, and `arc-anvil` prefixed binaries.
4. Runs `arc-forge test --network arc`.
5. Starts `arc-anvil --network arc`, verifies chain ID `5042002` and Arc node identity, and runs the existing five-member V2 lifecycle harness.
6. Captures lifecycle/indexer/restart/reorg/API evidence while redacting the temporary SQLite path.
7. Uploads only the evidence directory; the Anvil startup log, which may contain public development keys, is not uploaded.

It also verifies the three compiled V2 artifacts against the committed release manifest, verifies Arc node identity and at least five disposable accounts, and cancels overlapping runs on the same branch.

The workflow has not been dispatched in this session, so it is a reproducible procedure, not execution evidence.

## Local controls and unmeasured Arc values

The existing standard-Anvil V2 control passed previously with exit code `0`, including factory deployment, five-member setup, terms acceptance, contributions, 3-of-5 governance and payout, indexer restart, reorg replacement, and API verification. Those results are not Arc compatibility evidence.

The current harness uses `anvil_setCode` to place `contracts/test-helpers/MockERC20.sol` at the canonical USDC address and mints mock balances. That is suitable for disposable contract-lifecycle testing, but it does not prove Arc’s native/ERC-20 shared balance model. A successful CI run must therefore report the lifecycle as Arc execution evidence while keeping native/ERC-20 accounting marked unverified until a dedicated Arc-USDC fixture is added.

Existing standard-Anvil measurements remain:

| Measurement | Standard Anvil control |
|---|---:|
| Factory creation / runtime | 48,095 / 5,941 bytes |
| Five-member Vault initcode | 43,006 bytes |
| Circle creation calldata | 44,164 bytes |
| Factory deployment gas | 1,999,000 |
| Circle creation gas | 8,952,906 |
| Payout gas | 141,330 |

Arc-local factory gas, circle gas, approval gas, payout gas, recovery/refund gas, native/ERC-20 balance relation, and Arc-specific accounting behavior are **unmeasured** until the manual workflow completes. The existing harness replaces the canonical address with a mock ERC-20 for disposable control testing; that must not be interpreted as proof of Arc’s shared native/ERC-20 USDC system.

## Security and promotion decision

The existing V2 Foundry adversarial suite remains the security control for modified creation code, constructor substitution, wrong USDC, replay/conflicting IDs, failed-constructor atomicity, creator/configuration gates, and provenance. It passed under standard Foundry, not Arc Foundry.

Decision: **HOLD**. Do not promote, deploy, enable creation, deposits, payouts, or public financial operations. Promotion requires successful checksum verification, Arc Foundry versions, `arc-forge` test output, the complete Arc-local lifecycle, Arc USDC accounting evidence, and independent security/release approval.

After evidence review, disable the temporary push bootstrap by restoring `workflow_dispatch` only (or remove the workflow in a separate authorized cleanup commit), then push that cleanup commit normally. Do not force-push or merge experimental contracts into the default branch.
