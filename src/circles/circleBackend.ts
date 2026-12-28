export interface CircleApiRuntimeEnv { VITE_VESTROS_API_BASE_URL?: string }

export function resolveCircleApiBaseUrl(env: CircleApiRuntimeEnv): string | undefined {
  const value = env.VITE_VESTROS_API_BASE_URL?.trim()
  if (!value) return undefined
  return value.replace(/\/$/, '')
}

export type CircleBackendState = 'configured' | 'unavailable' | 'not-configured'

export function circleBackendState(baseUrl: string | undefined, error?: unknown): CircleBackendState {
  if (!baseUrl) return 'not-configured'
  return error ? 'unavailable' : 'configured'
}
