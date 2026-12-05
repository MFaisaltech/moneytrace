import { ethers } from 'ethers'

export const ZERO_HASH = ethers.ZeroHash

export function hashText(text: string): string {
  if (!text || !text.trim()) return ZERO_HASH
  return ethers.sha256(ethers.toUtf8Bytes(text))
}

export function shortAddr(a?: string | null): string {
  if (!a) return '—'
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a
}

export function shortHash(h?: string | null): string {
  if (!h) return '—'
  return h.length > 14 ? `${h.slice(0, 10)}…${h.slice(-4)}` : h
}

export function fmtEth(v: bigint | string | number): string {
  try {
    const n = typeof v === 'bigint' ? Number(ethers.formatEther(v)) : Number(v)
    if (!isFinite(n)) return '0'
    return n.toLocaleString('en-US', { maximumFractionDigits: 4 })
  } catch { return '0' }
}

export function weiToEthNum(v: bigint): number {
  return Number(ethers.formatEther(v))
}

export function countdown(deadlineSec: number): string {
  const diff = deadlineSec * 1000 - Date.now()
  if (diff <= 0) return 'Ended'
  const d = Math.floor(diff / 86400000)
  const h = Math.floor((diff % 86400000) / 3600000)
  const m = Math.floor((diff % 3600000) / 60000)
  if (d > 0) return `${d}d ${h}h left`
  if (h > 0) return `${h}h ${m}m left`
  return `${m}m left`
}

export function fmtDate(tsSec: number): string {
  return new Date(tsSec * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}

export function parseTxError(e: unknown): string {
  const err = e as Record<string, unknown> & { reason?: string; shortMessage?: string; message?: string }
  if (!err) return 'Transaction failed'
  if (typeof err.reason === 'string' && err.reason) return err.reason
  // ethers v6 decoded custom errors surface in shortMessage / message
  const msg = (err.shortMessage as string) || (err.message as string) || ''
  const m = msg.match(/execution reverted(?::?\s*"?([^"\n]+)"?)?/i)
  if (m && m[1]) return `Reverted: ${m[1].trim()}`
  if (/user rejected|denied/i.test(msg)) return 'Transaction rejected in wallet'
  if (msg) return msg.slice(0, 220)
  return 'Transaction failed'
}

// ---- Local campaign metadata (titles/descriptions live off-chain by design) ----
export interface LocalMeta { title: string; description: string }
const KEY = 'fundme_campaign_meta'

export function getAllLocalMeta(): Record<string, LocalMeta> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} }
}
export function getLocalMeta(id: number): LocalMeta | undefined {
  return getAllLocalMeta()[String(id)]
}
export function saveLocalMeta(id: number, meta: LocalMeta) {
  const all = getAllLocalMeta()
  all[String(id)] = meta
  localStorage.setItem(KEY, JSON.stringify(all))
}
export function campaignTitle(id: number): string {
  return getLocalMeta(id)?.title || `Campaign #${id}`
}

// ---- My allocation approvals (contract has no "did I approve" getter) ----
const AKEY = 'fundme_my_approvals'
export function getMyApprovals(): string[] {
  try { return JSON.parse(localStorage.getItem(AKEY) || '[]') } catch { return [] }
}
export function markApproved(campaignId: number, allocationIndex: number) {
  const list = getMyApprovals()
  const k = `${campaignId}:${allocationIndex}`
  if (!list.includes(k)) { list.push(k); localStorage.setItem(AKEY, JSON.stringify(list)) }
}
export function hasApproved(campaignId: number, allocationIndex: number): boolean {
  return getMyApprovals().includes(`${campaignId}:${allocationIndex}`)
}
