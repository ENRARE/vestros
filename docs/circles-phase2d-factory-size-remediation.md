# Circles Phase 2D — CircleFactory Size Remediation

Status: experimental prototype only; not production-approved and not deployed.

Branch: `circles-phase2d-factory-size-remediation`

Base: `f8998c76445c73f5cddf1775e22fab5d4b17bfd4` (verified Phase 2C5 integration HEAD)

## Finding

The frozen `CircleFactory` cannot deploy a circle on a normal EIP-170 Anvil runtime. Its runtime bytecode is 46,270 bytes, 21,694 bytes over the 24,576-byte runtime limit. Its initcode is 46,460 bytes, below the 49,152-byte EIP-3860 limit. Normal-limit Anvil rejected the circle creation transaction with `CreateContractSizeLimit`.

The size is structural: `CircleFactory.createCircle` embeds `CircleVault` creation code, and `CircleVault`'s constructor embeds `CircleApprovalPolicy` creation code. The resulting factory runtime contains the nested deployment payload. The frozen CircleVault and CircleApprovalPolicy themselves were not changed.

## Measurements

| Variant | Factory runtime | Factory initcode | Result |
| --- | ---: | ---: | --- |
| Frozen compiler settings (`solc 0.8.28`, Paris, optimizer 200) | 46,270 B | 46,460 B | Fails EIP-170 |
| Optimizer runs 1 | 46,090 B | 46,280 B | Fails EIP-170 |
| `via-ir`, optimizer 200 | 40,731 B | 40,895 B | Fails EIP-170 |
| `CircleFactoryV2Experimental` | 5,941 B | 48,095 B | Passes runtime and initcode limits |

The experimental factory has only 1,057 bytes of initcode headroom under the 49,152-byte limit. Compiler metadata, compiler-version changes, constructor changes, or larger future payloads could consume that margin.

## Prototype architecture

`CircleFactoryV2Experimental` receives the frozen `CircleVault` initcode as calldata. The factory constructor stores the hash and length of `type(CircleVault).creationCode`. Each creation call requires:

1. `config.creator == msg.sender`.
2. The same canonical USDC and member, signer, threshold, round, deadline, and proposal-lifetime bounds as the frozen factory.
3. The initcode prefix hash to equal the exact frozen CircleVault creation-code hash.
4. The remaining initcode to equal the ABI encoding of `(canonical USDC, circleCount, config)`.
5. The factory itself to execute `CREATE`, so `CircleVault.factory()` equals this factory.
6. Post-deployment checks for code presence, factory, USDC, creator, circle ID, nonzero policy, and `policy.circleVault() == circle`.

The registry mappings and `CircleCreated` event retain the frozen ABI shape, so the existing indexer can consume the event and verify the vault. The prototype does not use a proxy, delegatecall, mutable implementation, arbitrary external deployer, or financial authority.

## Architecture comparison

| Option | Assessment |
| --- | --- |
| A. Compiler-only tuning | Rejected. `via-ir` and optimizer reduction remain far above EIP-170. |
| B. Separate deployer containing embedded bytecode | Rejected for this version. Moving the payload to another runtime does not solve its size and adds provenance/deployment trust edges. |
| C. Generic external deployment module with arbitrary initcode | Rejected. It weakens provenance unless the factory validates exact code and typed constructor data. |
| D. Typed external initcode validated by the factory | Best experimental candidate. It preserves factory-originated `CREATE` and exact frozen artifact matching, but changes the creation ABI and introduces a release/artifact-transport dependency. |

## Verification

- `forge test --match-path 'contracts/test/Circle*.t.sol'`: `72 passed, 0 failed`, including three 128,000-call invariants.
- `forge test --match-path contracts/test/CircleFactoryV2Experimental.t.sol -vvv`: `9 passed, 0 failed`.
- After hardening, the focused V2 adversarial suite: `9 passed, 0 failed`, including two 256-run fuzz tests covering arbitrary single-byte prefix mutations and noncurrent circle IDs, plus truncation, appended bytes, prefix/metadata mutation, constructor substitution, wrong USDC, constructor failure atomicity, replayed IDs, creator checks, and configuration gates.
- Normal-limit prototype Anvil E2E: exit `0`; five members, activation, five contributions, 3-of-5 payout, indexer ingestion/restart, checkpointing, reorg replacement, and local activity API all passed.
- The latest E2E measured factory deployment gas `1,999,000`, circle creation gas `8,952,906`, payout gas `141,330`, pause governance proposal/execution gas `186,226`/`102,066`, and unpause proposal/execution gas `189,054`/`102,212`.
- Measured normal-limit calldata/bytecode: factory creation `48,095` B, factory runtime `5,941` B, vault initcode with five-member constructor arguments `43,006` B, vault runtime `13,155` B, policy creation `22,695` B, policy runtime `21,150` B, and `createCircle` calldata `44,164` B.
- Frozen factory normal-limit control: exit `1` at `CircleCreated` assertion; Anvil logged `CreateContractSizeLimit` for the nested vault deployment.
- Circle frontend/backend tests: `77 passed, 0 failed`.
- Backend regression tests: `24 passed, 0 failed`.
- TypeScript: exit `0`.
- Production Vite build: exit `0`; existing large-chunk warnings and third-party Rollup annotation warnings remain.
- Non-type-aware Oxlint: server has the existing unused `address` warning in `server/circleIndexer.test.ts`; the disposable E2E harness has the same pre-existing `@ts-nocheck`/`any` diagnostics as `scripts/circles-anvil-e2e.ts` and is not production application code.
- Audit baseline verification: `AUDIT BASELINE PASS`.
- Git whitespace check: pass.

