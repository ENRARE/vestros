import { resolveCircleApiBaseUrl } from './circleBackend.ts'
import type { CircleActivityResponse, CircleSyncStatus } from './circleActivity.ts'
import type { AgreementIssue, FactoryCompatibility, FiveMemberAgreement } from './circleRotation.ts'

export interface CircleApiDraft {
  id: string; ownerAddress: string; name: string; description: string; circleType: string; visibility: string
  memberLimit: number; contributionAmount: string; frequency: string; startDate: string
  contributionDeadlineDays: number; payoutDeadlineDays: number; settlementMode: string; threshold: number
  members: string[]; signers: string[]; status: 'draft' | 'pending'; version: number; createdAt: number; updatedAt: number
}
export interface CircleApiStatus { available: boolean; financialWritesEnabled: boolean; capabilities: { drafts: boolean; invitations: boolean; indexing: boolean; notifications: boolean } }
export interface CircleInvitationCreation { id: string; draftId: string; inviteeAddress: string; proposedRole: string; status: string; draftVersion: number; expiresAt: number; token: string }
export interface CircleAgreementApiResponse {
  draftId: string; version: number; draftVersion: number; currentDraftVersion: number; hash: string; canonicalJson: string
  agreement: FiveMemberAgreement; compatibility: FactoryCompatibility; readiness: CircleAgreementReadinessApi | null
}
export interface CircleAgreementReadinessApi {
  status: 'not_validated' | 'stale' | 'blocked' | 'awaiting_acceptance' | 'ready'; ready: boolean; currentVersion: number | null; agreementHash: string | null
  draftVersion: number; agreementDraftVersion: number | null; allMembersAccepted: boolean; allSignersAccepted: boolean
  participants: Array<{ address: string; roles: string[]; accepted: boolean; acceptedAt: number | null; invitationStatus: string | null }>
  errors: AgreementIssue[]; warnings: AgreementIssue[]
}
export type CircleAgreementValidationRequest = { chainId: number; usdcAddress: string; rotationRecipients?: string[]; signerRoles?: Array<{ address: string; role: string }>; proposalLifetimeSeconds?: number; expectedDraftVersion?: number }
export class CircleBackendUnavailableError extends Error { constructor(message = 'Circle backend is unavailable.') { super(message); this.name = 'CircleBackendUnavailableError' } }

const baseUrl = () => {
  const value: unknown = import.meta.env?.VITE_VESTROS_API_BASE_URL
  return resolveCircleApiBaseUrl({ VITE_VESTROS_API_BASE_URL: typeof value === 'string' ? value : undefined })
}

export async function fetchCircleApi<T>(base: string | undefined, path: string, options?: RequestInit, fetcher: typeof fetch = fetch): Promise<T> {
  if (!base) throw new CircleBackendUnavailableError('Circle backend is not configured for this deployment.')
  const headers = new Headers(options?.headers); headers.set('Accept', 'application/json')
  if (options?.body) headers.set('Content-Type', 'application/json')
  if (typeof window !== 'undefined') { const token = window.localStorage.getItem('vestros_token') ?? window.localStorage.getItem('gh_token'); if (token) headers.set('Authorization', `Bearer ${token}`) }
  let response: Response
  try { response = await fetcher(`${base}${path}`, { ...options, headers }) } catch { throw new CircleBackendUnavailableError() }
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('application/json')) throw new CircleBackendUnavailableError('Circle backend returned a non-JSON response.')
  const body = await response.json() as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? `Circle backend request failed (${response.status}).`)
  return body
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> { return fetchCircleApi(baseUrl(), path, options) }

