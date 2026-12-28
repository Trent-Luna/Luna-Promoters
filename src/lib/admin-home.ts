/**
 * The admin Home page: the sums behind it. Pure: no database, no clock.
 *
 * Trent, 14 Dec 2026: the "overview page needs redesigning with more
 * information and cleaner". Home now opens on what needs someone, then
 * tonight, then how the last seven nights went against the seven before.
 */
import { addDays } from '@/lib/pay/logic'

export interface ListRow {
  venueId: string
  /** The night the guest is on the list for. */
  night: string
  checkedIn: boolean
  /** Came through a house link, not a promoter's. */
  house: boolean
}

export interface SevenNights {
  onList: number
  in: number
  /** Whole percent of the list that came through the door; null with nobody on a list. */
  turnedUp: number | null
  /** Through the door on a promoter's link (not a house link). */
  promoterIn: number
  promoterShare: number | null
}

export interface VenueWeek { venueId: string; onList: number; in: number }

export interface HomeWeeks {
  /** Tonight and the six nights before. */
  now: SevenNights
  /** The seven nights before that, for comparison. */
  before: SevenNights
  /** The seven nights before tonight, by venue: tonight is left out, its door has barely opened. */
  venues: VenueWeek[]
}

const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : null)

function seven(rows: ListRow[]): SevenNights {
  const inn = rows.filter(r => r.checkedIn)
  const promoterIn = inn.filter(r => !r.house).length
  return { onList: rows.length, in: inn.length, turnedUp: pct(inn.length, rows.length), promoterIn, promoterShare: pct(promoterIn, inn.length) }
}

export function summariseWeeks(rows: ListRow[], tonight: string): HomeWeeks {
  const from = addDays(tonight, -6)
  const prevFrom = addDays(tonight, -13)
  const now = rows.filter(r => r.night >= from && r.night <= tonight)
  const before = rows.filter(r => r.night >= prevFrom && r.night < from)
  const byVenue = new Map<string, VenueWeek>()
  const lastFrom = addDays(tonight, -7)
  for (const r of rows) {
    if (r.night < lastFrom || r.night >= tonight) continue
    const v = byVenue.get(r.venueId) ?? { venueId: r.venueId, onList: 0, in: 0 }
    v.onList++; if (r.checkedIn) v.in++
    byVenue.set(r.venueId, v)
  }
  return { now: seven(now), before: seven(before), venues: [...byVenue.values()].sort((a, b) => b.onList - a.onList) }
}

/** A list this long with nobody scanned in is a door problem, not a quiet night. */
export const NOT_SCANNING_MIN_LIST = 20

/** Venues that had a real list over the last seven nights and scanned nobody in. */
export function notScanning(venues: VenueWeek[]): VenueWeek[] {
  return venues.filter(v => v.onList >= NOT_SCANNING_MIN_LIST && v.in === 0)
}

/** "up 35% on the seven nights before", "down 12% …", "the same as …", or null with nothing to compare. */
export function changeWords(now: number, before: number): string | null {
  if (before <= 0) return null
  const change = Math.round(((now - before) / before) * 100)
  if (change === 0) return 'The same as the seven nights before'
  return `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}% on the seven nights before (${before.toLocaleString('en-AU')})`
}

export interface PromoterHealth { approved: number; everSignedUp: number; active30: number }

export interface HealthStep { label: string; count: number; pct: number }

/** How many approved promoters are actually working, as steps of the approved total. */
export function healthSteps(h: PromoterHealth): HealthStep[] {
  const of = (n: number) => (h.approved > 0 ? Math.round((n / h.approved) * 100) : 0)
  return [
    { label: 'Approved', count: h.approved, pct: h.approved > 0 ? 100 : 0 },
    { label: 'Have had a guest sign up', count: h.everSignedUp, pct: of(h.everSignedUp) },
    { label: 'Had a sign-up in the last 30 days', count: h.active30, pct: of(h.active30) },
  ]
}

export type NeedTone = 'gold' | 'warn' | 'crit'

export interface Need { count: number; what: string; why: string; href: string; action: string; tone: NeedTone }

/** Everything that is waiting on someone, most pressing first. Empty when nothing is. */
export function buildNeeds(i: {
  pendingPromoters: number
  universityPending: number
  /** Finished weeks nobody has approved while pay is live, oldest first. */
  weeksToApprove: string[]
  cashWithoutBank: number
  notScanning: { name: string; onList: number }[]
}): Need[] {
  const out: Need[] = []
  for (const v of i.notScanning) {
    out.push({ count: v.onList, what: `on ${v.name}'s lists, none scanned in`, tone: 'crit', href: '/reception', action: 'Open door check-in',
      why: 'Over the last seven nights. Either the door is not scanning or nobody came: promoters there cannot be counted.' })
  }
  const weeks = i.weeksToApprove.length
  if (weeks > 0) {
    out.push({ count: weeks, what: `${weeks === 1 ? 'week' : 'weeks'} of promoter pay to approve`, tone: 'gold', href: `/admin/payouts?week=${i.weeksToApprove[0]}`, action: 'Open Payouts',
      why: weeks === 1 ? 'The week is finished. Nobody is paid, and nothing rolls over, until it is approved.'
        : 'Nobody is paid, and nothing rolls over, until they are approved. Start with the oldest.' })
  }
  if (i.cashWithoutBank > 0) {
    out.push({ count: i.cashWithoutBank, what: `cash ${i.cashWithoutBank === 1 ? 'payout' : 'payouts'} without bank details`, tone: 'warn', href: '/admin/payouts', action: 'See who',
      why: 'Approved, but they cannot be paid until the promoter adds a BSB and account number.' })
  }
  if (i.pendingPromoters > 0) {
    out.push({ count: i.pendingPromoters, what: `${i.pendingPromoters === 1 ? 'promoter' : 'promoters'} waiting for approval`, tone: 'warn', href: '/admin/promoters?status=pending', action: 'Review',
      why: 'They cannot share a link until they are approved.' })
  }
  if (i.universityPending > 0) {
    out.push({ count: i.universityPending, what: `University ${i.universityPending === 1 ? 'ID' : 'IDs'} to check`, tone: 'warn', href: '/admin/university', action: 'Review',
      why: 'Members cannot use their pass until their student ID is checked.' })
  }
  return out
}
