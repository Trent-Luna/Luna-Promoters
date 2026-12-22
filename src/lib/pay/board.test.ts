import { describe, expect, it } from 'vitest'
import { aboutCents, boardJson, boardLines, buildBoards } from './board'
import { DEFAULT_SETTINGS, ladder, type FeedRow, type PaySettings, type PromoterInfo } from './logic'

const S: PaySettings = {
  ...DEFAULT_SETTINGS,
  rateCents: { bronze: 100, silver: 150, gold: 200, elite: 200 },
  milestones: [{ at: 10, cents: 1000 }, { at: 25, cents: 3000 }],
  earn: { promoter: true, dj: true, staff: false },
}
const STEPS = ladder(null)
const TODAY = '2026-12-16'

const who = (id: string, name: string, o: Partial<PromoterInfo> = {}): PromoterInfo =>
  ({ id, name, code: id, category: 'promoter', isStaff: false, isHouse: false, eliteOverride: false, ...o })

let seq = 0
/** `n` guests on a promoter's list for a night, all scanned in well after signing up. */
function ins(promoterId: string, night: string, n: number, o: Partial<FeedRow> = {}): FeedRow[] {
  return Array.from({ length: n }, () => {
    seq++
    return {
      registrationId: `r${String(seq).padStart(6, '0')}`, promoterId, guestId: `g${seq}`, guestName: `Guest ${seq}`, venueName: 'Eclipse',
      night, registeredAt: `${night}T02:00:00Z`, status: 'checked_in', checkedInAt: `${night}T12:00:00Z`, self: false, people: 1, ...o,
    }
  })
}

describe('about what a count pays', () => {
  it('is every guest at the one rate plus each night\'s milestones', () => {
    // 12 in one night: 12 × $1.50 + the 10-in milestone ($10).
    expect(aboutCents([12], 'silver', S)).toBe(12 * 150 + 1000)
    // Milestones are per night: 6 + 6 reaches none, 25 reaches both.
    expect(aboutCents([6, 6], 'silver', S)).toBe(12 * 150)
    expect(aboutCents([25], 'gold', S)).toBe(25 * 200 + 1000 + 3000)
  })
  it('is nothing for nobody', () => {
    expect(aboutCents([], 'bronze', S)).toBe(0)
  })
})

describe('the boards', () => {
  const people = [who('a', 'Ava Stone'), who('b', 'Ben Li'), who('c', 'Cal Reed'), who('staff', 'Sam Page', { category: 'staff' })]
  const rows = [
    ...ins('a', '2026-12-05', 20), ...ins('a', TODAY, 2),
    ...ins('b', TODAY, 7),
    ...ins('c', '2026-12-12', 7),
    ...ins('staff', TODAY, 30),
  ]
  const b = buildBoards(people, rows, S, STEPS, TODAY)

  it('tonight ranks only tonight\'s guests', () => {
    expect(b.tonight.map(r => [r.name, r.count, r.rank])).toEqual([['Sam P.', 30, 1], ['Ben L.', 7, 2], ['Ava S.', 2, 3]])
  })
  it('the month ranks the whole window, and the same count shares a place', () => {
    expect(b.month.map(r => [r.name, r.count, r.rank])).toEqual([['Sam P.', 30, 1], ['Ava S.', 22, 2], ['Ben L.', 7, 3], ['Cal R.', 7, 3]])
  })
  // Trent, 22 Dec 2026: "include staff and me".
  it('staff are ranked and marked, with no dollar figure while they are not paid per head', () => {
    expect(b.month[0]).toMatchObject({ promoterId: 'staff', staff: true, aboutCents: 0 })
    expect(b.tonight[0]).toMatchObject({ promoterId: 'staff', staff: true, aboutCents: 0 })
    expect(b.month.filter(r => r.staff)).toHaveLength(1)
  })
  it('staff get a figure once staff pay is switched on', () => {
    const on = buildBoards(people, rows, { ...S, earn: { ...S.earn, staff: true } }, STEPS, TODAY)
    expect(on.month[0].aboutCents).toBeGreaterThan(0)
  })
  it('a house link is never ranked', () => {
    const h = buildBoards([who('h', 'Luna House', { category: 'staff', isStaff: true, isHouse: true })], ins('h', TODAY, 5), S, STEPS, TODAY)
    expect(h).toEqual({ tonight: [], month: [] })
  })
  it('shows first name and initial, never a surname', () => {
    expect(JSON.stringify(b)).not.toMatch(/Stone|Reed/)
  })
  it('the month figure is the count at today\'s rate with each night\'s milestones', () => {
    const ava = b.month.find(r => r.promoterId === 'a')!
    expect(ava.aboutCents).toBe(aboutCents([20, 2], ava.tier, S))
  })
  it('a guest held back does not count on either board', () => {
    const held = buildBoards([who('a', 'Ava Stone')], [...ins('a', TODAY, 3), ...ins('a', TODAY, 2, { self: true })], S, STEPS, TODAY)
    expect(held.tonight[0].count).toBe(3)
    expect(held.month[0].count).toBe(3)
  })
  it('is empty, not an error, when nobody is in', () => {
    expect(buildBoards(people, [], S, STEPS, TODAY)).toEqual({ tonight: [], month: [] })
  })
})

describe('what a promoter is sent', () => {
  const people = Array.from({ length: 14 }, (_, i) => who(`p${i}`, `Person${i} Last${i}`))
  const rows = people.flatMap((p, i) => ins(p.id, TODAY, 20 - i))
  const b = buildBoards(people, rows, S, STEPS, TODAY)

  it('the top ten, with their own row underneath when they are further down', () => {
    const lines = boardLines(b.tonight, 'p13')
    expect(lines).toHaveLength(11)
    expect(lines[10]).toMatchObject({ rank: 14, me: true })
    expect(lines.filter(l => l.me)).toHaveLength(1)
  })
  it('no extra row when they are already in the ten, or not on the board', () => {
    expect(boardLines(b.tonight, 'p2')).toHaveLength(10)
    expect(boardLines(b.tonight, 'p2')[2].me).toBe(true)
    expect(boardLines(b.tonight, 'nobody').some(l => l.me)).toBe(false)
  })
  it('carries no promoter ids', () => {
    const json = boardJson(b, 'p0', S)
    expect(JSON.stringify(json)).not.toContain('promoterId')
    expect(json.windowDays).toBe(S.tierWindowDays)
  })
})
