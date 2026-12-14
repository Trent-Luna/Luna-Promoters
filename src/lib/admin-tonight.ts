/**
 * Tonight across every venue: the sums behind the strip at the top of
 * Guest lists. Pure: no database, no clock.
 */
import { clockLabel, shortName } from '@/lib/pay/logic'

export interface TonightRow {
  venueName: string
  first: string | null
  last: string | null
  /** The promoter whose link they came through, or null for a house link. */
  promoter: string | null
  status: string
  /** The scan that let them in, or turned them away. */
  scannedAt: string | null
}

export interface DoorEvent { name: string; venue: string; via: string; when: string; refused: boolean }
export interface PromoterTonight { name: string; onList: number; in: number }

/** The latest scans, newest first. Names are first name and initial. */
export function doorFeed(rows: TonightRow[], limit = 8): DoorEvent[] {
  return rows
    .filter(r => r.scannedAt && (r.status === 'checked_in' || r.status === 'no_entry'))
    .sort((a, b) => Date.parse(b.scannedAt!) - Date.parse(a.scannedAt!))
    .slice(0, limit)
    .map(r => ({ name: shortName(r.first, r.last), venue: r.venueName, via: r.promoter ?? 'House link', when: clockLabel(r.scannedAt!), refused: r.status === 'no_entry' }))
}

/** Who brought tonight's list: the house links as one line, then each promoter, most guests first. */
export function byPromoter(rows: TonightRow[], limit = 6): PromoterTonight[] {
  const m = new Map<string, PromoterTonight>()
  for (const r of rows) {
    const name = r.promoter ?? 'House links'
    const p = m.get(name) ?? { name, onList: 0, in: 0 }
    p.onList++; if (r.status === 'checked_in') p.in++
    m.set(name, p)
  }
  const house = m.get('House links')
  const rest = [...m.values()].filter(p => p.name !== 'House links').sort((a, b) => b.onList - a.onList || a.name.localeCompare(b.name))
  return [...(house ? [house] : []), ...rest].slice(0, limit)
}
