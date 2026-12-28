# Vestros Circles Threat Model

## Assets and security goals

- Member USDC contributions and the round escrow liability.
- The payout recipient's exact entitlement.
- Refund entitlements for each contributor.
- Signer-set integrity, threshold integrity, and governance liveness.
- Factory provenance and canonical Arc USDC binding.

The primary goals are conservation of funds, no unauthorized payout or refund,
no cross-circle or cross-round borrowing, stale-approval invalidation, and a
deterministic recovery path when payout governance fails.

## Attack surfaces

1. Factory creation, CREATE/deployment assumptions, registration, and config
   validation.
2. Vault lifecycle transitions, contribution windows, deadline boundaries,
   settlement, recovery, refunds, pausing, and token calls.
3. Policy approval counting, signer membership, signer-set changes, proposal
   hashing, epochs, nonces, expiry, and governance execution.
4. ERC-20 return values, reentrancy, unusual token behavior, direct donations,
   and failed transfers.
5. Permissionless callers, transaction ordering, repeated proposals, duplicate
   approvals, and compromised frontend or indexer data.

## Adversaries and scenarios

The auditor should model a malicious creator, colluding signers, compromised
or lost signer keys, a member defaulting on contributions, a recipient or
member racing a deadline, duplicate transaction submission, a caller trying
to refund another member, a policy attempting arbitrary execution, a fake or
standalone vault, governance griefing through pause, and an ERC-20 that returns
false, reverts, or behaves unexpectedly.

Specific economic scenarios include:

- underfunded rounds recovering without creating false refunds;
- fully funded rounds becoming recoverable only strictly after payout deadline
  plus 72 hours;
- quorum censorship or refusal to unpause denying the expected payout;
- compromised signers approving a stale, redirected, cross-vault, or duplicate
  proposal;
- contributions or refunds crossing round or circle boundaries;
- unsolicited USDC being mistaken for member liability;
- a failed transfer leaving accounting changed; and
- recovery causing a payout recipient to lose the economic benefit of a round.

## Assumptions

- Arc's canonical USDC address and 6-decimal behavior are correct for the
  selected chain.
- `block.timestamp` is sufficiently honest for protocol deadline semantics;
  exact-boundary behavior is intentionally tested.
- Private signer keys and the deployment operator are not assumed honest;
  protocol safety must hold against compromised keys within the stated quorum
  model.
- Frontends, backends, relayers, and indexers are untrusted and advisory.

## Residual risk

Phase 1 intentionally accepts payout liveness risk when a quorum colludes,
loses keys, or refuses to authorize a legitimate payout. Recovery protects
contributor funds after the fixed deadlines but does not compensate the
recipient. There is no creator override, guardian override, automatic signer
replacement, signer-loss recovery, payout reduction, or recipient substitution.

EIP-1271 and Safe integration are deferred. Direct vault construction remains
possible for isolated testing and must be rejected by official clients unless
factory provenance and canonical token checks pass. Independent audit findings,
deployment verification, and a minimal-value rehearsal remain required before
financial activation.
