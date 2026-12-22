/**
 * Promoter pay: one promoter's night and week, assembled for the screens.
 * Server only. The caller has already settled who the viewer may see.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  addDays, boothLine, canEarn, clockLabel, computeNight, computeWeek, creditPoints, creditValue, nightLabel, payoutFor,
  tonightBrisbane, weekStartOf,
  type BoothLine, type FeedRow, type Milestone, type NightResult, type PayAs, type PaySettings, type Payout, type TierDef,
  type TierName, type WeekResult,
} from './logic'
import { boardJson, buildBoards, type BoardJson, type BoardRow, type Boards } from './board'
import {
  feedFrom, loadBooths, loadPromoters, loadCarried, loadChoices, loadFeed, loadPayouts, loadPromoter, loadSteps, weekSettings,
  type BoothsRead, type PayoutRow, type PromoterRow,
} from './data'

type Db = SupabaseClient<any, any, any>

export interface PromoterView {
  promoter: PromoterRow
  earns: boolean
  /** This week's rates (frozen for the week). */
  settings: PaySettings
  steps: { name: TierName; min: number }[]
  tiers: (TierDef & { perks: string | null })[]
  today: string
  weekStart: string
  rows: FeedRow[]
  tonight: NightResult
  week: WeekResult
  lastWeek: WeekResult
  booths: BoothsRead
  /** Tonight's booths and later, soonest first. */
  boothLines: BoothLine[]
  choice: PayAs
  /** Last week's choice, for the days before it is approved. */
  lastChoice: PayAs
  carriedCents: number
  payout: Payout
  payouts: PayoutRow[]
}

export async function buildPromoterView(db: Db, promoterId: string, current: PaySettings, now: Date = new Date()): Promise<PromoterView | null> {
  const today = tonightBrisbane(now)
  const weekStart = weekStartOf(today)
  const lastStart = addDays(weekStart, -7)
  const promoter = await loadPromoter(db, promoterId, today)
  if (!promoter) return null

  const [settings, lastSettings, { steps, tiers }] = await Promise.all([
    weekSettings(db, weekStart, current, today),
    weekSettings(db, lastStart, current, today),
    loadSteps(db),
  ])
  const people = new Map([[promoter.id, { mobile: promoter.mobile, email: promoter.email }]])
  const window = Math.max(settings.tierWindowDays, lastSettings.tierWindowDays)
  const [rows, booths, choices, lastChoices, carried, payouts] = await Promise.all([
    loadFeed(db, { from: addDays(lastStart, -(window - 1)), to: addDays(today, 120), promoterId, people }),
    promoter.code ? loadBooths([promoter.code], lastStart, addDays(today, 120)) : Promise.resolve({ available: true, rows: [] }),
    loadChoices(db, weekStart, promoterId),
    loadChoices(db, lastStart, promoterId),
    loadCarried(db, weekStart, promoterId),
    loadPayouts(db, { promoterId, limit: 26 }),
  ])

  const tonight = computeNight(promoter, rows, today, settings, steps)
  const week = computeWeek(promoter, rows, booths.rows, weekStart, settings, steps)
  const lastWeek = computeWeek(promoter, rows, booths.rows, lastStart, lastSettings, steps)
  const choice = choices.get(promoterId) ?? 'cash'
  const carriedCents = carried.get(promoterId) ?? 0
  return {
    promoter, earns: canEarn(promoter, settings), settings, steps, tiers, today, weekStart, rows, tonight, week, lastWeek, booths,
    boothLines: booths.rows.filter(b => b.night >= today && b.code.toUpperCase() === promoter.code.toUpperCase())
      .map(b => boothLine(b, settings)).sort((a, b) => a.night.localeCompare(b.night)),
    choice, lastChoice: lastChoices.get(promoterId) ?? 'cash', carriedCents,
    payout: payoutFor(week.totalCents, carriedCents, choice, settings),
    payouts,
  }
}

// ── Tonight, as the live screen draws it ────────────────────────────────────

