# Vestros Circles Testing and Reproducibility

## Reproduce from the authoritative commit

```bash
git clone https://github.com/ENRARE/vestros.git
cd vestros
git checkout 67a11648b7441763292e4533873b2c863d1b6d4f
bun install --frozen-lockfile
node scripts/verify-circles-audit-baseline.mjs
```

The verifier checks 12 frozen source/test/deployment hashes and accepts the
explicit original feature base or current `main` base. Do not regenerate the
manifest.

## Commands

```bash
forge --version
forge fmt --check contracts/CircleApprovalPolicy.sol contracts/CircleFactory.sol contracts/CircleVault.sol contracts/ICircleApprovalPolicy.sol contracts/ICircleFactory.sol contracts/ICircleVault.sol contracts/script/DeployCircleFactory.s.sol contracts/test/CircleApprovalPolicy.t.sol contracts/test/CircleFactory.t.sol contracts/test/CircleVault.t.sol contracts/test/Circle.Invariants.t.sol contracts/test/DeploymentScriptGuards.t.sol
forge build
forge test --threads 1 --no-match-test '^invariant_'
forge test --match-path contracts/test/CircleApprovalPolicy.t.sol
forge test --match-path contracts/test/CircleFactory.t.sol
forge test --match-path contracts/test/CircleVault.t.sol
forge test --match-path contracts/test/DeploymentScriptGuards.t.sol
forge test --match-path contracts/test/Circle.Invariants.t.sol
forge test --match-path contracts/test/SelfServiceVesting.t.sol --match-test invariant_
forge test --match-path contracts/test/GrantPool.Invariant.t.sol
forge test
```

## Verified Linux CI evidence

GitHub Actions run `41764525144` (Ubuntu 24.04, Foundry `1.7.1`) completed at
`2026-11-04T03:09:18Z` for commit `67a11648…`. Its uploaded artifact is
`circles-audit-logs-41764525144`. Every recorded command exited 0:

- baseline verifier;
- formatting;
- build;
- non-invariant Forge tests;
- Circle policy, factory, vault, and deployment guards;
- Circle invariants;
- SelfService and GrantPool invariant suites; and
- aggregate `forge test`.

The aggregate artifact reported 17 suites, 256 tests, 0 failures, 0 skips,
including 128,000-call invariant campaigns. This evidence is test evidence,
not an independent security audit.

## Windows limitation

The existing Phase 1.7 package records a historical Windows aggregate Forge
process that remained CPU-active after green suite output and was interrupted.
The Linux CI run is the authoritative aggregate comparison for this handoff.
Do not reduce invariant depth or treat the prior Windows lifecycle issue as a
security finding without reproducing it.
