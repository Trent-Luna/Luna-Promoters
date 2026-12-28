/**
 * Promoter pay: a whole week, every promoter, for Admin > Payouts. Server
 * only; the page and its actions have checked the viewer is an admin.
 *
 * The same rules (logic.ts) and the same reads (data.ts) as the promoter's
 * own screens, so the figure an admin approves is the figure the promoter
 * watched add up.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  addDays, canEarn, computeWeek, creditPoints, payoutFor, tonightBrisbane, weekStartOf,
  type FeedRow, type Head, type PayAs, type PaySettings, type Payout, type TierName, type WeekResult,
} from './logic'
import {
  feedFrom, loadBooths, loadCarried, loadChoices, loadFeed, loadPayWeeks, loadPayouts, loadPromoters, loadSteps, weekSettings,
  type PayoutRow, type PromoterRow,
} from './data'

import { unapprovedWeeks } from './balance'
import { isDeletedEmail } from '@/lib/account-deletion'

type Db = SupabaseClient<any, any, any>

export interface AdminLine {
  promoter: PromoterRow
  week: WeekResult
  tier: TierName
  choice: PayAs
  carriedCents: number
  payout: Payout
  /** Luna VIP points this line pays, when it is credit and credit is paid as points. */
  points: number | null
  /** Set once the week is approved. */
  row: PayoutRow | null
}

export interface AdminWeek {
  weekStart: string
  weekEnd: string
  today: string
  /** The week's last night is over: it can be approved. */
  finished: boolean
  approved: boolean
  /** Other finished weeks nobody has approved, oldest first. */
  alsoWaiting: string[]
  settings: PaySettings
  boothsAvailable: boolean
  lines: AdminLine[]
  held: { promoter: PromoterRow; head: Head }[]
  totals: { heads: number; earnedCents: number; cashCents: number; creditCents: number; points: number; rolledCents: number }
}

export function cleanWeek(raw: string | undefined | null, today: string): string {
  const thisWeek = weekStartOf(today)
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return thisWeek
  const w = weekStartOf(raw)
  return w > thisWeek ? thisWeek : w
}

export async function buildAdminWeek(db: Db, current: PaySettings, weekRaw?: string | null, now: Date = new Date()): Promise<AdminWeek> {
  const today = tonightBrisbane(now)
  const weekStart = cleanWeek(weekRaw, today)
  const weekEnd = addDays(weekStart, 6)
  const settings = await weekSettings(db, weekStart, current, today)
  const [promoters, { steps }, booths, choices, carried, existing, payWeeks] = await Promise.all([
    loadPromoters(db, weekEnd),
    loadSteps(db),
    loadBooths(null, weekStart, weekEnd),
    loadChoices(db, weekStart),
    loadCarried(db, weekStart),
    loadPayouts(db, { weekStart }),
    loadPayWeeks(db).catch(() => []),
  ])
  const people = new Map(promoters.map(p => [p.id, { mobile: p.mobile, email: p.email }]))
  const rows = await loadFeed(db, { from: feedFrom(weekStart, settings), to: weekEnd, people })
  const mine = new Map<string, FeedRow[]>()
  for (const r of rows) { const l = mine.get(r.promoterId); if (l) l.push(r); else mine.set(r.promoterId, [r]) }
  const paid = new Map(existing.map(r => [r.promoter_id, r]))

  const lines: AdminLine[] = []
  const held: AdminWeek['held'] = []
  for (const p of promoters) {
    const row = paid.get(p.id) ?? null
    const week = computeWeek(p, mine.get(p.id) ?? [], booths.rows, weekStart, settings, steps)
    const carriedCents = row ? row.carried_in_cents : carried.get(p.id) ?? 0
    for (const h of week.held) held.push({ promoter: p, head: h })
    const active = week.heads > 0 || week.booths.length > 0 || carriedCents > 0 || !!row
    // A deleted account keeps what was approved; anything not yet approved is given up.
    if (!active || ((!canEarn(p, settings) || isDeletedEmail(p.email)) && !row)) continue
    const choice = row ? row.pay_as : choices.get(p.id) ?? 'cash'
    const payout = payoutFor(week.totalCents, carriedCents, choice, settings)
    lines.push({
      promoter: p, week, tier: week.tier, choice, carriedCents, payout, row,
      points: choice === 'credit' && settings.creditAsVipPoints ? creditPoints(payout.payCents, settings) : null,
    })
  }
  lines.sort((a, b) => b.week.totalCents - a.week.totalCents || a.promoter.name.localeCompare(b.promoter.name))

  // Once approved, the totals are what was approved, not a fresh sum.
  const t = { heads: 0, earnedCents: 0, cashCents: 0, creditCents: 0, points: 0, rolledCents: 0 }
  for (const l of lines) {
    const r = l.row
    t.heads += r ? r.heads : l.week.heads
    t.earnedCents += r ? r.total_cents : l.week.totalCents
    const as = r ? r.pay_as : l.choice
    const pay = r ? r.pay_cents : l.payout.payCents
    const rolls = r ? r.status === 'rolled' || r.status === 'carried' : l.payout.rolls
    if (rolls) t.rolledCents += r ? r.total_cents + r.carried_in_cents : l.payout.baseCents
    else if (as === 'cash') t.cashCents += pay
    else { t.creditCents += pay; t.points += r ? r.vip_points ?? 0 : l.points ?? 0 }
  }
  return {
    weekStart, weekEnd, today, finished: today > weekEnd, approved: existing.length > 0 || payWeeks.some(x => x.week_start === weekStart && x.status === 'approved'),
    alsoWaiting: unapprovedWeeks(payWeeks, weekStartOf(today)).filter(x => x !== weekStart),
    settings, boothsAvailable: booths.available, lines, held, totals: t,
  }
}
