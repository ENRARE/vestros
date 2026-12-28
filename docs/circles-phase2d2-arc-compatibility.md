# Circles Phase 2D.2 — Arc compatibility and V2 integration evidence

Status: **read-only preparation; no Arc deployment or financial activation**.

## Official Arc Foundry path

The official Arc Foundry repository is [circlefin/arc-foundry](https://github.com/circlefin/arc-foundry). It documents the Arc-prefixed tools `arc-forge`, `arc-cast`, and `arc-anvil`, Arc profiles via `FOUNDRY_PROFILE=arc`, and local runtime startup with `arc-anvil --network arc`. The repository also states that Windows builds are from source and require Visual Studio C++ build tools; release archives are checksum-verifiable and are not installed with `foundryup`.

The [official releases page](https://github.com/circlefin/arc-foundry/releases) currently identifies `v0.8.0-4` as the latest visible release in this validation record. A future validation operator should obtain the matching Windows or Linux release asset from that page, verify its published SHA-256 file, and install the Arc-prefixed binaries without replacing upstream Foundry.

## Environment result on 2026-12-28

Commands and results:

```text
Get-Command arc-forge,arc-anvil,arc-cast
  No Arc-prefixed binaries found.

wsl --list --verbose
  docker-desktop only; no usable Ubuntu/Linux distribution is installed.

rustc --version / cargo --version
  rustc 1.74.1 / cargo 1.74.1 available.

cl.exe / Visual Studio installation discovery
  Visual Studio C++ build tools are not present.
```

Therefore the official Windows source-build path is blocked by the missing Visual Studio C++ toolchain, and the Linux release path is blocked by the absence of a usable Linux WSL distribution. Upstream `forge`, `cast`, and `anvil` remain installed and were not overwritten. Standard Anvil evidence is retained as a compatibility control only; it is not Arc runtime proof.

## Safe Phase 2D.2 boundary

- `CircleFactoryV2Experimental` remains additive and experimental-local-only.
- The committed release manifest remains the only approved V2 artifact description.
- The typed frontend adapter validates the manifest and compiled artifacts, then constructs deterministic initcode/calldata for inspection and tests only.
- Runtime configuration distinguishes legacy V1, explicitly versioned experimental V2, and unsupported/ambiguous factories.
- The existing indexer can decode the shared `CircleCreated` event shape, but configured factory provenance remains the trust boundary.
- `financialWritesEnabled` remains false; no wallet write hook, deployment helper, public factory address, or production configuration is added.

## Required follow-up before V2 promotion

1. Install an official, checksum-verified Arc Foundry release in a disposable validation environment.
2. Run `arc-forge test` and the Circle V2 boundary suite against `arc-anvil --network arc`.
3. Capture Arc gas, runtime, initcode, and deployment/reorg evidence separately from standard Anvil controls.
4. Complete independent security review and explicit release approval before any deployment or financial activation.
