/**
 * The leaderboards: tonight's, and the one over the tier window.
 *
 * Trent, 16 Dec 2026: "tonight's leaderboard but a little tab to switch to
 * the monthly leaders so people can see how much they could potentially earn".
 *
 * Pure: no Next, no Supabase. The screens and the live route both draw from
 * this, so there is one ranking and one sum.
 */
import { canEarn, classifyNight, roleOf, shortName, tierFor, type FeedRow, type PaySettings, type PromoterInfo, type TierName } from './logic'

export interface BoardRow {
  promoterId: string
  /** First name and initial: a promoter sees the board, not who the others are in full. */
  name: string
  count: number
  tier: TierName
  rank: number
  /**
   * About what this many guests pays at today's rates: every guest at this
   * promoter's rate now, plus each night's milestones. Never what they were
   * actually paid, and booths are left out. Nothing for someone who isn't
   * paid per head: a figure there would be a promise nobody made.
   */
  aboutCents: number
  /** On the staff list: the board says so, which is why they may have no dollar figure. */
  staff: boolean
}

export interface Boards { tonight: BoardRow[]; month: BoardRow[] }

/** One row as a promoter's phone gets it: no ids, and which row is theirs. */
export interface BoardLine { rank: number; name: string; count: number; tier: TierName; aboutCents: number; staff: boolean; me: boolean }

export interface BoardJson {
  tonight: BoardLine[]
  month: BoardLine[]
  /** How many nights "month" looks back over (the tier window). */
  windowDays: number
}

/** Guests at one rate, plus the milestones each night's count reached. */
export function aboutCents(nightCounts: number[], tier: TierName, settings: PaySettings): number {
  let cents = 0
  for (const n of nightCounts) {
    cents += n * settings.rateCents[tier]
    for (const m of settings.milestones) if (n >= m.at) cents += m.cents
  }
  return cents
}

/** Most guests first; the same count shares a place. */
function rank(rows: BoardRow[]): BoardRow[] {
  rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].count === r.count ? rows[i - 1].rank : i + 1 })
  return rows
}

/**
 * Both boards from one read of the feed. `rows` is every promoter's list over
 * the tier window, tonight last. Everybody who brings guests is ranked, staff
 * included (Trent, 22 Dec 2026: "include staff and me"); only the house links
 * are left out. Being ranked is not being paid: that is still canEarn().
 */
export function buildBoards(
  promoters: PromoterInfo[], rows: FeedRow[], settings: PaySettings, steps: { name: TierName; min: number }[], today: string,
): Boards {
  const nights = new Map<string, FeedRow[]>()
  for (const r of rows) {
    const k = `${r.promoterId}|${r.night}`
    const list = nights.get(k); if (list) list.push(r); else nights.set(k, [r])
  }
  // promoter → night → guests counted
  const counted = new Map<string, Map<string, number>>()
  for (const [k, list] of nights) {
    const [id, night] = k.split('|')
    const n = classifyNight(list, settings).filter(h => h.counted).reduce((a, h) => a + Math.max(1, Math.round(h.row.people || 1)), 0)
    if (!n) continue
    const mine = counted.get(id) ?? new Map<string, number>()
    mine.set(night, n); counted.set(id, mine)
  }
  const byId = new Map(promoters.map(p => [p.id, p]))
  const tonight: BoardRow[] = []
  const month: BoardRow[] = []
  for (const [id, mine] of counted) {
    const p = byId.get(id)
    if (!p || roleOf(p) === 'house') continue
    const earns = canEarn(p, settings)
    const staff = roleOf(p) === 'staff'
    const [first, ...rest] = p.name.trim().split(/\s+/)
    const name = shortName(first, rest[rest.length - 1] ?? null)
    const all = [...mine.values()]
    const total = all.reduce((a, n) => a + n, 0)
    const tier = tierFor(total + (p.bonusCheckIns ?? 0), steps, p.eliteOverride)
    month.push({ promoterId: id, name, count: total, tier, rank: 0, aboutCents: earns ? aboutCents(all, tier, settings) : 0, staff })
    const now = mine.get(today) ?? 0
    if (now) tonight.push({ promoterId: id, name, count: now, tier, rank: 0, aboutCents: earns ? aboutCents([now], tier, settings) : 0, staff })
  }
  return { tonight: rank(tonight), month: rank(month) }
}

/** The top of a board, with the viewer's own row added underneath when they are further down. */
export function boardLines(rows: BoardRow[], viewerId: string, top = 10): BoardLine[] {
  const head = rows.slice(0, top)
  const mine = rows.find(r => r.promoterId === viewerId)
  const show = mine && !head.includes(mine) ? [...head, mine] : head
  return show.map(r => ({ rank: r.rank, name: r.name, count: r.count, tier: r.tier, aboutCents: r.aboutCents, staff: r.staff, me: r.promoterId === viewerId }))
}

export function boardJson(b: Boards, viewerId: string, settings: PaySettings): BoardJson {
  return { tonight: boardLines(b.tonight, viewerId), month: boardLines(b.month, viewerId), windowDays: settings.tierWindowDays }
}
