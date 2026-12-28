import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { handleAuth } from './auth'

void test('rejects malformed v2 challenge parameters with structured JSON', async () => {
  const response = await handleAuth(new Request('http://localhost/api/auth/challenge?address=bad&chainId=5042002&purpose=circle'), new URL('http://localhost/api/auth/challenge?address=bad&chainId=5042002&purpose=circle'))
  assert.equal(response?.status, 400)
  assert.equal(response?.headers.get('content-type')?.includes('application/json'), true)
})
