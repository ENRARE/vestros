# Vestros Circles Phase 2C.2 - Five-Member Rotation Design

## Decision boundary

The frozen `CircleVault` stores a fixed array of rounds at construction. Each
round contains its recipient, payout amount, contribution deadline, and payout
deadline. After activation, those financial terms cannot be edited by the
creator. `currentRoundId` advances only after the current round settles
successfully.

The contract does not store a semantic frequency (`weekly` or `monthly`), does
not expose a round-count getter, and does not prove that every member appears
exactly once as a recipient. Those are agreement-level rules that must be
validated before deployment and displayed as offchain agreement facts unless
the corresponding round arrays are independently verified onchain.

## Proposed five-member agreement

The agreement version should contain the following material fields:

- `version`: monotonically increasing draft/agreement version.
- `members`: exactly five unique normalized wallet addresses.
- `rotationRecipients`: exactly five addresses, containing every member exactly once.
- `contributionAmountRaw`: exact six-decimal USDC amount.
- `frequency`: `weekly` or `monthly-30-day-cadence`.
- `startAt`: UTC timestamp for the first contribution window.
- `rounds`: one record per position with `roundId`, `recipient`, `contributionDeadline`, `payoutDeadline`, and `payoutAmountRaw`.
- `signers`: the proposed signer addresses and `threshold`.
- `settlementMode`: automatic or protected.

For deterministic timestamp generation, weekly cadence adds `604800` seconds
per round. The proposed monthly label means a fixed `2592000` seconds (30 days)
per round; it must not be presented as a calendar-month promise. Every generated
timestamp is stored explicitly in the agreement snapshot.

Each round must satisfy:

```text
payoutAmountRaw = contributionAmountRaw x 5
contributionDeadline < payoutDeadline
round[i].recipient = rotationRecipients[i]
```

The final snapshot hash covers the complete member order, recipient order,
amounts, timestamps, signer set, threshold, settlement mode, and version. A
change to any of those fields creates a new agreement version and puts prior
invitation acceptances into `review_required`; activation requires renewed
acceptance of the new terms by every member.

## Onchain mapping and limits

At Circle creation, `rotationRecipients`, payout amounts, and explicit deadline
arrays map to `CircleConfig.roundRecipients`, `roundPayouts`,
`roundContributionDeadlines`, and `roundPayoutDeadlines`. The frozen factory
checks that every payout equals `contributionAmount x members.length` and that
deadlines are ordered and bounded.

After activation:

- the creator cannot reorder recipients or change deadlines;
- a protected payout proposal is hashed with the stored recipient and amount;
- the policy and vault both reject a proposal whose recipient or amount differs
  from the current round;
- payout execution advances to the next sequential round only after the token
  transfer succeeds;
- the final paid round completes the circle.

The frozen contract does not enforce the agreement rule that each of five
members appears once. A deployment/configuration validator must enforce that
before creation. The creator may add members while the vault is still Draft;
therefore the final five-member roster and round arrays must be finalized before
activation. A draft-only member invitation is not an onchain rotation change
and does not authorize a silent post-acceptance rearrangement.

## Recovery, refunds, and missed deadlines

- underfunded recovery becomes eligible strictly after the contribution deadline;
- fully funded but unpaid recovery becomes eligible strictly after the payout
  deadline plus the immutable 72-hour grace period;
- recovery is permissionless and terminal; it invalidates a live payout proposal;
- refunds are available only after termination/recovery and equal each caller's
  unrefunded contribution for that round;
- a paid round cannot be refunded, and a member cannot claim the same amount
  twice.

The UI must label a missed deadline as a projected recovery boundary until the
direct vault status confirms recovery. Indexed recovery/refund events provide
history, not balances; direct `round`, `contributedByMember`, and
`refundedByMember` reads remain authoritative.

## Collective Signatures read model

The read-only workspace may show:

- direct payout proposal recipient, amount, expiry, signer-set version, and
  policy status;
- direct approval count, threshold, and current signer-set version/hash;
- `isSigner(connectedWallet)` when a wallet is connected;
- indexed payout/governance proposal and approval events as contextual history;
- direct pause-governance proposal/status/counts and signer-set change records
  when an indexed proposal ID exists;
- recovery epoch and recovery/refund state.

Signer identities, complete proposal history, and future rotation enumeration
are unavailable from the frozen read ABI. They must render as unavailable or
indexer-derived context, never as invented member/signature records.

No approval, payout, pause, recovery, refund, or signer-set transaction button
belongs in Phase 2C.2. Financial writes remain disabled until a separately
approved contract and audit process authorizes them.
