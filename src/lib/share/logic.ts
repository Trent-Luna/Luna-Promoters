/**
 * Points for sharing an event from the promoter app.
 *
 * Trent, 29 Dec 2026: "can we make it 50 points but i dont want it to be
 * approved, we may not share it from our page but even just the promoters
 * sharing it would be good". So nobody approves it: finishing the phone's
 * share sheet from an event's Share button is what earns.
 *
 * WHAT THIS CAN AND CAN'T KNOW. A phone tells the app that the share sheet
 * was finished, or closed. It never says which app was chosen or whether the
 * post went up. That is why it is worth a small, fixed number of points and
 * only once per club per night: sharing the same event ten times earns once.
 *
 * Pure: store.ts reads and writes, vip.ts sends.
 */
import type { PromoterWeek } from '../whats-on'

export const SHARE_POINTS = 50

/** One event a share can earn for: a club and a night. */
export const shareKey = (venueKey: string, night: string) => `${venueKey}|${night}`

export interface ShareEvent { venueKey: string; venueName: string; night: string }

/**
 * The event being shared, but only if it is one of this week's posters at a
 * club the app knows. Whatever the phone sends, the names come from the feed.
 */
export function shareable(week: PromoterWeek | null, venue: unknown, night: unknown): ShareEvent | null {
  if (!week || typeof venue !== 'string' || typeof night !== 'string') return null
  const f = week.featured.find(x => x.club.key === venue && x.date === night)
  return f ? { venueKey: f.club.key, venueName: f.club.name, night: f.date } : null
}

export interface ShareRow { venue_key: string; night: string; points: number; vip_status: string | null }

export interface ShareSummary {
  /** Every point ever earned for sharing. */
  total: number
  /** In the Luna VIP app already. */
  sent: number
  /** Earned, and not in the Luna VIP app yet. */
  waiting: number
  /** The events already earned for, as shareKey(). */
  earned: string[]
}

export function summarise(rows: ShareRow[]): ShareSummary {
  let total = 0, sent = 0
  for (const r of rows) {
    total += r.points
    if (r.vip_status === 'sent') sent += r.points
  }
  return { total, sent, waiting: total - sent, earned: rows.map(r => shareKey(r.venue_key, r.night)) }
}
