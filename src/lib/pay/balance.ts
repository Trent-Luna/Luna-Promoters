/**
 * What a promoter is owed, across weeks. Pure.
 *
 * Trent, 28 Dec 2026: "why the earnings page keeps resetting". The page
 * showed this week and last week only, and small amounts only roll forward
 * once a week is approved. So with nobody approving, each Monday the figure
 * went back to $0 and a week later the money was off the page altogether.
 *
 * The balance is everything not yet paid: this week so far, every finished
 * week still being checked however old, what rolled over, and what is
 * approved and on its way. It only drops when somebody is paid.
 */
import { addDays, payoutFor, type PayAs, type PaySettings, type Payout } from './logic'

export interface PayWeek { week_start: string; status: string }

/**
 * Finished weeks nobody has approved, oldest first. Pay weeks start with the
 * first one on record; a week with no row at all (nobody opened the app) is
 * still a week people earned in.
 */
export function unapprovedWeeks(weeks: PayWeek[], thisWeek: string): string[] {
  if (!weeks.length) return []
  const done = new Set(weeks.filter(w => w.status === 'approved').map(w => w.week_start))
  const first = weeks.reduce((a, w) => (w.week_start < a ? w.week_start : a), weeks[0].week_start)
  const out: string[] = []
  for (let w = first; w < thisWeek; w = addDays(w, 7)) if (!done.has(w)) out.push(w)
  return out
}

/** The choice that holds for a week: the latest made for it or an earlier one. Cash if never chosen. */
export function choiceFor(choices: { week_start: string; pay_as: PayAs }[], week: string): PayAs {
  let best: { week_start: string; pay_as: PayAs } | null = null
  for (const c of choices) if (c.week_start <= week && (!best || c.week_start > best.week_start)) best = c
  return best?.pay_as ?? 'cash'
}

export interface PayoutMoney { week_start: string; status: string; total_cents: number; carried_in_cents: number }

export interface Projected { weekStart: string; carriedInCents: number; payout: Payout }

/**
 * What each waiting week will come to if they are approved in order, and what
 * then rolls into this week. The same rule approval uses (payoutFor).
 */
export function projectWaiting(
  waiting: { weekStart: string; totalCents: number; choice: PayAs; settings: PaySettings }[], payouts: PayoutMoney[],
): { weeks: Projected[]; intoThisWeekCents: number } {
  const rolled = payouts.filter(p => p.status === 'rolled').sort((a, b) => a.week_start.localeCompare(b.week_start))
  let carry = 0
  const weeks: Projected[] = []
  for (const w of [...waiting].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    // Approval only picks up what rolled from before the week being approved.
    while (rolled.length && rolled[0].week_start < w.weekStart) { const r = rolled.shift()!; carry += r.total_cents + r.carried_in_cents }
    const payout = payoutFor(w.totalCents, carry, w.choice, w.settings)
    weeks.push({ weekStart: w.weekStart, carriedInCents: carry, payout })
    carry = payout.rolls ? payout.baseCents : 0
  }
  for (const r of rolled) carry += r.total_cents + r.carried_in_cents
  return { weeks, intoThisWeekCents: carry }
}

export interface Balance {
  totalCents: number
  thisWeekCents: number
  /** Finished weeks still being checked. */
  waitingCents: number
  /** Approved, under the smallest payout, waiting for a later week. */
  rolledCents: number
  /** Approved and not yet paid. */
  onWayCents: number
}

export function balanceOf(thisWeekCents: number, waitingCents: number[], payouts: PayoutMoney[]): Balance {
  const sum = (st: string) => payouts.filter(p => p.status === st).reduce((a, p) => a + p.total_cents + p.carried_in_cents, 0)
  const waiting = waitingCents.reduce((a, c) => a + c, 0)
  const rolledCents = sum('rolled'), onWayCents = sum('approved')
  return { thisWeekCents, waitingCents: waiting, rolledCents, onWayCents, totalCents: thisWeekCents + waiting + rolledCents + onWayCents }
}
