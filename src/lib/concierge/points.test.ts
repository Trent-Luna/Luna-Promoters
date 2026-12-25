import { describe, expect, it } from 'vitest'
import {
  canRequest, cleanPoints, configFromRow, firstNameOnly, isCredited, ledgerKey, ledgerRowsFor, nextStatuses,
  parseExternalOutcomes, pointsBalance, registrationOutcomes, tierProgress, ZERO_CONFIG, type Outcome, type PointsConfig,
} from './points'
import { canEarn, DEFAULT_SETTINGS } from '@/lib/pay/logic'

const live = (over: Partial<PointsConfig> = {}): PointsConfig => ({
  ...ZERO_CONFIG, live: true,
  pts_guest_checkin: 10, pts_dining_completed: 30, pts_booth_completed: 50, pts_ticket_paid: 5, pts_guest_signup: 2,
  ...over,
})
const P = 'p-1'

describe('config', () => {
  it('defaults to every value 0 and not live', () => {
    expect(ZERO_CONFIG.live).toBe(false)
    for (const [k, v] of Object.entries(ZERO_CONFIG)) if (k !== 'live') expect(v, k).toBe(0)
    expect(configFromRow(null)).toEqual(ZERO_CONFIG)
  })

  it('cleans what a form or row sends', () => {
    expect(cleanPoints('12')).toBe(12)
    expect(cleanPoints('12.9')).toBe(12)
    expect(cleanPoints(-5)).toBe(0)
    expect(cleanPoints('abc')).toBe(0)
    expect(cleanPoints('')).toBe(0)
    expect(cleanPoints(null)).toBe(0)
    expect(cleanPoints(1e9)).toBe(100000)
    const c = configFromRow({ live: 'true', pts_guest_checkin: '7', tier_gold: -1 })
    expect(c.live).toBe(false) // only a real boolean true switches it on
    expect(c.pts_guest_checkin).toBe(7)
    expect(c.tier_gold).toBe(0)
  })
})

describe('ledgerRowsFor', () => {
  const checkIn = (id: string, status = 'checked_in'): Outcome => ({ promoterId: P, sourceType: 'guest_checkin', sourceId: id, status })

  it('credits nothing while the config is not live', () => {
    expect(ledgerRowsFor([checkIn('r1')], { ...live(), live: false })).toEqual([])
  })

  it('is count times flat points per outcome type', () => {
    const rows = ledgerRowsFor([
      checkIn('r1'), checkIn('r2'),
      { promoterId: P, sourceType: 'dining_booking', sourceId: 'b1', status: 'completed' },
      { promoterId: P, sourceType: 'booth_booking', sourceId: 'b2', status: 'attended' },
      { promoterId: P, sourceType: 'ticket', sourceId: 't1', status: 'paid' },
    ], live())
    expect(rows.map(r => [r.source_type, r.points])).toEqual([
      ['guest_checkin', 10], ['guest_checkin', 10], ['dining_booking', 30], ['booth_booking', 50], ['ticket', 5],
    ])
    expect(rows.reduce((s, r) => s + r.points, 0)).toBe(105)
  })

  it('never credits cancelled, no-show, refused or refunded outcomes', () => {
    const rows = ledgerRowsFor([
      checkIn('r1', 'registered'), checkIn('r2', 'no_entry'), checkIn('r3', 'cancelled'),
      { promoterId: P, sourceType: 'dining_booking', sourceId: 'b1', status: 'cancelled' },
      { promoterId: P, sourceType: 'dining_booking', sourceId: 'b2', status: 'no_show' },
      { promoterId: P, sourceType: 'booth_booking', sourceId: 'b3', status: 'confirmed' },
      { promoterId: P, sourceType: 'ticket', sourceId: 't1', status: 'refunded' },
      { promoterId: P, sourceType: 'ticket', sourceId: 't2', status: 'comp' },
    ], live())
    expect(rows).toEqual([])
  })

  it('is idempotent: skips what is already in the ledger and repeats in the batch', () => {
    const first = ledgerRowsFor([checkIn('r1'), checkIn('r2')], live())
    expect(first).toHaveLength(2)
    const again = ledgerRowsFor([checkIn('r1'), checkIn('r2'), checkIn('r3'), checkIn('r3')], live(), first.map(ledgerKey))
    expect(again.map(r => r.source_id)).toEqual(['r3'])
  })

  it('keys on promoter, type and id, so a check-in and a sign-up of one registration are separate', () => {
    const rows = ledgerRowsFor(registrationOutcomes(P, { id: 'r1', status: 'checked_in' }), live())
    expect(rows.map(r => r.source_type)).toEqual(['guest_checkin', 'guest_signup'])
    expect(new Set(rows.map(ledgerKey)).size).toBe(2)
  })

  it('credits a guest list sign-up only once the guest has come', () => {
    expect(ledgerRowsFor(registrationOutcomes(P, { id: 'r1', status: 'registered' }), live())).toEqual([])
  })

  it('still records an outcome at 0 points when Trent has not set a value', () => {
    const rows = ledgerRowsFor([checkIn('r1')], { ...ZERO_CONFIG, live: true })
    expect(rows).toEqual([{ promoter_id: P, source_type: 'guest_checkin', source_id: 'r1', points: 0, occurred_at: null }])
  })

  it('ignores outcomes with no id, no promoter or an unknown type', () => {
    const rows = ledgerRowsFor([
      { promoterId: P, sourceType: 'guest_checkin', sourceId: '', status: 'checked_in' },
      { promoterId: '', sourceType: 'guest_checkin', sourceId: 'x', status: 'checked_in' },
      { promoterId: P, sourceType: 'spend' as any, sourceId: 'x', status: 'paid' },
    ], live())
    expect(rows).toEqual([])
  })

  it('reads status case-insensitively', () => {
    expect(isCredited({ sourceType: 'dining_booking', status: ' Completed ' })).toBe(true)
  })
})

