import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useChainId, useSignMessage } from 'wagmi'
import { circleApi } from '@/circles/circleApi'

const TOKEN_KEY = 'vestros_token'
const ADDRESS_KEY = 'vestros_address'
export function getCircleSession(): { address: string } | null { if (typeof window === 'undefined') return null; const token = localStorage.getItem(TOKEN_KEY); const address = localStorage.getItem(ADDRESS_KEY); return token && address ? { address } : null }
export function clearCircleSession(): void { if (typeof window === 'undefined') return; localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ADDRESS_KEY); window.dispatchEvent(new Event('vestros-auth-change')) }
function storeCircleSession(token: string, address: string) { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(ADDRESS_KEY, address.toLowerCase()); window.dispatchEvent(new Event('vestros-auth-change')) }

export function useCircleAuth() {
  const { address: walletAddress } = useAccount(); const chainId = useChainId(); const { signMessageAsync } = useSignMessage()
  const [address, setAddress] = useState<string | null>(() => getCircleSession()?.address ?? null); const [loading, setLoading] = useState(false); const mismatch = useRef('')
  useEffect(() => { const refresh = () => setAddress(getCircleSession()?.address ?? null); window.addEventListener('vestros-auth-change', refresh); return () => window.removeEventListener('vestros-auth-change', refresh) }, [])
  useEffect(() => { if (!getCircleSession()) return; let active = true; void circleApi.authSession().then((session) => { if (active) setAddress(session.address) }).catch(() => { if (active) { clearCircleSession(); setAddress(null) } }); return () => { active = false } }, [])
  useEffect(() => { if (!walletAddress || !address || walletAddress.toLowerCase() === address.toLowerCase()) { mismatch.current = ''; return }; const key = `${walletAddress}:${address}`; if (mismatch.current !== key) { mismatch.current = key; clearCircleSession() } }, [walletAddress, address])
  const signIn = useCallback(async () => { if (!walletAddress) throw new Error('Connect the intended wallet first.'); setLoading(true); try { const challenge = await circleApi.authChallenge(walletAddress, chainId); const signature = await signMessageAsync({ message: challenge.message }); const session = await circleApi.authVerify({ nonce: challenge.nonce, signature, address: walletAddress, chainId, purpose: 'circle' }); storeCircleSession(session.token, session.address); setAddress(session.address) } finally { setLoading(false) } }, [chainId, signMessageAsync, walletAddress])
  const signOut = useCallback(() => { clearCircleSession(); setAddress(null) }, [])
  return useMemo(() => ({ address: walletAddress && address && walletAddress.toLowerCase() === address.toLowerCase() ? address : null, loading, signIn, signOut }), [address, loading, signIn, signOut, walletAddress])
}