export const circleApi = {
  authChallenge: (address: string, chainId: number) => apiFetch<{ version: 2; nonce: string; expiresAt: number; domain: string; chainId: number; address: string; purpose: string; message: string }>(`/api/auth/challenge?address=${encodeURIComponent(address)}&chainId=${chainId}&purpose=circle`),
  authVerify: (body: { nonce: string; signature: string; address: string; chainId: number; purpose: string }) => apiFetch<{ token: string; address: string; expiresAt: number }>('/api/auth/verify-v2', { method: 'POST', body: JSON.stringify(body) }),
  authSession: () => apiFetch<{ address: string }>('/api/auth/session'),
  status: () => apiFetch<CircleApiStatus>('/api/circles/backend-status'),
  listDrafts: () => apiFetch<CircleApiDraft[]>('/api/circles/drafts'),
  getDraft: (id: string) => apiFetch<CircleApiDraft>(`/api/circles/drafts/${encodeURIComponent(id)}`),
  createDraft: (draft: unknown, idempotencyKey: string) => apiFetch<CircleApiDraft>('/api/circles/drafts', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(draft) }),
  updateDraft: (id: string, draft: unknown, expectedVersion: number) => apiFetch<CircleApiDraft>(`/api/circles/drafts/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ ...draft as object, expectedVersion }) }),
  deleteDraft: (id: string) => apiFetch<{ ok: boolean }>(`/api/circles/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  previewInvitation: (token: string) => apiFetch<{ invitationId: string; status: string; proposedRole: string; draftVersion: number; expiresAt: number; terms: Record<string, unknown>; walletBinding: string }>(`/api/circles/invitations/${encodeURIComponent(token)}/preview`),
  createInvitation: (draftId: string, body: { inviteeAddress: string; proposedRole: 'member' | 'signer'; idempotencyKey: string }) => apiFetch<CircleInvitationCreation>(`/api/circles/drafts/${encodeURIComponent(draftId)}/invitations`, { method: 'POST', body: JSON.stringify(body) }),
  listInvitations: (draftId: string) => apiFetch<Array<{ id: string; inviteeAddress: string; proposedRole: string; status: string; draftVersion: number; expiresAt: number }>>(`/api/circles/drafts/${encodeURIComponent(draftId)}/invitations`),
  acceptInvitation: (token: string) => apiFetch<{ status: string; draftVersion: number }>(`/api/circles/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST', body: '{}' }),
  declineInvitation: (token: string) => apiFetch<{ status: string }>(`/api/circles/invitations/${encodeURIComponent(token)}/decline`, { method: 'POST', body: '{}' }),
  revokeInvitation: (id: string) => apiFetch<{ status: string }>(`/api/circles/invitations/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: '{}' }),
  updateInvitationRole: (id: string, proposedRole: 'member' | 'signer') => apiFetch<{ status: string; proposedRole: string }>(`/api/circles/invitations/${encodeURIComponent(id)}/role`, { method: 'PATCH', body: JSON.stringify({ proposedRole }) }),
  validateAgreement: (draftId: string, body: CircleAgreementValidationRequest) => apiFetch<CircleAgreementApiResponse>(`/api/circles/drafts/${encodeURIComponent(draftId)}/agreement/validate`, { method: 'POST', body: JSON.stringify(body) }),
  getAgreement: (draftId: string) => apiFetch<CircleAgreementApiResponse>(`/api/circles/drafts/${encodeURIComponent(draftId)}/agreement`),
  getRotationPreview: (draftId: string) => apiFetch<Pick<CircleAgreementApiResponse, 'draftId' | 'version' | 'hash' | 'agreement' | 'compatibility'>>(`/api/circles/drafts/${encodeURIComponent(draftId)}/rotation-preview`),
  getAgreementReadiness: (draftId: string) => apiFetch<CircleAgreementReadinessApi>(`/api/circles/drafts/${encodeURIComponent(draftId)}/readiness`),
  acceptAgreement: (draftId: string, body: { expectedVersion?: number; expectedHash?: string }) => apiFetch<{ draftId: string; agreementVersion: number; agreementHash: string; participantAddress: string; acceptedAt: number }>(`/api/circles/drafts/${encodeURIComponent(draftId)}/agreement/accept`, { method: 'POST', body: JSON.stringify(body) }),
  circleOnchainActivity: (vault: string, params = '') => apiFetch<CircleActivityResponse>(`/api/circles/${encodeURIComponent(vault)}/onchain-events${params}`),
  circleActivity: (vault: string, params = '') => apiFetch<CircleActivityResponse>(`/api/circles/${encodeURIComponent(vault)}/activity${params}`),
  circleSync: (vault: string, chainId: number) => apiFetch<CircleSyncStatus>(`/api/circles/${encodeURIComponent(vault)}/sync?chainId=${chainId}`),
}
