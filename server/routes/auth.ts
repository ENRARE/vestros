import { generateNonce, buildSignMessage, verifySignature, issueToken, requireAuth, generateVestrosChallenge, verifyVestrosSignature, isVestrosChainAllowed } from '../auth'
import { clientIp, limitNonce, limitVerify, limitVestrosChallenge, limitVestrosVerify, tooManyRequests } from '../rate-limit'
import { isAddress } from 'viem'

export async function handleAuth(req: Request, url: URL): Promise<Response | null> {
  if (req.method === 'GET' && url.pathname === '/api/auth/challenge') {
    const rl = limitVestrosChallenge(clientIp(req)); if (!rl.allowed) return tooManyRequests(rl.retryAfter)
    const address = url.searchParams.get('address') ?? ''; const chainId = Number(url.searchParams.get('chainId')); const purpose = url.searchParams.get('purpose') ?? ''
    if (!isAddress(address) || !Number.isInteger(chainId) || !isVestrosChainAllowed(chainId) || !/^[a-z0-9_-]{1,32}$/i.test(purpose)) return Response.json({ error: 'Invalid challenge parameters', code: 'INVALID_CHALLENGE' }, { status: 400 })
    return Response.json(generateVestrosChallenge(address, chainId, purpose))
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/verify-v2') {
    const rl = limitVestrosVerify(clientIp(req)); if (!rl.allowed) return tooManyRequests(rl.retryAfter)
    let body: { nonce?: string; signature?: string; address?: string; chainId?: number; purpose?: string }
    try { body = await req.json() as typeof body } catch { return Response.json({ error: 'Invalid JSON', code: 'INVALID_JSON' }, { status: 400 }) }
    if (!body.nonce || !body.signature || !body.address || !Number.isInteger(body.chainId) || !isVestrosChainAllowed(body.chainId) || !body.purpose || !isAddress(body.address)) return Response.json({ error: 'Missing or invalid fields', code: 'INVALID_AUTH_REQUEST' }, { status: 400 })
    const valid = await verifyVestrosSignature(body.nonce, body.signature as `0x${string}`, body.address, body.chainId, body.purpose)
    if (!valid) return Response.json({ error: 'Invalid signature or expired challenge', code: 'INVALID_SIGNATURE' }, { status: 401 })
    return Response.json({ token: issueToken(body.address), address: body.address.toLowerCase(), expiresAt: Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60 })
  }

  // Validate the opaque bearer token without asking the wallet to sign again.
  if (req.method === 'GET' && url.pathname === '/api/auth/session') {
    const session = requireAuth(req)
    if (!session) return Response.json({ error: 'Session expired' }, { status: 401 })
    return Response.json({ address: session.address })
  }

  // GET /api/auth/nonce?address=0x...
  if (req.method === 'GET' && url.pathname === '/api/auth/nonce') {
    const ip = clientIp(req)
    const rl = limitNonce(ip)
    if (!rl.allowed) return tooManyRequests(rl.retryAfter)

    const address = url.searchParams.get('address')
    if (!address?.startsWith('0x') || address.length !== 42) {
      return Response.json({ error: 'Invalid address' }, { status: 400 })
    }
    const { nonce, expiresAt } = generateNonce(address)
    const message = buildSignMessage(nonce, address, expiresAt)
    return Response.json({ nonce, expiresAt, message })
  }

  // POST /api/auth/verify
  if (req.method === 'POST' && url.pathname === '/api/auth/verify') {
    const ip = clientIp(req)
    const rl = limitVerify(ip)
    if (!rl.allowed) return tooManyRequests(rl.retryAfter)

    const body = await req.json() as { nonce?: string; signature?: string; address?: string }
    const { nonce, signature, address } = body
    if (!nonce || !signature || !address) {
      return Response.json({ error: 'Missing fields' }, { status: 400 })
    }
    const ok = await verifySignature(nonce, signature as `0x${string}`, address)
    if (!ok) return Response.json({ error: 'Invalid signature' }, { status: 401 })
    const token = issueToken(address)
    return Response.json({ token, address: address.toLowerCase() })
  }

  return null
}
