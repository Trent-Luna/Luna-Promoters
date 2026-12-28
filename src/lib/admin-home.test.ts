import { describe, expect, it } from 'vitest'
import { buildNeeds, changeWords, healthSteps, notScanning, summariseWeeks, type ListRow } from './admin-home'

const T = '2026-12-19' // a Saturday
const rows = (venueId: string, night: string, n: number, inn: number, house = true): ListRow[] =>
  Array.from({ length: n }, (_, i) => ({ venueId, night, checkedIn: i < inn, house }))

describe('the last seven nights', () => {
  const data = [
    ...rows('eclipse', '2026-12-19', 10, 4), ...rows('eclipse', '2026-12-13', 20, 10, false), // tonight and six nights back
    ...rows('eclipse', '2026-12-12', 30, 6), ...rows('pump', '2026-12-06', 10, 1),            // the seven before
    ...rows('eclipse', '2026-12-05', 99, 99),                                                  // older: ignored
  ]
  const w = summariseWeeks(data, T)

  it('counts tonight and the six nights before, against the seven before that', () => {
    expect(w.now).toEqual({ onList: 30, in: 14, turnedUp: 47, promoterIn: 10, promoterShare: 71 })
    expect(w.before).toMatchObject({ onList: 40, in: 7, turnedUp: 18, promoterIn: 0, promoterShare: 0 })
  })
  it('by venue covers the seven nights before tonight, not tonight', () => {
    expect(w.venues).toEqual([{ venueId: 'eclipse', onList: 50, in: 16 }])
  })
  it('says nothing rather than 0% when nobody was on a list', () => {
    expect(summariseWeeks([], T).now).toEqual({ onList: 0, in: 0, turnedUp: null, promoterIn: 0, promoterShare: null })
  })
})

describe('a venue that is not scanning', () => {
  it('needs a real list and nobody scanned in', () => {
    const v = [{ venueId: 'a', onList: 43, in: 0 }, { venueId: 'b', onList: 50, in: 4 }, { venueId: 'c', onList: 19, in: 0 }, { venueId: 'd', onList: 20, in: 0 }]
    expect(notScanning(v).map(x => x.venueId)).toEqual(['a', 'd'])
  })
})

describe('words', () => {
  it('compares with the seven nights before, or says nothing', () => {
    expect(changeWords(558, 413)).toBe('Up 35% on the seven nights before (413)')
    expect(changeWords(300, 400)).toBe('Down 25% on the seven nights before (400)')
    expect(changeWords(400, 400)).toBe('The same as the seven nights before')
    expect(changeWords(12, 0)).toBeNull()
  })
  it('shows how many approved promoters are working', () => {
    expect(healthSteps({ approved: 414, everSignedUp: 55, active30: 27 })).toEqual([
      { label: 'Approved', count: 414, pct: 100 }, { label: 'Have had a guest sign up', count: 55, pct: 13 },
      { label: 'Had a sign-up in the last 30 days', count: 27, pct: 7 },
    ])
    expect(healthSteps({ approved: 0, everSignedUp: 0, active30: 0 }).map(s => s.pct)).toEqual([0, 0, 0])
  })
})

describe('needs you', () => {
  const none = { pendingPromoters: 0, universityPending: 0, weeksToApprove: [], cashWithoutBank: 0, notScanning: [] }
  it('is empty when nothing is waiting', () => {
    expect(buildNeeds(none)).toEqual([])
  })
  it('lists what is waiting, the door problem first', () => {
    const needs = buildNeeds({ pendingPromoters: 2, universityPending: 1, weeksToApprove: ['2026-12-07'], cashWithoutBank: 3, notScanning: [{ name: 'Mamacita', onList: 43 }] })
    expect(needs.map(n => [n.count, n.what, n.tone])).toEqual([
      [43, "on Mamacita's lists, none scanned in", 'crit'], [1, 'week of promoter pay to approve', 'gold'],
      [3, 'cash payouts without bank details', 'warn'], [2, 'promoters waiting for approval', 'warn'], [1, 'University ID to check', 'warn'],
    ])
    expect(needs[1].href).toBe('/admin/payouts?week=2026-12-07')
  })
  it('counts every week waiting and opens the oldest', () => {
    const [n] = buildNeeds({ ...none, weeksToApprove: ['2026-12-14', '2026-12-21'] })
    expect([n.count, n.what, n.href]).toEqual([2, 'weeks of promoter pay to approve', '/admin/payouts?week=2026-12-14'])
  })
})
