import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS, boothLine, canEarn, classifyNight, cleanMilestones, clockLabel, computeNight, computeWeek, creditPoints,
  creditValue, ladder, money, nextTier, nightLabel, payoutFor, payDay, roleOf, rowFromSettings, samePerson, settingsFromRow,
  shortName, tierFor, tonightBrisbane, weekNights, weekStartOf,
  type BoothRow, type FeedRow, type PromoterInfo,
} from './logic'

const S = DEFAULT_SETTINGS
const STEPS = ladder(null)
const P: PromoterInfo = { id: 'p1', name: 'Mia Tran', code: 'mia42', category: 'promoter', isStaff: false, isHouse: false, eliteOverride: false }

let seq = 0
/** A guest on p1's list for a night, scanned in at `inAt` (Brisbane clock, that night) or not at all. */
function row(night: string, inAt: string | null, o: Partial<FeedRow> = {}): FeedRow {
  seq++
  return {
    registrationId: `r${String(seq).padStart(5, '0')}`, promoterId: 'p1', guestId: `g${seq}`, guestName: `Guest ${seq}`, venueName: 'Eclipse',
    night, registeredAt: `${night}T02:00:00Z`, // midday Brisbane
    status: inAt ? 'checked_in' : 'registered',
    checkedInAt: inAt ? `${night}T${inAt}:00Z` : null, self: false, people: 1, ...o,
  }
}
const many = (night: string, n: number, o: Partial<FeedRow> = {}) => Array.from({ length: n }, (_, i) => row(night, `12:${String(i % 60).padStart(2, '0')}`, o))

