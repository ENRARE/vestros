import assert from 'node:assert/strict'
import test from 'node:test'
import { assessFactoryCompatibility, validateFiveMemberAgreement, type FactoryCompatibility, type FiveMemberAgreement } from './circleRotation.ts'
import { buildCircleActivationPreflight, type CirclePreflightInput, type CirclePreflightReadiness } from './circlePreflight.ts'

const wallets = ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003', '0x0000000000000000000000000000000000000004', '0x0000000000000000000000000000000000000005']
const now = Math.floor(Date.now() / 1000)
const validation = validateFiveMemberAgreement({
  chainId: 5_042_002,
  usdcAddress: '0x3600000000000000000000000000000000000000',
  creatorAddress: wallets[0],
  name: 'QA Isusu',
  description: 'Read-only preflight fixture',
  members: wallets,
  rotationRecipients: wallets,
  contributionAmount: '25',
  cadence: 'weekly',
  startAt: now + 86_400,
  contributionDeadlineOffsetSeconds: 86_400,
  payoutDeadlineOffsetSeconds: 172_800,
  signerRoles: wallets.slice(0, 3).map((address) => ({ address, role: 'payout-approver' })),
  threshold: 2,
  settlementMode: 'protected',
}, now)
assert.equal(validation.ok, true)
const agreement = validation.agreement as FiveMemberAgreement
const compatibility = assessFactoryCompatibility(agreement, now)
const readiness: CirclePreflightReadiness = { status: 'ready', ready: true, currentVersion: 1, agreementDraftVersion: 1, allMembersAccepted: true, allSignersAccepted: true, errors: [], warnings: [] }

const input = (overrides: Partial<CirclePreflightInput> = {}): CirclePreflightInput => ({
  agreement,
  agreementHash: validation.hash ?? null,
  compatibility,
  readiness,
  currentDraftVersion: 1,
  runtime: { chainId: 5_042_002, usdcAddress: '0x3600000000000000000000000000000000000000', factoryConfigured: true, currentVaultVerified: false, independentAuditApproved: false, financialWritesEnabled: false },
  ...overrides,
})

void test('keeps the normal draft preflight blocked by policy and unverified deployment state', () => {
  const result = buildCircleActivationPreflight(input())
  assert.equal(result.activatable, false)
  assert.equal(result.overallStatus, 'blocked')
  assert.equal(result.findings.find((entry) => entry.code === 'HASH_SEPARATION')?.status, 'passed')
  assert.equal(result.findings.find((entry) => entry.code === 'CURRENT_VAULT')?.status, 'unverified')
  assert.equal(result.findings.find((entry) => entry.code === 'FINANCIAL_POLICY')?.status, 'blocked')
})

void test('blocks wrong chain, canonical USDC mismatch, and duplicate recipients', () => {
  const invalid = { ...agreement, chainId: 1, usdcAddress: '0x0000000000000000000000000000000000000006', rotationRecipients: [wallets[0], wallets[0], wallets[2], wallets[3], wallets[4]] } as FiveMemberAgreement
  const result = buildCircleActivationPreflight(input({ agreement: invalid }))
  assert.equal(result.findings.find((entry) => entry.code === 'CHAIN_MISMATCH')?.status, 'blocked')
  assert.equal(result.findings.find((entry) => entry.code === 'USDC_MISMATCH')?.status, 'blocked')
  assert.equal(result.findings.find((entry) => entry.code === 'RECIPIENT_SET')?.status, 'blocked')
})

void test('blocks stale and incomplete acceptance snapshots', () => {
  const stale = { ...readiness, status: 'stale' as const, ready: false, agreementDraftVersion: 0 }
  const result = buildCircleActivationPreflight(input({ readiness: stale }))
  assert.equal(result.findings.find((entry) => entry.code === 'ACCEPTANCE_STALE')?.status, 'blocked')
})

void test('marks unavailable agreement, compatibility, readiness, and factory configuration as unverified', () => {
  const result = buildCircleActivationPreflight(input({ agreement: null, compatibility: null, readiness: null, agreementHash: null, runtime: { ...input().runtime, factoryConfigured: false } }))
  assert.equal(result.overallStatus, 'blocked')
  assert.equal(result.findings.find((entry) => entry.code === 'FACTORY_COMPATIBILITY_UNAVAILABLE')?.status, 'unverified')
  assert.equal(result.findings.find((entry) => entry.code === 'ACCEPTANCE_UNAVAILABLE')?.status, 'unverified')
  assert.equal(result.findings.find((entry) => entry.code === 'FACTORY_CONFIGURATION')?.status, 'unverified')
})

void test('does not silently turn factory errors into warnings', () => {
  const broken: FactoryCompatibility = { ...compatibility, ok: false, errors: [{ code: 'DEADLINE_NOT_FUTURE', message: 'deadline is not future', severity: 'error' }] }
  const result = buildCircleActivationPreflight(input({ compatibility: broken }))
  assert.equal(result.findings.find((entry) => entry.code === 'FACTORY_DEADLINE_NOT_FUTURE')?.status, 'blocked')
})

void test('distinguishes approved experimental V2 while keeping activation and financial writes blocked', () => {
  const result = buildCircleActivationPreflight(input({ runtime: { ...input().runtime, factoryVariant: 'experimental-v2', releaseManifestVersion: '2d-experimental.1', factoryAbiCompatible: true, deploymentAuthorization: 'unverified' } }))
  assert.equal(result.findings.find((entry) => entry.code === 'FACTORY_VARIANT')?.status, 'passed')
  assert.equal(result.findings.find((entry) => entry.code === 'V2_RELEASE_MANIFEST')?.status, 'passed')
  assert.equal(result.findings.find((entry) => entry.code === 'DEPLOYMENT_AUTHORIZATION')?.status, 'unverified')
  assert.equal(result.findings.find((entry) => entry.code === 'FINANCIAL_POLICY')?.status, 'blocked')
  assert.equal(result.activatable, false)
})

void test('blocks unsupported V2 versions and ABI mismatches before deployment review', () => {
  const result = buildCircleActivationPreflight(input({ runtime: { ...input().runtime, factoryVariant: 'experimental-v2', releaseManifestVersion: '2d-experimental.99', factoryAbiCompatible: false } }))
  assert.equal(result.findings.find((entry) => entry.code === 'V2_RELEASE_MANIFEST')?.status, 'blocked')
  assert.equal(result.findings.find((entry) => entry.code === 'FACTORY_ABI')?.status, 'blocked')
  assert.equal(result.activatable, false)
})
