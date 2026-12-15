/**
 * Offers from Luna: the notifications an admin writes and sends to promoters
 * (Trent, 15 Dec 2026: "build out push notifications in the Luna promoter app
 * so I can sent them incentives").
 *
 * Pure, so it is tested without a phone or a database (offers-logic.test.ts).
 *
 * TWO THINGS HAPPEN TO A MESSAGE. It is put on the Tonight tab of everybody it
 * is addressed to, and it is sent as a notification to the phones of those who
 * have switched "Offers from Luna" on. Apple allows a promotional notification
 * only to somebody who has opted in and can opt out in the app (App Review
 * 4.5.4), so the switch is off until a promoter turns it on, and nothing here
 * ever counts a phone whose owner has not.
 */
import type { TierName } from '@/lib/pay/logic'

export const OFFER_TITLE_MAX = 50
export const OFFER_BODY_MAX = 170
/** How long a message stays on the Tonight tab. */
export const OFFER_DAYS = [1, 3, 7] as const
export const OFFER_DAYS_DEFAULT = 3

/** Where pressing the notification lands: only ever one of the promoter's own tabs. */
export const OFFER_OPENS = {
  tonight: { label: 'Tonight', url: '/promoter' },
  earnings: { label: 'Earnings', url: '/promoter/earnings' },
  share: { label: 'Share', url: '/promoter/share' },
  'whats-on': { label: "What's On", url: '/promoter/whats-on' },
} as const
export type OfferOpens = keyof typeof OFFER_OPENS

export function offerUrl(opens: unknown): string {
  return OFFER_OPENS[(typeof opens === 'string' && opens in OFFER_OPENS ? opens : 'tonight') as OfferOpens].url
}

const TIERS: TierName[] = ['bronze', 'silver', 'gold', 'elite']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s)

/**
 * A title or a message as typed: one line, trimmed, nothing a lock screen
 * can't show. Null when it is empty or too long, so the caller says which.
 */
export function cleanOfferText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s.length >= 1 && [...s].length <= max ? s : null
}

// ── Who it goes to ──────────────────────────────────────────────────────────

export type Audience =
  | { kind: 'all'; staff: boolean }
  | { kind: 'tier'; tiers: TierName[] }
  | { kind: 'venue'; venues: string[] }
  | { kind: 'picked'; ids: string[] }

/** One promoter, as the Notifications page needs them. */
export interface OfferPerson {
  id: string
  name: string
  code: string
  tier: TierName
  /** A staff link: counted, not paid per head. Left out of "Everyone" unless asked for. */
  staff: boolean
  /** Clubs they have had a guest on the list at, inside the tier window. */
  venues: string[]
  /** Has a login, so there is a Tonight tab for the message to sit on. */
  login: boolean
  /** Has switched Offers from Luna on. */
  offersOn: boolean
  /** Phones with notifications on. */
  phones: number
}

/** The audience as the form posted it. Null when it names nobody or is not one of ours. */
export function parseAudience(raw: unknown): Audience | null {
  let a: any = raw
  if (typeof raw === 'string') { try { a = JSON.parse(raw) } catch { return null } }
  if (!a || typeof a !== 'object') return null
  if (a.kind === 'all') return { kind: 'all', staff: a.staff === true }
  if (a.kind === 'tier') {
    const tiers = TIERS.filter(t => Array.isArray(a.tiers) && a.tiers.includes(t))
    return tiers.length ? { kind: 'tier', tiers } : null
  }
  if (a.kind === 'venue') {
    const venues = [...new Set((Array.isArray(a.venues) ? a.venues : []).filter((v: unknown) => typeof v === 'string' && v.trim()).map((v: string) => v.trim().slice(0, 80)))] as string[]
    return venues.length ? { kind: 'venue', venues: venues.slice(0, 20) } : null
  }
  if (a.kind === 'picked') {
    const ids = [...new Set((Array.isArray(a.ids) ? a.ids : []).filter(isUuid))] as string[]
    return ids.length ? { kind: 'picked', ids: ids.slice(0, 2000) } : null
  }
  return null
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "Everyone", "Silver and Gold", "Promoters at Eclipse", "3 picked". For the history list. */
export function audienceLabel(a: Audience): string {
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
  if (a.kind === 'all') return a.staff ? 'Everyone, staff links included' : 'Everyone'
  if (a.kind === 'tier') return list(a.tiers.map(cap))
  if (a.kind === 'venue') return `Promoters at ${list(a.venues)}`
  return `${a.ids.length} picked`
}

/**
 * The promoters an audience names. Only ever somebody with a login: a
 * promoter who has never signed in has no Tonight tab and no phone.
 */
export function pickOfferPeople(people: OfferPerson[], a: Audience): OfferPerson[] {
  const able = people.filter(p => p.login)
  if (a.kind === 'all') return able.filter(p => a.staff || !p.staff)
  if (a.kind === 'tier') return able.filter(p => !p.staff && a.tiers.includes(p.tier))
  if (a.kind === 'venue') { const want = new Set(a.venues); return able.filter(p => p.venues.some(v => want.has(v))) }
  const want = new Set(a.ids)
  return able.filter(p => want.has(p.id))
}

export interface OfferReach {
  /** On whose Tonight tab it will sit. */
  promoters: number
  /** Of those, how many have Offers from Luna switched on. */
  offersOn: number
  /** Phones a notification goes to: only ever those of somebody with it switched on. */
  phones: number
}

export function offerReach(picked: OfferPerson[]): OfferReach {
  const on = picked.filter(p => p.offersOn)
  return { promoters: picked.length, offersOn: on.length, phones: on.reduce((n, p) => n + Math.max(0, p.phones), 0) }
}

/** When a message sent now comes off the Tonight tab. */
export function offerShowUntil(now: Date, days: unknown): string {
  const d = (OFFER_DAYS as readonly number[]).includes(Number(days)) ? Number(days) : OFFER_DAYS_DEFAULT
  return new Date(now.getTime() + d * 86_400_000).toISOString()
}

export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}

/** What the admin is told once a message has gone. */
export function sentNote(o: { test: boolean; promoters: number; phonesSent: number; phonesFailed: number; keys: boolean }): string {
  const tab = o.test ? 'It is on your own Tonight tab' : `It is on the Tonight tab of ${o.promoters} ${o.promoters === 1 ? 'promoter' : 'promoters'}`
  if (!o.keys) return `${tab}. No phone was notified: Apple's key isn't in Vercel yet (APNS_PRIVATE_KEY).`
  const phones = `${o.phonesSent} ${o.phonesSent === 1 ? 'phone was' : 'phones were'} notified`
  return `${tab}. ${phones}${o.phonesFailed ? `, and ${o.phonesFailed} could not be reached` : ''}.`
}
