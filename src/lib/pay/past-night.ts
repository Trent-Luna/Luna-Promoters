import { classifyNight, type FeedRow, type Head, type PaySettings } from './logic'

/**
 * One past night of a promoter's guest list, for Guests > Past nights: who
 * was on the list, who was scanned in and when, and who never came.
 *
 * Trent, 15 Dec 2026: "on the past nights, is it hard to click the night and
 * see who scanned in?"
 *
 * Pure: the rows are the ones the Guests tab already has, the promoter's own.
 * The night comes from the address, which can say anything, so only a night
 * before tonight that is in those rows is a night; anything else is null and
 * the tab shows the list of nights.
 */
export interface PastNight {
  night: string
  venues: string[]
  /** Scanned in first, in scan order; then turned away at the door; then never came, by name. */
  rows: FeedRow[]
  /** The scanned-in rows, counted or held back with the reason, by registration. */
  heads: Map<string, Head>
  /** People counted, plus-ones included: the same "in" as the list of nights. */
  inPeople: number
  /** People on the list, plus-ones included. */
  onList: number
  /** People on the list who were never scanned in. */
  noShowPeople: number
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function pastNight(all: FeedRow[], night: string | undefined, today: string, settings: PaySettings): PastNight | null {
  if (!night || !DATE.test(night) || night >= today) return null
  const rows = all.filter(r => r.night === night)
  if (rows.length === 0) return null

  const scanned = classifyNight(rows, settings)
  const heads = new Map(scanned.map(h => [h.row.registrationId, h]))
  const rank = (r: FeedRow) => (heads.has(r.registrationId) ? 0 : r.status === 'no_entry' ? 1 : 2)
  const sorted = [...rows].sort((a, b) =>
    rank(a) - rank(b)
    || (rank(a) === 0 ? Date.parse(a.checkedInAt!) - Date.parse(b.checkedInAt!) : 0)
    || a.guestName.localeCompare(b.guestName)
    || a.registrationId.localeCompare(b.registrationId))
  const people = (rs: FeedRow[]) => rs.reduce((n, r) => n + r.people, 0)

  return {
    night,
    venues: [...new Set(rows.map(r => r.venueName))],
    rows: sorted,
    heads,
    inPeople: scanned.filter(h => h.counted).reduce((n, h) => n + h.row.people, 0),
    onList: people(rows),
    noShowPeople: people(rows.filter(r => r.status === 'registered')),
  }
}
