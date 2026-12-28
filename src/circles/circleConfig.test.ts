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
