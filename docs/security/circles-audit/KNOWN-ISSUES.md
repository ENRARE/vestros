# Vestros Circles Known Issues and Accepted Limitations

These are disclosed to the independent auditor and are not silently treated as
resolved by the test suite.

## Open risks

- No independent external security audit has occurred.
- A quorum can censor a legitimate payout, refuse to unpause, collude, or lose
  enough keys to make payout impossible. Recovery protects contributor refunds
  after deadlines but does not compensate the intended payout recipient.
- A malicious or compromised creator can set unfavorable but accepted terms;
  members must verify terms before accepting.
- Official clients must reject standalone or unregistered vaults; the vault's
  self-reported factory field alone is not an authenticity proof.
- The canonical token, chain, runtime bytecode, constructor assumptions, and
  deployment operator must be independently verified before activation.

## Deferred design items

- EIP-1271 contract-wallet signatures are not supported.
- Safe integration and Safe execution modules are not supported.
- No automatic signer replacement, quorum-loss recovery, guardian, creator
  payout override, recipient protection, or payout substitution exists.
- Backend, relayer, indexer, and frontend data are outside the onchain trust
  boundary.

## Test-run limitation

The historical Windows aggregate Forge process did not return cleanly after
green output. Linux CI at the authoritative commit completed the aggregate
run with exit 0 and uploaded logs. This is operational evidence, not a claim
that all platform process behavior is solved.

## Activation gate

Financial activation remains blocked until an independent audit is completed,
findings are remediated and reviewed, deployment and signer approvals are
recorded, runtime/source verification succeeds, and an approved minimal-value
rehearsal is independently checked. No Testnet or Mainnet deployment is
authorized by this document.
