import assert from 'node:assert/strict'
import test from 'node:test'
import { projectCirclePhase2C1, normalizeCircleGovernanceProposal, normalizeCirclePayoutProposal, normalizeCircleRound, normalizeCircleSignerSetChange } from './circlePhase2C1.ts'

const round = {
  roundId: 2n, requiredFunding: 500n, contributed: 300n, payout: 500n,
  recipient: '0x00000000000000000000000000000000000000aa', contributionDeadline: 1_000n,
  payoutDeadline: 2_000n, status: 1, refunded: 0n, paid: false,
  memberContributed: 100n, memberRefunded: 25n,
}

void test('normalizes frozen vault tuples without losing bigint precision', () => {
  const value = [500n, 300n, 500n, round.recipient, 1_000n, 2_000n, 1, 0n, false]
  assert.deepEqual(normalizeCircleRound(value, 2n), { roundId: 2n, requiredFunding: 500n, contributed: 300n, payout: 500n, recipient: round.recipient, contributionDeadline: 1_000n, payoutDeadline: 2_000n, status: 1, refunded: 0n, paid: false })
  const proposal = normalizeCirclePayoutProposal([1n, 2n, round.recipient, 500n, 3_000n, 1_500n, false, false, '0xterms', 1n, '0xsigners', 3n, 0n])
  assert.equal(proposal?.amount, 500n)
  assert.equal(proposal?.threshold, 3n)
  const governance = normalizeCircleGovernanceProposal([1n, true, 4_000n, 1_500n, false, false, '0xterms', 1n, '0xsigners', 3n, 0n])
  assert.equal(governance?.pause, true)
  const signerChange = normalizeCircleSignerSetChange([2n, 1n, '0xold', '0xnew', 3n, 2n, 5_000n, false, false])
  assert.equal(signerChange?.executeAfter, 5_000n)
})

void test('projects progress, recipient, and strict recovery boundary', () => {
  const projection = projectCirclePhase2C1({ round, nowSeconds: 999n })
  assert.equal(projection.round.progressBps, 6_000n)
  assert.equal(projection.round.remainingFunding, 200n)
  assert.equal(projection.round.recipient, round.recipient)
  assert.equal(projection.recovery.eligibleAt, 1_001n)
  assert.equal(projection.recovery.countdownSeconds, 2n)
  assert.equal(projection.recovery.eligible, false)
})

void test('uses direct approval counts and records proposal lifecycle context', () => {
  const projection = projectCirclePhase2C1({
    round: { ...round, contributed: 500n }, policy: { threshold: 3n, approvalCount: 2n, proposalStatus: 1 }, nowSeconds: 1_900n,
    activity: [
      { id: 'p', source: 'onchain', type: 'PayoutProposed', summary: 'proposal', blockNumber: '10', argsJson: JSON.stringify({ proposalId: '0xproposal', roundId: '2' }) },
      { id: 'a1', source: 'onchain', type: 'PayoutApproved', summary: 'approval', blockNumber: '11', argsJson: JSON.stringify({ proposalId: '0xproposal', signer: round.recipient }) },
      { id: 'a2', source: 'onchain', type: 'PayoutApproved', summary: 'approval', blockNumber: '12', argsJson: JSON.stringify({ proposalId: '0xproposal', signer: '0x00000000000000000000000000000000000000bb' }) },
    ],
  })
  assert.equal(projection.proposal?.approvals, 2n)
  assert.equal(projection.proposal?.approvalsIndexed, 2)
  assert.equal(projection.proposal?.threshold, 3n)
  assert.equal(projection.proposal?.status, 'pending')
  assert.equal(projection.recovery.eligibleAt, 2_000n + 72n * 60n * 60n + 1n)
})

void test('does not fabricate balances or states when reads are unavailable', () => {
  const projection = projectCirclePhase2C1({ activity: [] })
  assert.equal(projection.round.status, 'unknown')
  assert.equal(projection.round.progressBps, undefined)
  assert.equal(projection.recovery.basis, 'unavailable')
  assert.equal(projection.refunds.memberRefundable, undefined)
})

void test('projects governance and signer-set activity without inventing identities', () => {
  const projection = projectCirclePhase2C1({
    activity: [
      { id: 'gp', source: 'onchain', type: 'GovernanceProposalProposed', summary: 'governance', blockNumber: '20', argsJson: JSON.stringify({ proposalId: '0xgov', pause: true, expiresAt: '100' }) },
      { id: 'ga', source: 'onchain', type: 'GovernanceProposalApproved', summary: 'approval', blockNumber: '21', argsJson: JSON.stringify({ proposalId: '0xgov', signer: round.recipient }) },
      { id: 'sp', source: 'onchain', type: 'SignerSetProposed', summary: 'signer set', blockNumber: '22', argsJson: JSON.stringify({ changeId: '0xchange', executeAfter: '200' }) },
      { id: 'sa', source: 'onchain', type: 'SignerSetApproved', summary: 'approval', blockNumber: '23', argsJson: JSON.stringify({ changeId: '0xchange', signer: round.recipient }) },
    ],
  })
  assert.equal(projection.governance.proposal?.pause, true)
  assert.equal(projection.governance.proposal?.approvalsIndexed, 1)
  assert.equal(projection.governance.signerSetChange?.executeAfter, 200n)
  assert.deepEqual(projection.governance.proposal?.approvalSigners, [round.recipient])
})
