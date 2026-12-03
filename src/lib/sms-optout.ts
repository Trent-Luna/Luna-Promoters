/**
 * Twilio STOP handling for booth-offer (and any other) texts.
 *
 * Trent, 3 Dec 2026: texts are a gift, not a marketing blast, but they still
 * end "Reply STOP to opt out." A reply of STOP (or the other Twilio opt-out
 * words) sets guests.marketing_optout, and we never text that guest again.
 *
 * The webhook is in src/app/api/webhooks/twilio/sms/route.ts. Point the
 * Twilio number or Messaging Service "A MESSAGE COMES IN" webhook at
 * {NEXT_PUBLIC_SITE_URL}/api/webhooks/twilio/sms (HTTP POST).
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { toE164 } from '@/lib/sms'

/** Twilio's default opt-out keywords (case-insensitive, whole body). */
const STOP_WORDS = new Set(['stop', 'stopall', 'unsubscribe', 'cancel', 'end', 'quit'])

export function isStopKeyword(body: string | null | undefined): boolean {
  const w = String(body ?? '').trim().toLowerCase().replace(/[!.]+$/g, '').trim()
  return STOP_WORDS.has(w)
}

/** The exact URL Twilio requested, used to check X-Twilio-Signature. */
export function twilioWebhookUrl(reqUrl: string, env: Record<string, string | undefined> = process.env): string {
  const configured = (env.TWILIO_SMS_WEBHOOK_URL || '').trim()
  if (configured) return configured.replace(/\/$/, '')
  const base = (env.NEXT_PUBLIC_SITE_URL || '').trim().replace(/\/$/, '')
  if (base) return `${base}/api/webhooks/twilio/sms`
  return reqUrl.split('?')[0]
}

/**
 * Twilio's signature: HMAC-SHA1 of the full URL plus the POST fields in
 * name-sorted order, base64, compared in constant time.
 * https://www.twilio.com/docs/usage/security#validating-requests
 */
export function twilioSignatureValid(opts: {
  url: string
  params: Record<string, string>
  signature: string | null
  authToken: string | null | undefined
}): boolean {
  const token = opts.authToken ?? ''
  const sig = opts.signature ?? ''
  if (!token || !sig) return false
  const body = Object.keys(opts.params).sort().map((k) => k + opts.params[k]).join('')
  const expected = createHmac('sha1', token).update(opts.url + body, 'utf8').digest('base64')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function applySmsOptOut(
  svc: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> },
  from: string | null | undefined,
): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  const e164 = toE164(from)
  if (!e164) return { ok: false, error: 'Not a number we can match.' }
  const { data, error } = await svc.rpc('guest_sms_optout', { p_mobile: e164 })
  if (error) return { ok: false, error: error.message }
  const n = typeof data === 'number' ? data : Number(data) || 0
  return { ok: true, updated: n }
}
