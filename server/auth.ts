// auth.ts — Wallet-signature auth for GrantHub
import { db } from './db'
import { verifyMessage } from 'viem'
import crypto from 'node:crypto'

const TOKEN_TTL_MS  = 7 * 24 * 60 * 60 * 1000 // 7 days
const NONCE_TTL_MS  = 5 * 60 * 1000             // 5 minutes
const VESTROS_NONCE_TTL_MS = 5 * 60 * 1000

export interface VestrosChallenge {
  version: 2
  nonce: string
  expiresAt: number
  domain: string
  chainId: number
  address: string
  purpose: string
  message: string
}

export function generateNonce(address: string): { nonce: string; expiresAt: number; message: string } {
  const nonce     = crypto.randomBytes(16).toString('hex')
  const expiresAt = Math.floor((Date.now() + NONCE_TTL_MS) / 1000)
  db.prepare(`INSERT OR REPLACE INTO auth_nonces (nonce, address, expires_at) VALUES (?,?,?)`)
    .run(nonce, address.toLowerCase(), expiresAt)
  return { nonce, expiresAt, message: buildSignMessage(nonce, address, expiresAt) }
}

export function buildSignMessage(nonce: string, address: string, expiresAt: number): string {
  return `Sign in to GrantHub\n\nAddress: ${address.toLowerCase()}\nNonce: ${nonce}\nExpires: ${new Date(expiresAt * 1000).toISOString()}`
}

function vestrosDomain(): string { return process.env.VESTROS_API_ORIGIN ?? 'localhost:3001' }
export function isVestrosChainAllowed(chainId: number): boolean {
  const configured = (process.env.VESTROS_AUTH_CHAIN_IDS ?? '5042002,5042').split(',').map((value) => Number(value.trim())).filter(Number.isInteger)
  return configured.includes(chainId)
}

export function buildVestrosSignMessage(nonce: string, address: string, expiresAt: number, domain: string, chainId: number, purpose: string): string {
  return `Sign in to Vestros\n\nDomain: ${domain}\nAddress: ${address.toLowerCase()}\nChain ID: ${chainId}\nPurpose: ${purpose}\nNonce: ${nonce}\nExpires: ${new Date(expiresAt * 1000).toISOString()}`
}

export function generateVestrosChallenge(address: string, chainId: number, purpose: string): VestrosChallenge {
  const nonce = crypto.randomBytes(24).toString('hex')
  const expiresAt = Math.floor((Date.now() + VESTROS_NONCE_TTL_MS) / 1000)
  const domain = vestrosDomain()
  const normalized = address.toLowerCase()
  db.prepare(`INSERT INTO auth_challenges (nonce,address,chain_id,purpose,domain,expires_at,created_at) VALUES (?,?,?,?,?,?,unixepoch())`).run(nonce, normalized, chainId, purpose, domain, expiresAt)
  return { version: 2, nonce, expiresAt, domain, chainId, address: normalized, purpose, message: buildVestrosSignMessage(nonce, normalized, expiresAt, domain, chainId, purpose) }
}

export async function verifyVestrosSignature(nonce: string, signature: `0x${string}`, address: string, chainId: number, purpose: string): Promise<boolean> {
  const row = db.prepare<{ address: string; chain_id: number; purpose: string; domain: string; expires_at: number }, string>(`SELECT address,chain_id,purpose,domain,expires_at FROM auth_challenges WHERE nonce = ?`).get(nonce)
  if (!row || row.address !== address.toLowerCase() || row.chain_id !== chainId || row.purpose !== purpose || row.expires_at < Math.floor(Date.now() / 1000)) return false
  db.prepare(`DELETE FROM auth_challenges WHERE nonce = ?`).run(nonce)
  try { return await verifyMessage({ address: address as `0x${string}`, message: buildVestrosSignMessage(nonce, address, row.expires_at, row.domain, chainId, purpose), signature }) } catch { return false }
}

export async function verifySignature(
  nonce: string,
  signature: `0x${string}`,
  address: string,
): Promise<boolean> {
  const row = db.prepare<{ address: string; expires_at: number }, string>(
    `SELECT address, expires_at FROM auth_nonces WHERE nonce = ?`,
  ).get(nonce)

  if (!row) return false
  if (row.address !== address.toLowerCase()) return false
  if (row.expires_at < Math.floor(Date.now() / 1000)) return false

  // Single-use nonce
  db.prepare(`DELETE FROM auth_nonces WHERE nonce = ?`).run(nonce)

  const message = buildSignMessage(nonce, address, row.expires_at)
  try {
    return await verifyMessage({ address: address as `0x${string}`, message, signature })
  } catch {
    return false
  }
}

export function issueToken(address: string): string {
  const token     = crypto.randomBytes(32).toString('hex')
  const expiresAt = Math.floor((Date.now() + TOKEN_TTL_MS) / 1000)
  db.prepare(`INSERT INTO auth_tokens (token, address, expires_at) VALUES (?,?,?)`)
    .run(token, address.toLowerCase(), expiresAt)
  return token
}

export function requireAuth(req: Request): { address: string } | null {
  const header = req.headers.get('authorization')
  const token  = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return null
  const now = Math.floor(Date.now() / 1000)
  const row = db.prepare<{ address: string }, [string, number]>(
    `SELECT address FROM auth_tokens WHERE token = ? AND expires_at > ?`,
  ).get(token, now)
  return row ? { address: row.address } : null
}
