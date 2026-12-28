import assert from 'node:assert/strict'
import test from 'node:test'
import { circleBackendState, resolveCircleApiBaseUrl } from './circleBackend.ts'
import { CircleBackendUnavailableError, fetchCircleApi } from './circleApi.ts'

void test('requires explicit API configuration', () => {
  assert.equal(resolveCircleApiBaseUrl({}), undefined)
  assert.equal(resolveCircleApiBaseUrl({ VITE_VESTROS_API_BASE_URL: 'https://api.example.com/' }), 'https://api.example.com')
  assert.equal(circleBackendState(undefined), 'not-configured')
  assert.equal(circleBackendState('https://api.example.com', new Error('offline')), 'unavailable')
})

void test('rejects static SPA HTML fallback responses as backend failures', async () => {
  const response = new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } })
  await assert.rejects(() => fetchCircleApi('https://app.example.com', '/api/circles/backend-status', undefined, () => Promise.resolve(response)), CircleBackendUnavailableError)
})
