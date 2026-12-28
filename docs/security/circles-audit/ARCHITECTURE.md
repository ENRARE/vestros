# Vestros Circles Architecture and Trust Boundaries

## Contract relationship

```text
Creator --createCircle--> CircleFactory
                              |
                              +--> CircleVault (USDC custody)
                              +--> CircleApprovalPolicy (bounded authority)

Members --contribute/refund--> CircleVault
Signers --approve governance--> CircleApprovalPolicy --bounded calls--> CircleVault
Outsider --execute/expire/recover--> CircleVault or policy where permissionless
```

`CircleFactory` is a permissionless registry. It accepts only canonical Arc
USDC, validates bounded configuration, deploys the vault and policy, registers
the vault, and emits provenance. It has no owner, withdrawal function, or
post-deployment administrative authority.

`CircleVault` is the sole Circle USDC custodian. It binds the factory, creator,
circle ID, token, and policy immutably. Draft terms become fixed at activation.
Members fund exact round contributions. A round is paid either automatically
when eligible or through a policy-approved payout; otherwise it enters
permissionless recovery after the applicable deadline.

`CircleApprovalPolicy` has no token custody and no arbitrary call capability.
It authorizes only the bound vault's constrained payout, pause/unpause, and
signer-set functions. Proposal identity includes the chain, vault, policy,
circle, round, recipient, amount, nonce, expiry, terms hash, signer-set
snapshot, threshold, and recovery epoch.

## Roles and permissions

| Role | Authority | Security boundary |
|---|---|---|
| Creator | Draft invitations, metadata, activation, eligible payout proposal, empty draft cancellation | Cannot unilaterally pay, pause, withdraw, or refund another member |
| Member | Accept terms, contribute exact amount, refund own contribution after recovery | Cannot change terms or refund another member |
| Signer | Approve exact live proposals from its own address | Cannot redirect funds or execute arbitrary targets |
| Current quorum | Payout, pause/unpause, and delayed signer-set governance | Snapshot/version/epoch checks invalidate stale approvals |
| Factory | Register official vaults and expose canonical USDC | Cannot withdraw or administer circles |
| Outsider | Permissionless execution, expiry, recovery, and eligible calls | Cannot change configuration or claim another member's refund |

## Fund movement

Contributions transfer exact USDC from a member into the vault and increase
round and global accounting. Settlement transfers only the immutable round
recipient and exact payout, while refunds transfer only the caller's recorded,
unrefunded contribution. Failed token transfers must revert all accounting
updates. Direct token donations are surplus and do not create entitlement.

The intended accounting assertions are:

```text
totalDeposited = totalEscrowed + totalPaid + totalRefunded
USDC.balanceOf(vault) >= totalEscrowed
```

No later round may consume an earlier round's escrow. Payout and refund are
mutually exclusive for each round.

## Authorization and lifecycle

The lifecycle is `Draft -> Active -> (Paused <-> Active) -> Paid/Recovery`,
with `Cancelled`, `Terminated`, and `Completed` terminal paths as defined in
the Phase 1.7 package. Recovery is irreversible, increments the recovery
epoch, invalidates current and historical proposal views, and leaves exact
member refunds permissionless even while paused.

Official clients must verify `trustedFactory.isCircle(vault)`, factory and USDC
equality, policy-to-vault binding, canonical token, and approved runtime
artifacts. A directly constructed vault is not an official Circle.
