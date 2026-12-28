import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ARC_TESTNET_CHAIN_ID,
  CANONICAL_ARC_USDC,
  assessFactoryCompatibility,
  agreementHash,
  buildAgreementInputFromDraft,
  canonicalAgreementJson,
  validateFiveMemberAgreement,
} from './circleRotation.ts'

const members = [
  '0x0000000000000000000000000000000000000001',
  '0x0000000000000000000000000000000000000002',
  '0x0000000000000000000000000000000000000003',
  '0x0000000000000000000000000000000000000004',
  '0x0000000000000000000000000000000000000005',
]
const base = {
  schemaVersion: 1,
  chainId: ARC_TESTNET_CHAIN_ID,
  usdcAddress: CANONICAL_ARC_USDC,
  creatorAddress: members[0],
  name: 'Five Wallet Isusu',
  description: 'Fixed-round savings proposal',
  members,
  rotationRecipients: [members[2], members[0], members[4], members[1], members[3]],
  contributionAmount: '125.50',
  cadence: 'weekly' as const,
  startAt: 1_700_100_000,
  contributionDeadlineOffsetSeconds: 2 * 24 * 60 * 60,
  payoutDeadlineOffsetSeconds: 5 * 24 * 60 * 60,
  signerRoles: members.slice(0, 3).map((address, index) => ({ address, role: index === 0 ? 'circle-creator' : 'payout-approver' })),
  threshold: 2,
  settlementMode: 'protected' as const,
  proposalLifetimeSeconds: 7 * 24 * 60 * 60,
}

void test('generates five sequential weekly rounds with integer USDC values', () => {
  const result = validateFiveMemberAgreement(base, 1_700_000_000)
  assert.equal(result.ok, true)
  assert.ok(result.agreement)
  assert.equal(result.agreement.rounds.length, 5)
  assert.deepEqual(result.agreement.rounds.map((round) => round.recipient), base.rotationRecipients)
  assert.equal(result.agreement.rounds[0].contributionAmountRaw, '125500000')
  assert.equal(result.agreement.rounds[0].expectedTotalPayoutRaw, '627500000')
  assert.equal(result.agreement.rounds[1].contributionDeadline - result.agreement.rounds[0].contributionDeadline, 604800)
  assert.equal(result.agreement.rounds[4].payoutDeadline, base.startAt + (4 * 604800) + (5 * 86400))
})

void test('uses a fixed 30-day cadence and is independent of browser timezone', () => {
  const result = validateFiveMemberAgreement({ ...base, cadence: 'monthly-30-day', startAt: 1_709_164_800 }, 1_700_000_000)
  assert.equal(result.ok, true)
  assert.ok(result.agreement)
  assert.equal(result.agreement.cadenceSeconds, 2_592_000)
  assert.equal(result.agreement.rounds[1].contributionDeadline - result.agreement.rounds[0].contributionDeadline, 2_592_000)
})

void test('rejects duplicate members, repeated recipients, and recipient set mismatch', () => {
  const duplicateMember = validateFiveMemberAgreement({ ...base, members: [members[0], members[0], ...members.slice(2)] }, 1_700_000_000)
  assert.ok(duplicateMember.errors.some((entry) => entry.code === 'DUPLICATE_MEMBER'))
  const duplicateRecipient = validateFiveMemberAgreement({ ...base, rotationRecipients: [members[0], members[0], members[2], members[3], members[4]] }, 1_700_000_000)
  assert.ok(duplicateRecipient.errors.some((entry) => entry.code === 'DUPLICATE_RECIPIENT'))
  const missingRecipient = validateFiveMemberAgreement({ ...base, rotationRecipients: [members[0], members[1], members[2], members[3], '0x0000000000000000000000000000000000000006'] }, 1_700_000_000)
  assert.ok(missingRecipient.errors.some((entry) => entry.code === 'RECIPIENT_SET_MISMATCH'))
})

