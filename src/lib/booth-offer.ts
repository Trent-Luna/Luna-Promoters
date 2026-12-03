/**
 * Custom-price VIP booth offers (Trent, 3 Dec 2026).
 *
 * A manager (or Trent) types the booth price on the Guest lists screen and the
 * guest gets a ONE-OFF link locked to that price, by email and by text. The
 * Reservations app (luna-bookings-app1) owns booths, payment, the offer row
 * and single use; this app mints the offer through Reservations'
 * server-to-server API (reservations-offers.ts) and sends the link.
 *
 * Everything here is pure, so the server actions, the pop-up and the tests
 * share one set of rules.
 */

export const OFFER_MIN_CENTS = 15_000         // $150 (Trent, 3 Dec 2026)
export const OFFER_MAX_CENTS = 2_000_000      // $20,000: a typo guard, the listed price is the real cap
export const OFFER_EXPIRY_HOURS = [24, 48, 72] as const
export const OFFER_DEFAULT_EXPIRY = 72
export const OFFER_CHANNELS = ['email', 'sms'] as const

export type OfferExpiry = (typeof OFFER_EXPIRY_HOURS)[number]
export type OfferChannel = (typeof OFFER_CHANNELS)[number]

export interface BoothOfferInput {
  amountCents: number
  boothId: string
  payInFull: boolean
  expiresInHours: OfferExpiry
  channels: OfferChannel[]
}

/** One per channel, said honestly: "Email sent", "Text not sent: …". */
export interface ChannelResult {
  channel: OfferChannel
  sent: boolean
  message: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isBoothId(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v)
}

/**
 * Server-side validation of what the pop-up sends. Hand-rolled because the
 * repo has no zod. Returns the clean input or the first problem in words a
 * manager can act on.
 */
export function parseOfferInput(raw: unknown): { ok: true; value: BoothOfferInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Missing offer details.' }
  const r = raw as Record<string, unknown>

  const amount = r.amountCents
  if (typeof amount !== 'number' || !Number.isInteger(amount)) return { ok: false, error: 'The price must be a whole number of cents.' }
  if (amount < OFFER_MIN_CENTS) return { ok: false, error: `The booth price must be at least ${formatDollars(OFFER_MIN_CENTS)}.` }
  if (amount > OFFER_MAX_CENTS) return { ok: false, error: `The booth price can't be more than ${formatDollars(OFFER_MAX_CENTS)}.` }

  if (!isBoothId(r.boothId)) return { ok: false, error: 'Pick a booth.' }

  if (r.payInFull !== undefined && typeof r.payInFull !== 'boolean') return { ok: false, error: 'Pay in full must be yes or no.' }

  const exp = r.expiresInHours ?? OFFER_DEFAULT_EXPIRY
  if (!OFFER_EXPIRY_HOURS.includes(exp as OfferExpiry)) return { ok: false, error: 'The link must expire in 24, 48 or 72 hours.' }

  if (!Array.isArray(r.channels) || r.channels.length === 0) return { ok: false, error: 'Choose email, text or both.' }
  const channels = [...new Set(r.channels)]
  if (!channels.every((c) => OFFER_CHANNELS.includes(c as OfferChannel))) return { ok: false, error: 'Unknown send channel.' }

  return {
    ok: true,
    value: {
      amountCents: amount,
      boothId: r.boothId,
      payInFull: r.payInFull === true,
      expiresInHours: exp as OfferExpiry,
      channels: channels as OfferChannel[],
    },
  }
}

/** 20000 → "$200", 20050 → "$200.50". No thousands separator under $1,000. */
export function formatDollars(cents: number): string {
  const whole = Math.floor(cents / 100)
  const rest = cents % 100
  const w = whole.toLocaleString('en-AU')
  return rest ? `$${w}.${String(rest).padStart(2, '0')}` : `$${w}`
}

/** What the manager typed in the dollars box → cents, or null when it is not a whole-dollar amount. */
export function dollarsToCents(typed: string): number | null {
  const t = typed.trim().replace(/^\$/, '').replace(/,/g, '')
  if (!/^\d{1,6}$/.test(t)) return null
  return Number(t) * 100
}

/** The price box's own message, or null when it is fine. */
export function priceProblem(typed: string, listedCents: number | null | undefined): string | null {
  if (!typed.trim()) return 'Type the booth price.'
  const cents = dollarsToCents(typed)
  if (cents === null) return 'Whole dollars only, e.g. 200.'
  if (cents < OFFER_MIN_CENTS) return `At least ${formatDollars(OFFER_MIN_CENTS)}.`
  if (listedCents && cents > listedCents) return `Can't be more than the listed ${formatDollars(listedCents)}.`
  if (cents > OFFER_MAX_CENTS) return `Can't be more than ${formatDollars(OFFER_MAX_CENTS)}.`
  return null
}

/**
 * May this guest be texted?
 *
 * Trent, 3 Dec 2026: "Anybody we send to as it's not marketing it's a gift."
 * A valid mobile is enough. Marketing consent is not required. Anyone who
 * has opted out (`marketing_optout`) is still skipped, and when the opt-out
 * column cannot be read yet (migration 0062 not applied) the answer is no.
 */
export function smsEligibility(g: {
  mobile: string | null | undefined
  marketingConsent?: boolean | null | undefined
  marketingOptout: boolean | null | undefined
  optoutKnown?: boolean
}): { allowed: boolean; reason: string | null } {
  if (!String(g.mobile ?? '').trim()) return { allowed: false, reason: 'No mobile on file.' }
  if (g.optoutKnown === false) return { allowed: false, reason: 'Opt-out status not available yet (migration 0062).' }
  if (g.marketingOptout === true) return { allowed: false, reason: 'Guest has opted out of texts.' }
  return { allowed: true, reason: null }
}

/**
 * "Valid until Thu 10 Dec, 6pm." in Brisbane time (UTC+10, no daylight saving).
 */
export function expiryLabel(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 10 * 3600_000)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(/,/g, '')
  const h = d.getUTCHours(), m = d.getUTCMinutes()
  const ap = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 || 12
  return `${day}, ${m ? `${h12}:${String(m).padStart(2, '0')}` : h12}${ap}`
}

/** "Mia" from "mia jane", trimmed and capped, for the text and the confirm line. */
export function firstName(raw: string | null | undefined): string {
  const w = String(raw ?? '').trim().split(/\s+/)[0] ?? ''
  if (!w) return 'there'
  return (w[0].toUpperCase() + w.slice(1)).slice(0, 20)
}

/** "email + text", "email", "text". */
export function channelsLabel(channels: readonly OfferChannel[]): string {
  return channels.map((c) => (c === 'sms' ? 'text' : 'email')).join(' + ')
}