export interface TonightJson {
  night: string
  nightLabel: string
  venues: string[]
  earns: boolean
  inCount: number
  onList: number
  totalCents: number
  lines: { label: string; cents: number }[]
  milestones: (Milestone & { hit: boolean })[]
  next: (Milestone & { toGo: number }) | null
  booths: { name: string; sub: string; cents: number; state: string; earned: boolean; dead: boolean }[]
  boothsAvailable: boolean
  justIn: { name: string; when: string; cents: number }[]
  heldBack: number
  tier: TierName
  rateCents: number
  nextTier: { name: TierName; toGo: number; rateCents: number } | null
  /** Week so far, tonight included. */
  weekCents: number
  weekCreditCents: number
  weekPoints: number | null
  /** The leaderboards (tonightWithBoard). Null: they couldn't be read. Absent: not asked for. */
  board?: BoardJson | null
  updatedAt: string
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`
const whole = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : dollars(cents))

export function tonightJson(v: PromoterView, now: Date = new Date()): TonightJson {
  const n = v.tonight
  const s = v.settings
  const tonightBooths = v.boothLines.filter(b => b.night === v.today)
  const boothsEarned = v.earns ? tonightBooths.filter(b => b.earned) : []
  const lines: { label: string; cents: number }[] = []
  if (n.inCount > 0) {
    lines.push({
      label: n.oneRate ? `${n.inCount} ${n.inCount === 1 ? 'guest' : 'guests'} in × ${dollars(n.inCount ? n.headsCents / n.inCount : 0)}` : `${n.inCount} guests in (your rate went up tonight)`,
      cents: n.headsCents,
    })
  }
  for (const m of n.milestonesHit) lines.push({ label: `Milestone: ${m.at} in`, cents: m.cents })
  for (const b of boothsEarned) {
    lines.push({ label: `${b.boothName ?? 'Booth'} arrived · ${s.boothPct}% of ${whole(b.prepaidCents)}`, cents: b.cents })
  }
  const boothsCents = boothsEarned.reduce((a, b) => a + b.cents, 0)
  const counted = n.heads.filter(h => h.counted).reverse().slice(0, 6)
  const weekCents = v.week.totalCents + v.carriedCents
  const credit = creditValue(weekCents, s)
  return {
    night: v.today,
    nightLabel: nightLabel(v.today),
    venues: [...new Set(v.rows.filter(r => r.night === v.today).map(r => r.venueName).filter(Boolean))].slice(0, 3),
    earns: v.earns,
    inCount: n.inCount,
    onList: n.onList,
    totalCents: n.totalCents + boothsCents,
    lines,
    milestones: s.milestones.map(m => ({ ...m, hit: n.inCount >= m.at })),
    next: n.next,
    booths: tonightBooths.map(b => ({
      name: `${b.guestName}${b.boothName ? ` · ${b.boothName}` : ''}`,
      sub: `${b.venueName}${b.prepaidCents ? ` · ${whole(b.prepaidCents)} prepaid` : ''}`,
      cents: v.earns ? b.cents : 0,
      state: b.dead ? 'Cancelled' : b.arrivedAt ? `Arrived ${clockLabel(b.arrivedAt)}` : 'Not here yet',
      earned: b.earned, dead: b.dead,
    })),
    boothsAvailable: v.booths.available,
    justIn: counted.map(h => ({
      name: h.row.people > 1 ? `${h.row.guestName} and ${h.row.people - 1} ${h.row.people === 2 ? 'friend' : 'friends'}` : h.row.guestName,
      when: clockLabel(h.row.checkedInAt!),
      cents: h.cents ?? 0,
    })),
    heldBack: n.held.length,
    tier: n.tier,
    rateCents: n.rateCents,
    nextTier: n.nextTier ? { name: n.nextTier.name, toGo: n.nextTier.toGo, rateCents: n.nextTier.rateCents } : null,
    weekCents,
    weekCreditCents: credit,
    weekPoints: s.creditAsVipPoints ? creditPoints(credit, s) : null,
    updatedAt: now.toISOString(),
  }
}

// ── The boards: tonight's, and the tier window's ───────────────────────────

export type { BoardRow } from './board'

/** How long one read of the boards is shared. Every open Tonight screen asks every 15 seconds; they don't each need their own read. */
const BOARDS_TTL_MS = 20_000
let boardsMemo: { key: string; at: number; boards: Promise<Boards> } | null = null

/**
 * Both leaderboards, from one read of every promoter's list over the tier
 * window. Shared for 20 seconds within a server instance, so a busy night is
 * one read every 20 seconds and not one per phone. A failed read is never
 * kept: the next ask tries again.
 */
export function loadBoards(db: Db, settings: PaySettings, steps: { name: TierName; min: number }[], today: string, now: number = Date.now()): Promise<Boards> {
  const key = JSON.stringify([today, settings, steps])
  if (boardsMemo && boardsMemo.key === key && now - boardsMemo.at < BOARDS_TTL_MS) return boardsMemo.boards
  const boards = (async () => {
    // A suspended account keeps its history but isn't put up on the board.
    const promoters = (await loadPromoters(db, today)).filter(p => p.status === 'approved')
    const people = new Map(promoters.map(p => [p.id, { mobile: p.mobile, email: p.email }]))
    const rows = await loadFeed(db, { from: feedFrom(today, settings), to: today, people })
    return buildBoards(promoters, rows, settings, steps, today)
  })()
  const memo = { key, at: now, boards }
  boardsMemo = memo
  boards.catch(() => { if (boardsMemo === memo) boardsMemo = null })
  return boards
}

/** Everybody, staff included, with a guest counted in the tier window, most first. */
export async function buildBoard(db: Db, settings: PaySettings, steps: { name: TierName; min: number }[], today: string): Promise<BoardRow[]> {
  return (await loadBoards(db, settings, steps, today)).month
}

/**
 * Tonight for the live screen, leaderboards included. `board` is null when
 * the boards couldn't be read: the screen says so and the rest still shows.
 */
export async function tonightWithBoard(db: Db, v: PromoterView, now: Date = new Date()): Promise<TonightJson> {
  const boards = await loadBoards(db, v.settings, v.steps, v.today).catch(() => null)
  return { ...tonightJson(v, now), board: boards ? boardJson(boards, v.promoter.id, v.settings) : null }
}
