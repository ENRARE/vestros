import { isAddress } from 'viem'
import { db } from '../db'
import { requireAuth } from '../auth'
import { limitRead, tooManyRequests } from '../rate-limit'
import { queryCircleOnchainActivity, queryCircleSyncStatus, queryPrivateCircleActivity } from '../circleActivity.ts'

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const matchPath = (pathname: string) => pathname.match(/^\/api\/circles\/([^/]+)\/(activity|onchain-events|sync)$/)

export interface CircleActivityRouteOptions { database?: import('bun:sqlite').Database }

export function handleCircleActivity(req: Request, url: URL, options: CircleActivityRouteOptions = {}): Response | null {
  const match = matchPath(url.pathname)
  if (!match) return null
  if (req.method !== 'GET') return json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405)
  const vault = decodeURIComponent(match[1])
  if (!isAddress(vault)) return json({ error: 'Invalid Circle vault address.', code: 'INVALID_ADDRESS' }, 400)
  const chainId = Number(url.searchParams.get('chainId') ?? '5042002')
  if (![5042002, 5042].includes(chainId)) return json({ error: 'Unsupported Arc chain.', code: 'UNSUPPORTED_CHAIN' }, 400)
  const database = options.database ?? db
  const session = requireAuth(req)
  if (session) { const rl = limitRead(session.address); if (!rl.allowed) return tooManyRequests(rl.retryAfter) }
  if (match[2] === 'sync') return json(queryCircleSyncStatus(database, chainId, vault))
  const limit = Number(url.searchParams.get('limit') ?? '50')
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) return json({ error: 'limit must be between 1 and 100', code: 'INVALID_LIMIT' }, 400)
  const cursor = url.searchParams.get('cursor') ?? undefined
  const cursorParts = cursor?.match(/^(\d+):(\d+)$/)
  if (cursor && !cursorParts) return json({ error: 'cursor must be block:logIndex', code: 'INVALID_CURSOR' }, 400)
  const onchain = queryCircleOnchainActivity(database, { chainId, vaultAddress: vault, limit, cursorBlock: cursorParts?.[1], cursorLogIndex: cursorParts ? Number(cursorParts[2]) : undefined, eventName: url.searchParams.get('eventType') ?? undefined })
  if (match[2] === 'onchain-events') return json(onchain)
  const draftId = url.searchParams.get('draftId')
  if (!draftId) return json({ ...onchain, records: onchain.records.map(record => ({ ...record, source: 'onchain' })) })
  if (!session) return json({ error: 'Authentication required for private Circle activity.', code: 'UNAUTHORIZED' }, 401)
  if (!queryPrivateCircleActivity(database, draftId, session.address)) return json({ error: 'Not authorized for this Circle draft.', code: 'FORBIDDEN' }, 403)
  const offchain = queryPrivateCircleActivity(database, draftId, session.address)
  return json({ ...onchain, records: [...onchain.records, ...offchain].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0)), sources: ['onchain', 'offchain'] })
}
