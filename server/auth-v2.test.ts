import assert from 'node:assert/strict'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { test } from 'bun:test'
import { buildVestrosSignMessage, generateVestrosChallenge, verifyVestrosSignature, isVestrosChainAllowed } from './auth'

const account = privateKeyToAccount(generatePrivateKey())

void test('builds a domain and chain-bound challenge', () => {
  const challenge = generateVestrosChallenge(account.address, 5042002, 'circle')
  assert.equal(challenge.domain.length > 0, true)
  assert.equal(challenge.chainId, 5042002)
  assert.match(challenge.message, /Vestros/)
  assert.match(challenge.message, /Chain ID: 5042002/)
})

void test('only allows configured Arc authentication chains', () => {
  assert.equal(isVestrosChainAllowed(5042002), true)
  assert.equal(isVestrosChainAllowed(1), false)
})

void test('verifies once and rejects replay or context mismatch', async () => {
  const challenge = generateVestrosChallenge(account.address, 5042002, 'circle')
  const signature = await account.signMessage({ message: challenge.message })
  assert.equal(await verifyVestrosSignature(challenge.nonce, signature, account.address, 5042002, 'circle'), true)
  assert.equal(await verifyVestrosSignature(challenge.nonce, signature, account.address, 5042002, 'circle'), false)
  const other = generateVestrosChallenge(account.address, 5042002, 'circle')
  const otherSignature = await account.signMessage({ message: buildVestrosSignMessage(other.nonce, account.address, other.expiresAt, other.domain, 5042002, 'circle') })
  assert.equal(await verifyVestrosSignature(other.nonce, otherSignature, account.address, 5042001, 'circle'), false)
})