describe('parseExternalOutcomes', () => {
  const codes = new Map([['sam42', 'p-sam']])

  it('keeps bookings and tickets for known concierge codes only', () => {
    const out = parseExternalOutcomes({ outcomes: [
      { code: 'sam42', sourceType: 'dining_booking', sourceId: 'b1', status: 'completed', occurredAt: '2026-12-10T09:00:00Z' },
      { code: 'sam42', sourceType: 'ticket', sourceId: 77, status: 'paid' },
      { code: 'nobody', sourceType: 'dining_booking', sourceId: 'b2', status: 'completed' },
      { code: 'sam42', sourceType: 'guest_checkin', sourceId: 'r1', status: 'checked_in' }, // only from this app's own data
      { code: 'sam42', sourceType: 'booth_booking', sourceId: '', status: 'completed' },
      null, 'junk',
    ] }, codes)
    expect(out).toEqual([
      { promoterId: 'p-sam', sourceType: 'dining_booking', sourceId: 'b1', status: 'completed', occurredAt: '2026-12-10T09:00:00Z' },
      { promoterId: 'p-sam', sourceType: 'ticket', sourceId: '77', status: 'paid', occurredAt: null },
    ])
  })

  it('carries no money: an amount on the way in is never read', () => {
    const out = parseExternalOutcomes({ outcomes: [
      { code: 'sam42', sourceType: 'booth_booking', sourceId: 'b9', status: 'completed', amount_cents: 500000, spend: 9999 },
    ] }, codes)
    expect(Object.keys(out[0]).sort()).toEqual(['occurredAt', 'promoterId', 'sourceId', 'sourceType', 'status'])
    expect(ledgerRowsFor(out, live())[0].points).toBe(50)
  })

  it('treats a missing or odd body as nothing', () => {
    expect(parseExternalOutcomes(null, codes)).toEqual([])
    expect(parseExternalOutcomes({ outcomes: 'x' }, codes)).toEqual([])
  })
})

