# Circles Phase 2C.5 local verification

Date: 2026-12-28

## Browser

- Runner: `@playwright/test` 1.66.1
- Browser: installed Google Chrome, launched through `playwright.config.ts`
- App: local Vite server at `http://127.0.0.1:5173`
- Command: `bun run test:circles:browser`
- Result: 7 passed, 0 failed
- Wallets: controlled disposable EIP-1193 fixtures; not production wallet-provider testing

Covered browser scenarios include draft review, disabled creation, local draft refresh persistence, activity-tab synchronization, exact-wallet acceptance, forwarded-token rejection, stale agreement blocking, and absence of financial controls.

## Frozen contract bytecode

Compiler settings from `foundry.toml`:

- Solidity `0.8.28`
- EVM `paris`
- Optimizer enabled
- Optimizer runs `200`

`forge build --sizes` reported:

| Contract | Creation / initcode | Runtime | EIP-170 runtime margin |
|---|---:|---:|---:|
| CircleFactory | 46,460 bytes | 46,270 bytes | -21,694 bytes |
| CircleVault | 41,854 bytes | 13,155 bytes | +11,421 bytes |
| CircleApprovalPolicy | 22,695 bytes | 21,150 bytes | +3,426 bytes |

The normal-limit Anvil deployment attempt exited 1. The factory receipt reverted with `CreateContractSizeLimit`, so no usable `CircleCreated` vault was produced. The successful disposable fixture requires Anvil's `--disable-code-size-limit`; this is an environment workaround only. Frozen Solidity was not changed.

## Safety

Circle financial writes remain disabled. No public-network deployment, real USDC transfer, push, merge, or audit-branch modification was performed. Generated Playwright results, Anvil logs, local databases, and browser binaries are not release artifacts.
