/**
 * Promoter credit, paid as Luna Points in the Luna VIP app.
 *
 * Trent, 13 Dec 2026: "i want this to link with the luna VIP app so if they
 * get credit instead of physical cash, they get points added to their luna
 * VIP app". When an admin pays a week's credit, this asks the VIP app's
 * server to add the points to the member whose email is the promoter's.
 *
 * Server only. Both servers hold one shared key, PROMOTER_PAY_VIP_KEY, set by
 * Trent in Vercel (here) and Railway (the VIP app). It is never sent to a
 * browser, never in an address, never logged. Calls are signed, not just
 * keyed: X-Promoter-Pay-Time (unix seconds) and X-Promoter-Pay-Signature (hex
 * HMAC-SHA256 of "<time>.<raw body>" with a key derived from the shared one),
 * within five minutes. The VIP side is backend/services/promoter_pay.py in the
 * Luna repo; vip.test.ts pins a signature both sides must agree on.
 *
 * Every credit carries a key of its own (promoter + week). The VIP app keeps
 * it on the ledger row under a unique index, so asking twice adds the points
 * once.
 */
import { createHmac } from 'node:crypto'

const API_LABEL = 'promoter pay api v1'
export const VIP_KEY_MIN_LENGTH = 32
export const VIP_TIMEOUT_MS = 10_000

export type VipStatus = 'sent' | 'no_member' | 'not_verified' | 'failed' | 'off'

export interface VipAnswer {
  status: VipStatus
  /** The VIP ledger row. */
  ref?: string
  points?: number
}

export function vipConfig(env: NodeJS.ProcessEnv = process.env): { base: string; key: string } | null {
  const base = (env.LUNA_VIP_API_URL || '').trim().replace(/\/+$/, '')
  const key = (env.PROMOTER_PAY_VIP_KEY || '').trim()
  // A short key is refused, so a placeholder can never switch the link on.
  if (!/^https:\/\//.test(base) || key.length < VIP_KEY_MIN_LENGTH) return null
  return { base, key }
}

export function vipLinked(): boolean { return vipConfig() !== null }

export function vipSignature(key: string, time: string, body: string): string {
  const derived = createHmac('sha256', key).update(API_LABEL).digest()
  return createHmac('sha256', derived).update(`${time}.${body}`).digest('hex')
}

/** The key a week's credit is filed under in the VIP ledger. */
export function vipCreditKey(promoterId: string, weekStart: string): string {
  return `promoter-pay:${promoterId}:${weekStart}`
}

async function post(path: string, payload: unknown): Promise<{ status: number; json: any } | null> {
  const cfg = vipConfig()
  if (!cfg) return null
  const body = JSON.stringify(payload)
  const time = String(Math.floor(Date.now() / 1000))
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), VIP_TIMEOUT_MS)
  try {
    const res = await fetch(`${cfg.base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Promoter-Pay-Time': time,
        'X-Promoter-Pay-Signature': vipSignature(cfg.key, time, body),
      },
      body,
      signal: ctrl.signal,
      cache: 'no-store',
    })
    let json: any = null
    try { json = await res.json() } catch { json = null }
    return { status: res.status, json }
  } catch {
    return { status: 0, json: null }
  } finally {
    clearTimeout(timer)
  }
}

/** What the VIP app said, read strictly: anything unexpected is "failed", never "sent". */
export function readVipAnswer(res: { status: number; json: any } | null, points?: number): VipAnswer {
  if (!res) return { status: 'off' }
  const s = res.json && typeof res.json === 'object' ? res.json.status : null
  if (res.status === 200 && (s === 'credited' || s === 'duplicate')) {
    const given = Number(res.json.points)
    // The VIP app reports what the ledger row holds. A different number means
    // this week was already paid at another amount: say so rather than "sent".
    if (points !== undefined && Number.isFinite(given) && given !== points) return { status: 'failed' }
    return { status: 'sent', ref: typeof res.json.ref === 'string' ? res.json.ref : undefined, points: Number.isFinite(given) ? given : points }
  }
  if (res.status === 200 && s === 'found') return { status: 'sent' }
  if (res.status === 404 && s === 'no_member') return { status: 'no_member' }
  if (res.status === 409 && s === 'not_verified') return { status: 'not_verified' }
  return { status: 'failed' }
}

/** Add a week's credit to the promoter's Luna VIP account as points. Safe to repeat. */
export async function sendVipCredit(input: {
  promoterId: string; weekStart: string; email: string; points: number; creditCents: number
}): Promise<VipAnswer> {
  if (!input.email || !Number.isInteger(input.points) || input.points <= 0) return { status: 'failed' }
  const res = await post('/api/promoter-pay/credit', {
    key: vipCreditKey(input.promoterId, input.weekStart),
    email: input.email.trim().toLowerCase(),
    points: input.points,
    credit_cents: input.creditCents,
    week: input.weekStart,
  })
  return readVipAnswer(res, input.points)
}

/** The key one share is filed under in the VIP ledger. */
export function vipShareKey(shareId: string): string {
  return `promoter-share:${shareId}`
}

/** What the VIP app is sent for one share. Pinned in both repos: the order of the fields is part of the signature. */
export function vipShareBody(input: { shareId: string; email: string; points: number; venue: string; night: string }) {
  return {
    key: vipShareKey(input.shareId),
    email: input.email.trim().toLowerCase(),
    points: input.points,
    venue: input.venue,
    night: input.night,
  }
}

/** Add the points for one shared event to the promoter's Luna VIP account. Safe to repeat. */
export async function sendVipShare(input: { shareId: string; email: string; points: number; venue: string; night: string }): Promise<VipAnswer> {
  if (!input.email || !Number.isInteger(input.points) || input.points <= 0) return { status: 'failed' }
  return readVipAnswer(await post('/api/promoter-pay/share', vipShareBody(input)), input.points)
}

export type VipMember = 'found' | 'no_member' | 'not_verified' | 'unknown' | 'off'

/** Is there a Luna VIP account under this email? "unknown" when the VIP app can't be asked. */
export async function vipMember(email: string | null | undefined): Promise<VipMember> {
  if (!vipLinked()) return 'off'
  if (!email) return 'no_member'
  const a = readVipAnswer(await post('/api/promoter-pay/member', { email: email.trim().toLowerCase() }))
  return a.status === 'sent' ? 'found' : a.status === 'no_member' || a.status === 'not_verified' ? a.status : 'unknown'
}