describe('weeks and nights', () => {
  it('a week runs Monday to Sunday', () => {
    expect(weekStartOf('2026-12-12')).toBe('2026-12-07') // Saturday
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07') // Sunday
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14') // Monday
    expect(weekNights('2026-12-07')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
    expect(payDay('2026-12-07')).toBe('2026-12-14')
  })
  it('1am Sunday is still Saturday night; 6am is Sunday', () => {
    expect(tonightBrisbane(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-12') // 1am Sunday Brisbane
    expect(tonightBrisbane(new Date('2026-12-12T19:59:00Z'))).toBe('2026-12-12') // 5:59am
    expect(tonightBrisbane(new Date('2026-12-12T20:00:00Z'))).toBe('2026-12-13') // 6am
    expect(tonightBrisbane(new Date('2026-12-12T12:00:00Z'))).toBe('2026-12-12') // 10pm Saturday
  })
  it('labels', () => {
    expect(nightLabel('2026-12-12')).toBe('Sat 12 Dec')
    expect(clockLabel('2026-12-12T12:42:00Z')).toBe('10:42pm')
    expect(clockLabel('2026-12-12T14:05:00Z')).toBe('12:05am')
    expect(money(6700)).toBe('$67.00')
    expect(money(123456)).toBe('$1,234.56')
  })
})

describe('who earns', () => {
  it('promoters and DJs earn, staff and the house link do not', () => {
    expect(canEarn({ category: 'promoter', isStaff: false, isHouse: false }, S)).toBe(true)
    expect(canEarn({ category: 'dj', isStaff: false, isHouse: false }, S)).toBe(true)
    expect(canEarn({ category: 'staff', isStaff: false, isHouse: false }, S)).toBe(false)
    expect(canEarn({ category: 'promoter', isStaff: true, isHouse: false }, S)).toBe(false)
    expect(canEarn({ category: null, isStaff: false, isHouse: false }, S)).toBe(true)
  })
  it('the house link never earns, whatever the switches say', () => {
    const all = { ...S, earn: { promoter: true, dj: true, staff: true } }
    expect(roleOf({ category: 'promoter', isStaff: false, isHouse: true })).toBe('house')
    expect(canEarn({ category: 'promoter', isStaff: false, isHouse: true }, all)).toBe(false)
    expect(canEarn({ category: 'staff', isStaff: true, isHouse: false }, all)).toBe(true)
  })
})

describe('tiers', () => {
  it('bronze under 20, silver from 20, gold from 50', () => {
    expect(tierFor(0, STEPS, false)).toBe('bronze')
    expect(tierFor(19, STEPS, false)).toBe('bronze')
    expect(tierFor(20, STEPS, false)).toBe('silver')
    expect(tierFor(49, STEPS, false)).toBe('silver')
    expect(tierFor(50, STEPS, false)).toBe('gold')
    expect(tierFor(3, STEPS, true)).toBe('elite')
  })
  it('reads the tiers table and leaves invite-only tiers off the ladder', () => {
    const t = [
      { name: 'gold', min_guests: 60, max_guests: null, invite_only: false },
      { name: 'elite', min_guests: null, max_guests: null, invite_only: true },
      { name: 'bronze', min_guests: 0, max_guests: 24, invite_only: false },
      { name: 'silver', min_guests: 25, max_guests: 59, invite_only: false },
    ]
    expect(ladder(t)).toEqual([{ name: 'bronze', min: 0 }, { name: 'silver', min: 25 }, { name: 'gold', min: 60 }])
  })
  it('says what the next tier takes', () => {
    expect(nextTier(17, STEPS, false)).toEqual({ name: 'silver', toGo: 3, min: 20 })
    expect(nextTier(50, STEPS, false)).toBeNull()
    expect(nextTier(2, STEPS, true)).toBeNull()
  })
})

describe('which guests count', () => {
  it('holds back a sign-up made in the queue', () => {
    const late = row('2026-12-12', '12:00', { registeredAt: '2026-12-12T11:45:00Z' })
    const ok = row('2026-12-12', '12:00', { registeredAt: '2026-12-12T11:30:00Z' })
    const [a, b] = classifyNight([late, ok], S)
    expect([a.counted, a.reason]).toEqual([false, 'gap'])
    expect(b.counted).toBe(true)
  })
  it('counts a guest once a night, and never the promoter', () => {
    const first = row('2026-12-12', '11:00', { guestId: 'same' })
    const again = row('2026-12-12', '12:00', { guestId: 'same' })
    const me = row('2026-12-12', '12:30', { self: true })
    const heads = classifyNight([again, first, me], S)
    expect(heads.map(h => [h.row.registrationId, h.counted, h.reason])).toEqual([
      [first.registrationId, true, undefined], [again.registrationId, false, 'duplicate'], [me.registrationId, false, 'self'],
    ])
  })
  it('ignores guests who are not in', () => {
    expect(classifyNight([row('2026-12-12', null), row('2026-12-12', null, { status: 'no_entry' })], S)).toEqual([])
  })
  it('a guest held back for the gap can still count on a later pass', () => {
    const queue = row('2026-12-12', '12:00', { guestId: 'x', registeredAt: '2026-12-12T11:50:00Z' })
    const proper = row('2026-12-12', '12:10', { guestId: 'x' })
    expect(classifyNight([queue, proper], S).map(h => h.counted)).toEqual([false, true])
  })
})

describe('a night', () => {
  it('pays a bronze promoter $1 a head with the 10-in milestone', () => {
    const rows = [...many('2026-12-12', 12), row('2026-12-12', null), row('2026-12-12', null)]
    const n = computeNight(P, rows, '2026-12-12', S, STEPS)
    expect(n.inCount).toBe(12)
    expect(n.onList).toBe(14)
    expect(n.headsCents).toBe(1200)
    expect(n.milestonesHit).toEqual([{ at: 10, cents: 1000 }])
    expect(n.totalCents).toBe(2200)
    expect(n.next).toEqual({ at: 25, cents: 3000, toGo: 13 })
    expect(n.tier).toBe('bronze')
    expect(n.oneRate).toBe(true)
  })
  it('the mock-up night: silver, 23 in, $34.50 a head plus $10', () => {
    const rows = [...many('2026-12-05', 20), ...many('2026-12-12', 23)]
    const n = computeNight(P, rows, '2026-12-12', S, STEPS)
    expect(n.tier).toBe('silver')
    expect(n.rateCents).toBe(150)
    expect(n.headsCents).toBe(3450)
    expect(n.milestonesCents).toBe(1000)
    expect(n.totalCents).toBe(4450)
    expect(n.tierCount).toBe(43)
    expect(n.nextTier).toEqual({ name: 'gold', toGo: 7, min: 50, rateCents: 200 })
  })
  it('lifts the rate for the heads after a tier is passed mid-night', () => {
    const n = computeNight(P, [...many('2026-12-05', 18), ...many('2026-12-12', 5)], '2026-12-12', S, STEPS)
    // heads 19 and 20 at bronze, then three at silver
    expect(n.headsCents).toBe(100 + 100 + 150 * 3)
    expect(n.oneRate).toBe(false)
    expect(n.tier).toBe('silver')
  })
  it('the tier looks back 30 days and no further', () => {
    const old = many('2026-11-12', 20)       // 30 days before 12 Dec: outside the window
    const edge = many('2026-11-13', 20)      // 29 days before: inside
    expect(computeNight(P, [...old, row('2026-12-12', '12:00')], '2026-12-12', S, STEPS).headsCents).toBe(100)
    expect(computeNight(P, [...edge, row('2026-12-12', '12:00')], '2026-12-12', S, STEPS).headsCents).toBe(150)
  })
  it('bonus check-ins lift the tier but are never paid', () => {
    const n = computeNight({ ...P, bonusCheckIns: 20 }, many('2026-12-12', 2), '2026-12-12', S, STEPS)
    expect(n.inCount).toBe(2)
    expect(n.headsCents).toBe(300)
  })
  it('counts every person let in on a party pass, at the rate each one lands on', () => {
    const rows = [...many('2026-12-05', 19), row('2026-12-12', '12:00', { people: 3 })]
    const n = computeNight(P, rows, '2026-12-12', S, STEPS)
    expect(n.inCount).toBe(3)
    expect(n.headsCents).toBe(100 + 150 + 150)
    expect(n.heads[0].cents).toBe(400)
  })
  it('pays all three milestones at 50 in', () => {
    const n = computeNight(P, many('2026-12-12', 50), '2026-12-12', S, STEPS)
    expect(n.milestonesCents).toBe(1000 + 3000 + 7500)
    expect(n.next).toBeNull()
  })
  it('staff see their count and earn nothing', () => {
    const n = computeNight({ ...P, category: 'staff' }, many('2026-12-12', 12), '2026-12-12', S, STEPS)
    expect([n.inCount, n.headsCents, n.milestonesCents, n.totalCents, n.next]).toEqual([12, 0, 0, 0, null])
  })
  it("ignores another promoter's rows", () => {
    const n = computeNight(P, [...many('2026-12-12', 3), ...many('2026-12-12', 9, { promoterId: 'p2' })], '2026-12-12', S, STEPS)
    expect(n.inCount).toBe(3)
  })
  it('elite is paid the elite rate from the first head', () => {
    const n = computeNight({ ...P, eliteOverride: true }, many('2026-12-12', 2), '2026-12-12', { ...S, rateCents: { ...S.rateCents, elite: 250 } }, STEPS)
    expect(n.headsCents).toBe(500)
  })
})

const booth = (o: Partial<BoothRow> = {}): BoothRow => ({
  reference: 'LB-1', code: 'MIA42', venueName: 'Eclipse', night: '2026-12-12', boothName: 'Booth 4', guestName: 'Sarah M.', guestCount: 8,
  prepaidCents: 45000, arrivedAt: '2026-12-12T12:15:00Z', dead: false, ...o,
})

describe('booths', () => {
  it('5% of what was prepaid, once the booth arrives', () => {
    expect(boothLine(booth(), S)).toMatchObject({ cents: 2250, earned: true })
    expect(boothLine(booth({ arrivedAt: null }), S)).toMatchObject({ cents: 2250, earned: false })
  })
  it('nothing for a cancelled booth or one with nothing prepaid', () => {
    expect(boothLine(booth({ dead: true }), S)).toMatchObject({ cents: 0, earned: false })
    expect(boothLine(booth({ prepaidCents: 0 }), S)).toMatchObject({ cents: 0, earned: false })
  })
})

describe('a week', () => {
  it('adds heads, milestones and arrived booths for the promoter\'s own code', () => {
    const rows = [...many('2026-12-05', 20), ...many('2026-12-11', 4), ...many('2026-12-12', 23)]
    const booths = [booth(), booth({ reference: 'LB-2', arrivedAt: null, prepaidCents: 60000 }), booth({ reference: 'LB-3', code: 'OTHER' }),
      booth({ reference: 'LB-4', night: '2026-12-19' })]
    const w = computeWeek(P, rows, booths, '2026-12-07', S, STEPS)
    expect(w.heads).toBe(27)
    expect(w.headsCents).toBe(27 * 150)
    expect(w.milestonesCents).toBe(1000)
    expect(w.booths.map(b => b.reference)).toEqual(['LB-1', 'LB-2'])
    expect(w.boothsCents).toBe(2250)
    expect(w.boothsPendingCents).toBe(3000)
    expect(w.totalCents).toBe(4050 + 1000 + 2250)
  })
  it('milestones are per night, not per week', () => {
    const w = computeWeek(P, [...many('2026-12-11', 6), ...many('2026-12-12', 6)], [], '2026-12-07', S, STEPS)
    expect(w.heads).toBe(12)
    expect(w.milestonesCents).toBe(0)
  })
  it('lists what was held back', () => {
    const w = computeWeek(P, [row('2026-12-12', '12:00', { self: true }), row('2026-12-12', '12:05')], [], '2026-12-07', S, STEPS)
    expect(w.held.map(h => h.reason)).toEqual(['self'])
    expect(w.heads).toBe(1)
  })
})

describe('getting paid', () => {
  it('cash is paid as earned; credit is worth 50% more', () => {
    expect(payoutFor(9800, 0, 'cash', S)).toEqual({ payAs: 'cash', baseCents: 9800, payCents: 9800, rolls: false })
    expect(payoutFor(9800, 0, 'credit', S)).toEqual({ payAs: 'credit', baseCents: 9800, payCents: 14700, rolls: false })
    expect(creditValue(1001, S)).toBe(1502)
  })
  it('cash under $20 rolls over; credit never does', () => {
    expect(payoutFor(1500, 0, 'cash', S)).toMatchObject({ payCents: 0, rolls: true })
    expect(payoutFor(1500, 0, 'credit', S)).toMatchObject({ payCents: 2250, rolls: false })
    expect(payoutFor(2000, 0, 'cash', S)).toMatchObject({ payCents: 2000, rolls: false })
  })
  it('what rolled over is added to the next week', () => {
    expect(payoutFor(800, 1500, 'cash', S)).toMatchObject({ baseCents: 2300, payCents: 2300, rolls: false })
    expect(payoutFor(0, 0, 'cash', S)).toMatchObject({ payCents: 0, rolls: false })
  })
  it('credit becomes Luna Points at 100 a dollar, rounded down', () => {
    expect(creditPoints(14700, S)).toBe(14700)
    expect(creditPoints(3000, { ...S, vipPointsPerDollar: 40 })).toBe(1200)
    expect(creditPoints(1502, { ...S, vipPointsPerDollar: 33 })).toBe(495)
    expect(creditPoints(-5, S)).toBe(0)
  })
})

describe('settings', () => {
  it('a row round-trips', () => {
    const s = { ...S, live: true, rateCents: { bronze: 110, silver: 160, gold: 210, elite: 260 }, boothPct: 7.5, creditAsVipPoints: false, vipPointsPerDollar: 80 }
    expect(settingsFromRow(rowFromSettings(s))).toEqual(s)
  })
  it('missing or absent rows are the defaults, with pay off', () => {
    expect(settingsFromRow(null)).toEqual(S)
    expect(settingsFromRow({}).live).toBe(false)
    expect(settingsFromRow({ live: 'yes' }).live).toBe(false)
  })
  it('milestones are cleaned and sorted', () => {
    expect(cleanMilestones([{ at: 25, cents: 3000 }, { at: 10, cents: 1000 }, { at: 0, cents: 5 }, { at: 5, cents: -1 }, null, 'x'])).toEqual([
      { at: 10, cents: 1000 }, { at: 25, cents: 3000 },
    ])
    expect(cleanMilestones('nope')).toEqual([])
    expect(settingsFromRow({ milestones: [] }).milestones).toEqual([])
  })
})

describe('people', () => {
  it('never shows a full surname', () => {
    expect(shortName('Jess', 'Morgan')).toBe('Jess M.')
    expect(shortName('Jess', null)).toBe('Jess')
    expect(shortName('', '')).toBe('Guest')
  })
  it('knows the promoter on their own list by mobile or email', () => {
    expect(samePerson({ mobile: '0412 345 678' }, { mobile: '+61412345678' })).toBe(true)
    expect(samePerson({ email: 'Mia@Example.com ' }, { email: 'mia@example.com' })).toBe(true)
    expect(samePerson({ mobile: '0412345678', email: 'a@b.c' }, { mobile: '0499999999', email: 'x@y.z' })).toBe(false)
    expect(samePerson({ mobile: '', email: '' }, { mobile: null, email: null })).toBe(false)
  })
})