void test('rejects invalid amounts, thresholds, overlap, and timestamp overflow', () => {
  assert.ok(validateFiveMemberAgreement({ ...base, contributionAmount: '1.0000001' }, 1_700_000_000).errors.some((entry) => entry.code === 'INVALID_CONTRIBUTION_AMOUNT'))
  assert.ok(validateFiveMemberAgreement({ ...base, threshold: 1 }, 1_700_000_000).errors.some((entry) => entry.code === 'INVALID_THRESHOLD'))
  assert.ok(validateFiveMemberAgreement({ ...base, contributionDeadlineOffsetSeconds: 6 * 86400, payoutDeadlineOffsetSeconds: 14 * 86400 }, 1_700_000_000).errors.some((entry) => entry.code === 'OVERLAPPING_ROUND_DEADLINES'))
  assert.ok(validateFiveMemberAgreement({ ...base, startAt: Number.MAX_SAFE_INTEGER }, 1_700_000_000).errors.some((entry) => entry.code === 'TIMESTAMP_OVERFLOW'))
})

void test('canonical hashes are stable for casing and change with order or signer role', () => {
  const first = validateFiveMemberAgreement(base, 1_700_000_000)
  const equivalent = validateFiveMemberAgreement({ ...base, members: members.map((value) => value.toUpperCase()), rotationRecipients: base.rotationRecipients.map((value) => value.toUpperCase()) }, 1_700_000_000)
  assert.equal(first.ok, true)
  assert.equal(equivalent.ok, true)
  assert.equal(first.hash, equivalent.hash)
  assert.equal(first.hash, agreementHash(canonicalAgreementJson(first.agreement!)))
  const reordered = validateFiveMemberAgreement({ ...base, rotationRecipients: [members[0], members[2], members[4], members[1], members[3]] }, 1_700_000_000)
  const changedRole = validateFiveMemberAgreement({ ...base, signerRoles: base.signerRoles.map((entry, index) => index === 0 ? { ...entry, role: 'backup-approver' } : entry) }, 1_700_000_000)
  assert.notEqual(first.hash, reordered.hash)
  assert.notEqual(first.hash, changedRole.hash)
})

void test('factory compatibility maps five rounds and computes the Solidity terms hash', () => {
  const result = validateFiveMemberAgreement(base, 1_700_000_000)
  assert.equal(result.ok, true)
  const compatibility = assessFactoryCompatibility(result.agreement!, 1_700_000_000)
  assert.equal(compatibility.ok, true)
  assert.equal(compatibility.config?.roundCount, 5)
  assert.deepEqual(compatibility.config?.roundRecipients, base.rotationRecipients.map((value) => value.toLowerCase()))
  assert.equal(compatibility.config?.roundPayoutsRaw[0], '627500000')
  assert.match(compatibility.config?.termsHash ?? '', /^0x[0-9a-f]{64}$/)
  assert.ok(compatibility.warnings.some((entry) => entry.code === 'EXPLICIT_TIMESTAMP_ONLY'))
})

void test('factory compatibility reports chain, USDC, and one-year deadline blockers', () => {
  const result = validateFiveMemberAgreement({ ...base, chainId: 1, usdcAddress: members[0] }, 1_700_000_000)
  assert.equal(result.ok, true)
  const compatibility = assessFactoryCompatibility(result.agreement!, 1_700_000_000)
  assert.equal(compatibility.ok, false)
  assert.ok(compatibility.errors.some((entry) => entry.code === 'UNSUPPORTED_CHAIN'))
  assert.ok(compatibility.errors.some((entry) => entry.code === 'UNSUPPORTED_USDC'))
  const late = validateFiveMemberAgreement({ ...base, startAt: 1_800_000_000 }, 1_700_000_000)
  assert.equal(late.ok, true)
  const lateCompatibility = assessFactoryCompatibility(late.agreement!, 1_700_000_000)
  assert.ok(lateCompatibility.errors.some((entry) => entry.code === 'DEADLINE_EXCEEDS_FACTORY_WINDOW'))
})

void test('draft adapter converts monthly dates to explicit UTC 30-day agreement input', () => {
  const input = buildAgreementInputFromDraft({
    creatorAddress: members[0], name: 'Draft', description: '', members, contributionAmount: '10', frequency: 'monthly', startDate: '2030-01-01',
    contributionDeadlineDays: 7, payoutDeadlineDays: 14, signers: members.slice(0, 3), threshold: 2, settlementMode: 'protected',
  }, { chainId: ARC_TESTNET_CHAIN_ID, usdcAddress: CANONICAL_ARC_USDC })
  assert.equal(input.cadence, 'monthly-30-day')
  assert.equal(input.startAt, Math.floor(Date.parse('2030-01-01T00:00:00.000Z') / 1000))
  assert.equal(input.rotationRecipients[0], members[0])
})