The official Arc binaries were checked but were unavailable in this environment: `arc-forge`, `arc-anvil`, and `arc-cast` were not found. No Arc-runtime compatibility claim is made. The normal Anvil result is a standard-EVM result only; Arc Foundry validation remains a promotion blocker.

## Arc constraints and unresolved items

Confirmed by [Arc's EVM differences documentation](https://docs.arc.io/arc/references/evm-differences): Arc is EVM-compatible, standard Solidity/Foundry/Viem tooling generally works, Arc targets Osaka, and generic Foundry Anvil does not reproduce Arc-specific behavior. Arc recommends Arc Foundry/`arc-anvil --network arc` for Arc-runtime testing. [Arc's deployment guide](https://docs.arc.io/arc/tutorials/deploy-on-arc) likewise recommends `arc-forge`/`arc-anvil` for runtime verification.

The reviewed public Arc documentation did not establish a Circle-specific override to EIP-170 or EIP-3860 for the public Arc execution layer. Therefore the normal-limit Anvil result is a necessary compatibility gate, not proof of Arc deployment approval. Before any deployment decision, measure the candidate with Arc Foundry against the target network's current runtime, initcode, gas, and transaction limits.

## Integration impact

- Frontend creation must build `CircleVault` initcode from the exact pinned artifact and pass it to the new two-argument creation method. The current one-argument `CircleFactory.createCircle(config)` ABI cannot be used unchanged.
- The artifact hash, compiler settings, and creation-code transport must be release-pinned and included in deployment evidence. A frontend-generated artifact must never be treated as trusted solely because it matches a local file.
- The indexer read ABI can remain compatible for `CircleCreated`, `isCircle`, and vault provenance reads, but its configured factory address must be the new factory address.
- Deployment scripts and audit manifests must be additive and separate from the frozen baseline. The prototype deployment script remains deliberately absent.
- `docs/circles-phase2d-v2-release-manifest.json` pins the experimental compiler, optimizer, EVM, source commit, creation/runtime hashes, deterministic bytecode-pair hashes, constructor encoding, chain IDs, limits, and audit boundary.
- Public financial writes remain disabled; all successful lifecycle activity in this document used disposable local Anvil funds.

Required integration work before any activation review:

1. Add a versioned factory ABI/artifact adapter that builds the exact initcode from the manifest, verifies the local artifact hash, and refuses an unpinned artifact.
2. Update the Circle creation wizard and transaction journal to call `createCircle(config, initCode)` only behind an explicit experimental configuration gate; retain the frozen one-argument adapter for existing deployments.
3. Keep backend preflight and registry checks authoritative by reading the configured factory, `isCircle`, `CircleVault.factory`, canonical USDC, policy, and policy-to-vault binding from chain.
4. Point the indexer at the new factory address only through a chain-specific release configuration; its event ABI can reuse `CircleCreated`, but the release manifest must be recorded with the source checkpoint.
5. Add a separate deployment script that verifies chain ID, manifest hashes, Arc Foundry results, and financial-disabled flags before broadcasting; this is intentionally not present in the prototype.
6. Extend security documentation and audit scope to cover the new factory, artifact transport, compiler pin, calldata construction, and release manifest. The original Circle audit remains unchanged.

## Recommendation

**HOLD for production and public deployment.** The typed external-initcode candidate is suitable for continued isolated engineering and independent security review, but it is not an approval to replace the frozen factory. Required gates are: Arc Foundry runtime testing, artifact/release-process design, full ABI/frontend integration tests, malicious-initcode and compiler-version fuzzing, gas/transaction-limit measurements, independent Solidity audit, and explicit product approval for the changed creation ABI. The frozen audit baseline remains unchanged.