describe('balance and redemptions', () => {
  it('is earned less what is requested, approved or issued; a rejection gives points back', () => {
    const ledger = [{ points: 500 }, { points: 300 }, { points: 0 }]
    expect(pointsBalance(ledger, [])).toBe(800)
    expect(pointsBalance(ledger, [
      { points_cost: 200, status: 'requested' }, { points_cost: 100, status: 'approved' },
      { points_cost: 50, status: 'issued' }, { points_cost: 400, status: 'rejected' },
    ])).toBe(450)
  })

  it('never shows below 0', () => {
    expect(pointsBalance([], [{ points_cost: 10, status: 'issued' }])).toBe(0)
  })

  it('cannot request a reward the balance does not cover, or one with no cost set', () => {
    expect(canRequest(800, 800)).toBe(true)
    expect(canRequest(799, 800)).toBe(false)
    expect(canRequest(0, 0)).toBe(false)
    expect(canRequest(100, 0)).toBe(false)
  })

  it('moves requested -> approved -> issued, or to rejected, and no further', () => {
    expect(nextStatuses('requested')).toEqual(['approved', 'rejected'])
    expect(nextStatuses('approved')).toEqual(['issued', 'rejected'])
    expect(nextStatuses('issued')).toEqual([])
    expect(nextStatuses('rejected')).toEqual([])
  })
})

describe('tierProgress', () => {
  it('shows no progress at all while every threshold is 0', () => {
    expect(tierProgress(0, ZERO_CONFIG)).toEqual({ configured: false, current: null, next: null, toNext: 0, pct: 0, marks: [] })
    expect(tierProgress(5000, ZERO_CONFIG).configured).toBe(false)
  })

  it('places points on Bronze -> Elite', () => {
    const cfg = { ...ZERO_CONFIG, tier_silver: 1000, tier_gold: 1800, tier_elite: 3000 }
    expect(tierProgress(0, cfg)).toMatchObject({ configured: true, current: 'bronze', next: 'silver', toNext: 1000, pct: 0 })
    expect(tierProgress(1240, cfg)).toMatchObject({ current: 'silver', next: 'gold', toNext: 560, pct: 41 })
    expect(tierProgress(3000, cfg)).toMatchObject({ current: 'elite', next: null, toNext: 0, pct: 100 })
    expect(tierProgress(9000, cfg).pct).toBe(100)
  })

  it('leaves out a tier that is not set, and one that would make the ladder go backwards', () => {
    const cfg = { ...ZERO_CONFIG, tier_silver: 0, tier_gold: 500, tier_elite: 400 }
    const t = tierProgress(100, cfg)
    expect(t.marks.map(m => m.tier)).toEqual(['bronze', 'gold'])
    expect(t).toMatchObject({ current: 'bronze', next: 'gold', toNext: 400 })
  })

  it('handles a Bronze threshold above 0 (no tier until it is reached)', () => {
    const cfg = { ...ZERO_CONFIG, tier_bronze: 100, tier_silver: 200 }
    expect(tierProgress(50, cfg)).toMatchObject({ current: null, next: 'bronze', toNext: 50 })
  })
})

describe('promoter pay', () => {
  it('never pays a concierge cash or credit per head, whatever the pay switches say', () => {
    const everyoneEarns = { ...DEFAULT_SETTINGS, earn: { promoter: true, dj: true, staff: true } }
    expect(canEarn({ category: 'concierge', isStaff: false, isHouse: false }, everyoneEarns)).toBe(false)
    // and nobody else changes
    expect(canEarn({ category: 'promoter', isStaff: false, isHouse: false }, everyoneEarns)).toBe(true)
    expect(canEarn({ category: 'close_friend', isStaff: false, isHouse: false }, everyoneEarns)).toBe(true)
  })
})

describe('firstNameOnly', () => {
  it('keeps the first name and nothing else', () => {
    expect(firstNameOnly('jayden smith')).toBe('Jayden')
    expect(firstNameOnly('  MIA  ')).toBe('Mia')
    expect(firstNameOnly("o'neil")).toBe("O'neil")
    expect(firstNameOnly('Zoë')).toBe('Zoë')
  })

  it('never shows something that looks like contact details', () => {
    expect(firstNameOnly('tom@example.com')).toBe('A guest')
    expect(firstNameOnly('0400123456')).toBe('A guest')
    expect(firstNameOnly('')).toBe('A guest')
    expect(firstNameOnly(null)).toBe('A guest')
  })
})
