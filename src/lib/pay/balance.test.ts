import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { balanceOf, choiceFor, projectWaiting, unapprovedWeeks } from './balance'
import { DEFAULT_SETTINGS as S } from './logic'

const wk = (weekStart: string, totalCents: number, choice: 'cash' | 'credit' = 'cash') => ({ weekStart, totalCents, choice, settings: S })
const pay = (week_start: string, status: string, total_cents: number, carried_in_cents = 0) => ({ week_start, status, total_cents, carried_in_cents })

describe('weeks nobody has approved', () => {
  it('are every finished week since pay began, however old, oldest first', () => {
    const rows = [{ week_start: '2026-11-30', status: 'open' }, { week_start: '2026-12-07', status: 'approved' }, { week_start: '2026-12-14', status: 'open' }, { week_start: '2026-12-28', status: 'open' }]
    // 21 Dec has no row at all: still a week people earned in.
    expect(unapprovedWeeks(rows, '2026-12-28')).toEqual(['2026-11-30', '2026-12-14', '2026-12-21'])
  })
  it('never include the week under way, or anything before pay began', () => {
    expect(unapprovedWeeks([{ week_start: '2026-12-28', status: 'open' }], '2026-12-28')).toEqual([])
    expect(unapprovedWeeks([], '2026-12-28')).toEqual([])
  })
})

describe('the balance', () => {
  it('does not go back to nothing on a Monday (28 Dec 2026: $2 and $4 earned, neither week approved)', () => {
    expect(balanceOf(0, [200, 400], [])).toEqual({ totalCents: 600, thisWeekCents: 0, waitingCents: 600, rolledCents: 0, onWayCents: 0 })
  })
  it('stays the same when a week is approved, and drops only when it is paid', () => {
    expect(balanceOf(0, [400], [pay('2026-12-14', 'rolled', 200)]).totalCents).toBe(600)
    expect(balanceOf(0, [], [pay('2026-12-14', 'carried', 200), pay('2026-12-21', 'rolled', 400, 200)]).totalCents).toBe(600)
    expect(balanceOf(0, [], [pay('2026-12-14', 'carried', 1800), pay('2026-12-21', 'approved', 200, 1800)]).totalCents).toBe(2000)
    expect(balanceOf(0, [], [pay('2026-12-14', 'carried', 1800), pay('2026-12-21', 'paid', 200, 1800)]).totalCents).toBe(0)
  })
})

describe('what waiting weeks will come to', () => {
  it('small weeks roll forward until they reach the smallest payout', () => {
    const p = projectWaiting([wk('2026-12-21', 200), wk('2026-12-14', 1800)], [])
    expect(p.weeks.map(w => [w.weekStart, w.carriedInCents, w.payout.rolls, w.payout.payCents])).toEqual([['2026-12-14', 0, true, 0], ['2026-12-21', 1800, false, 2000]])
    expect(p.intoThisWeekCents).toBe(0)
  })
  it('what never reaches it lands in this week', () => {
    expect(projectWaiting([wk('2026-12-14', 200), wk('2026-12-21', 400)], []).intoThisWeekCents).toBe(600)
  })
  it('credit is paid whatever its size, so nothing rolls', () => {
    expect(projectWaiting([wk('2026-12-14', 200), wk('2026-12-21', 400, 'credit')], []).intoThisWeekCents).toBe(0)
  })
  it('a later week approved first is not pulled back into an older one', () => {
    const p = projectWaiting([wk('2026-12-14', 200)], [pay('2026-12-21', 'rolled', 400)])
    expect(p.weeks[0].carriedInCents).toBe(0)
    expect(p.intoThisWeekCents).toBe(600)
  })
})

it('a week keeps the last choice made for it or before it', () => {
  const c = [{ week_start: '2026-12-21', pay_as: 'credit' as const }, { week_start: '2026-12-07', pay_as: 'cash' as const }]
  expect([choiceFor(c, '2026-12-14'), choiceFor(c, '2026-12-28'), choiceFor([], '2026-12-28')]).toEqual(['cash', 'credit', 'cash'])
})

it('a promoter can only choose for this week or one still open', () => {
  const src = readFileSync(new URL('../../app/promoter/earnings/actions.ts', import.meta.url), 'utf8')
  expect(src).toContain('week !== thisWeek && !unapprovedWeeks(await loadPayWeeks(db), thisWeek).includes(week)')
})
