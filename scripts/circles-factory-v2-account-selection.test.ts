import assert from 'node:assert/strict'
import test from 'node:test'
import { selectFixtureAccounts } from './circles-factory-v2-anvil-e2e.ts'

const accounts = Array.from({ length: 6 }, (_, index) => `0x${String(index + 1).padStart(40, '0')}` as `0x${string}`)

test('native fixture selects five members plus the untouched sixth account', () => {
  assert.deepEqual(selectFixtureAccounts(accounts, 'native'), accounts)
})

test('native fixture rejects a five-account Anvil before account-dependent RPC calls', () => {
  assert.throws(
    () => selectFixtureAccounts(accounts.slice(0, 5), 'native'),
    /at least 6 test accounts; found 5/,
  )
})

test('mock fixture keeps the original five-account actor set', () => {
  assert.deepEqual(selectFixtureAccounts(accounts, 'mock'), accounts.slice(0, 5))
})
