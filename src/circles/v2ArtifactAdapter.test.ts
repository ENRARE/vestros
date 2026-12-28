import assert from 'node:assert/strict'
import test from 'node:test'
import { getApprovedV2ArtifactAdapter, validateV2ReleaseArtifacts, type V2InitCodeInput } from './v2ArtifactAdapter.ts'
import type { FactoryConfigPreview } from './circleRotation.ts'

const wallets = [1, 2, 3, 4, 5].map((value) => `0x${value.toString(16).padStart(40, '0')}`)
const config: FactoryConfigPreview = {
  creator: wallets[0] as `0x${string}`,
  members: wallets as `0x${string}`[],
  signers: wallets.slice(0, 3) as `0x${string}`[],
  threshold: 2,
  settlementMode: 1,
  contributionAmountRaw: '25000000',
  roundContributionDeadlines: [1000, 2000, 3000, 4000, 5000],
  roundPayoutDeadlines: [1100, 2100, 3100, 4100, 5100],
  roundCount: 5,
  roundRecipients: wallets as `0x${string}`[],
  roundPayoutsRaw: ['125000000', '125000000', '125000000', '125000000', '125000000'],
  proposalLifetimeSeconds: 86_400,
  termsHash: `0x${'11'.repeat(32)}`,
}
const usdc = '0x3600000000000000000000000000000000000000' as const

void test('loads the pinned experimental release and encodes deterministic V2 payloads', () => {
  const adapter = getApprovedV2ArtifactAdapter()
  const input: V2InitCodeInput = { config, circleId: 0n, chainId: 5_042_002, usdcAddress: usdc }
  const first = adapter.encodeVaultInitCode(input)
  const second = adapter.encodeVaultInitCode(input)
  assert.equal(first, second)
  assert.ok(first.startsWith(adapter.vaultCreationCode))
  const calldata = adapter.encodeCreateCircleCalldata(input)
  assert.ok(calldata.startsWith('0x'))
  assert.equal((adapter.factoryAbi as readonly { name?: string }[]).some((entry) => entry.name === 'createCircle'), true)
})
void test('rejects unknown or production-approved manifests', () => {
  const unknown = validateV2ReleaseArtifacts({ manifest: { manifestVersion: '2d-experimental.2' } })
  assert.equal(unknown.ok, false)
  assert.ok(unknown.errors.some((entry) => entry.includes('unknown V2 release manifest version')))
  const production = validateV2ReleaseArtifacts({ manifest: { manifestVersion: '2d-experimental.1', status: 'production', productionApproved: true } })
  assert.equal(production.ok, false)
  assert.ok(production.errors.some((entry) => entry.includes('production approved')))
})

void test('rejects modified and truncated artifacts by exact length and hash', () => {
  const adapter = getApprovedV2ArtifactAdapter()
  const modified = `${adapter.vaultCreationCode.slice(0, -2)}00`
  const result = validateV2ReleaseArtifacts({ vaultArtifact: { bytecode: { object: modified }, deployedBytecode: { object: adapter.vaultCreationCode } } })
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((entry) => entry.includes('CircleVault creation hash mismatch')))
  assert.ok(result.errors.some((entry) => entry.includes('CircleVault runtime hash mismatch')))
  const validInput: V2InitCodeInput = { config, circleId: 0n, chainId: 5_042_002, usdcAddress: usdc }
  const truncated = adapter.encodeVaultInitCode(validInput).slice(0, -2) as `0x${string}`
  assert.throws(() => adapter.validateVaultInitCode(validInput, truncated), /complete initcode/)
})

void test('rejects wrong chain, wrong USDC, malformed config, and financial manifest policy', () => {
  const adapter = getApprovedV2ArtifactAdapter()
  assert.throws(() => adapter.encodeVaultInitCode({ config, circleId: 0n, chainId: 1, usdcAddress: usdc }), /Unsupported V2 chain ID/)
  assert.throws(() => adapter.encodeVaultInitCode({ config, circleId: 0n, chainId: 5_042_002, usdcAddress: wallets[0] as `0x${string}` }), /canonical Arc USDC/)
  assert.throws(() => adapter.encodeVaultInitCode({ config: { ...config, roundCount: 4 } as unknown as FactoryConfigPreview, circleId: 0n, chainId: 5_042_002, usdcAddress: usdc }), /round arrays/)
  const financial = validateV2ReleaseArtifacts({ manifest: { manifestVersion: '2d-experimental.1', status: 'experimental-local-only', productionApproved: false, deployment: { publicDeployment: true, financialWritesEnabled: true } } })
  assert.equal(financial.ok, false)
  assert.ok(financial.errors.some((entry) => entry.includes('forbidden public or financial operation')))
})
