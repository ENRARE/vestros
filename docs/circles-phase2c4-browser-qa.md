# Circles Phase 2C.4 browser QA

## Runtime status

The repository currently has no Playwright dependency, Playwright browser binary, or configured browser runner. The checked-in spec at `qa/circles-phase2c4.spec.ts` is therefore a reproducible QA artifact, not an executed browser result.

To execute it in a QA environment:

```bash
bun add --dev @playwright/test
bunx playwright install chromium
bunx playwright test qa/circles-phase2c4.spec.ts --project=chromium
```

The spec uses mocked read-only Circle API responses for deterministic UI checks. It must not be extended to click financial controls or submit transactions. For live QA, replace the mock routes with a disposable backend and use a wallet extension on a disposable local chain only.

## Automated coverage prepared

- Circle creation route reaches the review step and the `Create circle (disabled)` control remains disabled.
- Five-member draft workspace renders the read-only activation preflight, separate agreement and factory hashes, financial-disabled notice, and blocked state.
- Circle activity route renders the activity filter and index synchronization state without a write control.

## Manual/live browser checklist

### Creation and agreement

- [ ] Open `/circles/new` on desktop and mobile widths.
- [ ] Complete Details, Savings, Policy, Membership, and Review with exactly five distinct wallets.
- [ ] Confirm invalid addresses, duplicate members, unsupported cadence, and invalid deadline ordering produce visible validation messages.
- [ ] Confirm the five-round preview shows explicit UTC deadlines and each member exactly once.
- [ ] Confirm `Create circle (disabled)` stays disabled and no wallet prompt appears.
- [ ] Save, reload, and clear the local draft; verify the intended local-draft behavior.

### Invitations and acceptance

- [ ] Create an exact-wallet invitation and verify the displayed address is the intended wallet.
- [ ] Open the invitation with the wrong wallet; confirm acceptance is rejected or remains unavailable.
- [ ] Switch to the invited wallet, authenticate, accept once, and verify idempotent/repeat behavior.
- [ ] Revoke a pending invitation and confirm the invitation cannot subsequently be accepted.
- [ ] Change a proposed signer role and verify the agreement/readiness snapshot becomes stale until revalidated.
- [ ] Confirm acceptance is labeled offchain and does not change contract membership or signer permissions.

### Preflight and activity

- [ ] Verify the preflight shows chain ID, canonical USDC, member/round count, threshold, settlement mode, proposal lifetime, and configured factory state.
- [ ] Verify the offchain agreement hash and factory `termsHash` are visibly separate values.
- [ ] Verify Passed, Warning, Blocked, and Unverified findings are visually distinct and have provenance labels.
- [ ] Confirm missing factory configuration and missing verified vault are Unverified, not silently Passed.
- [ ] Confirm stale acceptance, factory errors, wrong chain/USDC, and duplicate recipients are Blocked.
- [ ] Open a verified disposable local Anvil vault and confirm activity labels distinguish verified onchain events from offchain coordination.
- [ ] Refresh activity, observe synchronization status, and verify reorg/orphaned events are not shown as canonical.

### Wallet, accessibility, and errors

- [ ] Switch wallets while viewing a draft; confirm authorization and acceptance controls update to the active wallet.
- [ ] Disconnect the wallet; confirm authenticated draft controls are replaced by the authentication prompt.
- [ ] Simulate backend timeout, malformed JSON, 401, 403, and stale-version responses; confirm readable error states and no retry loop.
- [ ] Navigate the core flows with keyboard only; every input, button, select, filter, and destructive/revocation action has an accessible name.
- [ ] Check focus visibility, color contrast, heading order, and screen-reader status text at 320px, 375px, 768px, and desktop widths.
- [ ] Confirm no page offers a USDC approval, contribution, payout, activation, deployment, or refund transaction in this phase.
