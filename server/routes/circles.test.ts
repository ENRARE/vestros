import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { issueToken } from '../auth'
import { handleCircles } from './circles'

const input = {
  name: 'Friday Circle', description: '', circleType: 'rotating', visibility: 'invite-only', memberLimit: 3,
  contributionAmount: '100', frequency: 'monthly', startDate: '2030-01-01', contributionDeadlineDays: 7,
  payoutDeadlineDays: 14, settlementMode: 'protected', threshold: 2,
  members: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
  signers: ['0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002', '0x0000000000000000000000000000000000000003'],
}
const request = (method: string, path: string, token?: string, body?: unknown) => new Request(`http://localhost${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })

void test('requires authentication and reports disabled financial capability', async () => {
  const unauthorized = await handleCircles(request('GET', '/api/circles/drafts'), new URL('http://localhost/api/circles/drafts'))
  assert.equal(unauthorized?.status, 401)
  const status = await handleCircles(request('GET', '/api/circles/backend-status'), new URL('http://localhost/api/circles/backend-status'))
  assert.equal((await status?.json() as { financialWritesEnabled: boolean }).financialWritesEnabled, false)
  const financial = await handleCircles(request('POST', '/api/circles/financial', issueToken('0x00000000000000000000000000000000000000aa'), {}), new URL('http://localhost/api/circles/financial'))
  assert.equal(financial?.status, 403)
})

void test('creates, reads, updates, and deletes only through the authenticated owner', async () => {
  const token = issueToken('0x00000000000000000000000000000000000000aa')
  const createdResponse = await handleCircles(request('POST', '/api/circles/drafts', token, { ...input, idempotencyKey: 'route-test' }), new URL('http://localhost/api/circles/drafts'))
  assert.equal(createdResponse?.status, 201)
  const created = await createdResponse?.json() as { id: string; version: number }
  const other = await handleCircles(request('GET', `/api/circles/drafts/${created.id}`, issueToken('0x00000000000000000000000000000000000000bb')), new URL(`http://localhost/api/circles/drafts/${created.id}`))
  assert.equal(other?.status, 404)
  const repeated = await handleCircles(request('POST', '/api/circles/drafts', token, { ...input, idempotencyKey: 'route-test' }), new URL('http://localhost/api/circles/drafts'))
  assert.equal((await repeated?.json() as { id: string }).id, created.id)
  const updated = await handleCircles(request('PUT', `/api/circles/drafts/${created.id}`, token, { ...input, name: 'Updated', expectedVersion: created.version }), new URL(`http://localhost/api/circles/drafts/${created.id}`))
  assert.equal(updated?.status, 200)
  const deleted = await handleCircles(request('DELETE', `/api/circles/drafts/${created.id}`, token), new URL(`http://localhost/api/circles/drafts/${created.id}`))
  assert.equal(deleted?.status, 200)
})
