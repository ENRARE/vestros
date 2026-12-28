import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveCircleFactoryConfig, type CircleConfigEnv } from './circleConfig.ts'

const baseEnv: CircleConfigEnv = {
  testnetFactory: '',
  mainnetFactory: '',
  financialFlag: '',
}

void test('uses the network-specific factory address only when it is a valid address', () => {
  const result = resolveCircleFactoryConfig({
    ...baseEnv,
    testnetFactory: '0x0000000000000000000000000000000000000001',
  }, 'testnet')

  assert.equal(result.factoryAddress, '0x0000000000000000000000000000000000000001')
  assert.equal(result.readsEnabled, true)
  assert.equal(result.financialWritesEnabled, false)
})

void test('rejects malformed or missing factory configuration without enabling writes', () => {
  const result = resolveCircleFactoryConfig({
    ...baseEnv,
    testnetFactory: 'not-an-address',
    financialFlag: 'true',
  }, 'testnet')

  assert.equal(result.factoryAddress, undefined)
  assert.equal(result.readsEnabled, false)
  assert.equal(result.financialWritesEnabled, false)
  assert.match(result.message, /factory/i)
})

void test('mainnet configuration is independent from the testnet address', () => {
  const result = resolveCircleFactoryConfig({
    ...baseEnv,
    testnetFactory: '0x0000000000000000000000000000000000000001',
    mainnetFactory: '0x0000000000000000000000000000000000000002',
  }, 'mainnet')

  assert.equal(result.factoryAddress, '0x0000000000000000000000000000000000000002')
})

void test('distinguishes an explicitly versioned experimental V2 factory without enabling writes', () => {
  const result = resolveCircleFactoryConfig({
    ...baseEnv,
    testnetV2Factory: '0x0000000000000000000000000000000000000003',
    v2ReleaseVersion: '2d-experimental.1',
  }, 'testnet')

  assert.equal(result.factoryVariant, 'experimental-v2')
  assert.equal(result.factoryAddress, '0x0000000000000000000000000000000000000003')
  assert.equal(result.factoryAbiCompatible, true)
  assert.equal(result.readsEnabled, true)
  assert.equal(result.financialWritesEnabled, false)
  assert.equal(result.deploymentAuthorization, 'unverified')
})

void test('blocks unknown V2 versions and ambiguous V1/V2 configuration', () => {
  const unsupported = resolveCircleFactoryConfig({ ...baseEnv, testnetV2Factory: '0x0000000000000000000000000000000000000003', v2ReleaseVersion: '2d-experimental.99' }, 'testnet')
  assert.equal(unsupported.factoryVariant, 'unsupported')
  assert.equal(unsupported.readsEnabled, false)
  assert.match(unsupported.message, /unsupported|missing release manifest/i)

  const ambiguous = resolveCircleFactoryConfig({ ...baseEnv, testnetFactory: '0x0000000000000000000000000000000000000001', testnetV2Factory: '0x0000000000000000000000000000000000000003', v2ReleaseVersion: '2d-experimental.1' }, 'testnet')
  assert.equal(ambiguous.factoryVariant, 'unsupported')
  assert.equal(ambiguous.factoryAddress, undefined)
  assert.equal(ambiguous.readsEnabled, false)
  assert.match(ambiguous.message, /both legacy V1 and experimental V2/i)
})
