import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PromoterWeek } from '../whats-on'
import { vipShareBody, vipSignature } from '../pay/vip'
import { SHARE_POINTS, shareable, summarise } from './logic'
import { loadShares, recordShare, sendShares } from './store'

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')
const PID = '11111111-2222-4333-8444-555555555555'
const club = { name: 'Eclipse', slug: 'eclipse', key: 'eclipse', page: 'https://x/on/eclipse' }
const week = { featured: [{ venue: 'eclipse', title: 'Saturday', subtitle: null, date: '2027-01-02', until: null, when: '', image: null, tag: null, club }], nights: [] } as PromoterWeek
const event = { venueKey: 'eclipse', venueName: 'Eclipse', night: '2027-01-02' }

/** The one table, with its unique key, and the handful of calls the store makes. */
function fakeDb(missing = false) {
  const rows: any[] = []
  const from = () => {
    const f: ((r: any) => boolean)[] = []
    let op: any = null
    let max = Infinity
    const q: any = {
      select: () => q, order: () => q,
      eq: (k: string, v: any) => { f.push(r => r[k] === v); return q },
      or: () => { f.push(r => r.vip_status !== 'sent'); return q },
      limit: (n: number) => { max = n; return q },
      update: (v: any) => { op = ['update', v]; return q },
      upsert: (v: any) => { op = ['upsert', v]; return q },
      then: (ok: any, no: any) => Promise.resolve((() => {
        if (missing) return { data: null, error: { message: 'no such table' } }
        if (op?.[0] === 'upsert') {
          const v = op[1]
          if (rows.some(r => r.promoter_id === v.promoter_id && r.venue_key === v.venue_key && r.night === v.night)) return { data: [], error: null }
          const row = { id: `00000000-0000-4000-8000-${String(rows.length).padStart(12, '0')}`, vip_status: null, ...v }
          rows.push(row); return { data: [row], error: null }
        }
        const hit = rows.filter(r => f.every(x => x(r))).slice(0, max)
        if (op) hit.forEach(r => Object.assign(r, op[1]))
        return { data: hit, error: null }
      })()).then(ok, no),
    }
    return q
  }
  return { db: { from } as any, rows }
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const link = (answer: (body: any) => [number, any]) => {
  vi.stubEnv('LUNA_VIP_API_URL', 'https://vip.example')
  vi.stubEnv('PROMOTER_PAY_VIP_KEY', 'test-only-not-a-real-key-0123456789abcdef')
  const calls: any[] = []
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o: any) => {
    const b = JSON.parse(o.body); calls.push(b)
    const [status, json] = answer(b)
    return new Response(JSON.stringify(json), { status })
  }))
  return calls
}

describe('points for sharing', () => {
  it('is 50 points', () => expect(SHARE_POINTS).toBe(50))

  it("only counts one of this week's posters, with the feed's names", () => {
    expect(shareable(week, 'eclipse', '2027-01-02')).toEqual(event)
    for (const [v, n] of [['eclipse', '2027-01-03'], ['pump', '2027-01-02'], [null, '2027-01-02'], [{}, []]]) expect(shareable(week, v, n)).toBeNull()
    expect(shareable(null, 'eclipse', '2027-01-02')).toBeNull()
  })

  it('earns once per club per night, however often it is shared', async () => {
    const { db, rows } = fakeDb()
    expect(await recordShare(db, PID, event)).toBe('earned')
    expect(await recordShare(db, PID, event)).toBe('already')
    expect(await recordShare(db, PID, { ...event, night: '2027-01-09' })).toBe('earned')
    expect(rows).toHaveLength(2)
    expect((await loadShares(db, PID))).toMatchObject({ total: 100, sent: 0, waiting: 100 })
  })

  it('is off, quietly, until the table is there', async () => {
    const { db } = fakeDb(true)
    expect(await loadShares(db, PID)).toBeNull()
    expect(await recordShare(db, PID, event)).toBe('off')
  })

  it('counts what has and has not reached the Luna VIP app', () => {
    expect(summarise([
      { venue_key: 'a', night: 'n', points: 50, vip_status: 'sent' },
      { venue_key: 'b', night: 'n', points: 50, vip_status: 'no_member' },
    ])).toEqual({ total: 100, sent: 50, waiting: 50, earned: ['a|n', 'b|n'] })
  })
})

describe('sending them to the Luna VIP app', () => {
  it('signs a share exactly as the VIP app checks it', () => {
    // Pinned in both repos: backend/tests/test_promoter_pay.py in the Luna repo.
    const body = JSON.stringify(vipShareBody({ shareId: '11111111-2222-3333-4444-555555555555', email: ' Sam@Example.com', points: 50, venue: 'Eclipse', night: '2027-01-02' }))
    expect(vipSignature('test-only-not-a-real-key-0123456789abcdef', '1796896800', body)).toBe('9216c233e10097cc5d460f81f5789a7cda7515d6295af3478e6e47e2c5708541')
  })

  it('keeps them waiting while the link is not set up', async () => {
    const { db, rows } = fakeDb()
    await recordShare(db, PID, event)
    expect(await sendShares(db, PID, 'sam@example.com')).toBe(0)
    expect(rows[0].vip_status).toBeNull()
  })

  it('sends each once, and never again after it is sent', async () => {
    const { db, rows } = fakeDb()
    await recordShare(db, PID, event)
    const calls = link(b => [200, { status: 'credited', points: b.points, ref: 'pts_1' }])
    expect(await sendShares(db, PID, 'sam@example.com')).toBe(50)
    expect(await sendShares(db, PID, 'sam@example.com')).toBe(0)
    expect(calls).toHaveLength(1)
    expect(rows[0]).toMatchObject({ vip_status: 'sent', vip_ref: 'pts_1' })
  })

  it('waits for a Luna VIP account, then sends', async () => {
    const { db, rows } = fakeDb()
    await recordShare(db, PID, event)
    await recordShare(db, PID, { ...event, night: '2027-01-09' })
    const calls = link(() => [404, { status: 'no_member' }])
    expect(await sendShares(db, PID, 'sam@example.com')).toBe(0)
    expect(calls).toHaveLength(1)
    expect(rows[0].vip_status).toBe('no_member')
    link(b => [200, { status: 'credited', points: b.points }])
    expect(await sendShares(db, PID, 'sam@example.com')).toBe(100)
  })
})

describe('the guard rails', () => {
  const sql = read('supabase/migrations/0070_promoter_share_points.sql')
  it('the table is server only, once per club per night, and nothing existing is touched', () => {
    expect(sql).toMatch(/enable row level security/)
    expect(sql).toMatch(/revoke all on public\.promoter_share_points from anon, authenticated/)
    expect(sql).toContain('unique (promoter_id, venue_key, night)')
    expect(sql).not.toMatch(/create policy|drop |truncate|delete from|trigger/i)
    expect(sql.match(/alter table/g)).toHaveLength(1)
  })
  it('a promoter can only earn for themselves', () => {
    const route = read('src/app/api/promoter/share/route.ts')
    expect(route).toContain('recordShare(db, s.promoterId, event)')
    expect(route).toContain("me?.status !== 'approved'")
    expect(route).not.toMatch(/body\??\.(promoter|points|email)/)
    expect(route.indexOf("hasRole(s, 'promoter')")).toBeLessThan(route.indexOf('createServiceClient()'))
  })
  it('only finishing the share sheet earns: not copying, and not saving the poster', () => {
    const ui = read('src/app/promoter/whats-on/promo-actions.tsx')
    expect(ui.match(/void claim\(/g)).toHaveLength(2)
    expect(ui.slice(ui.indexOf('async function save()'))).not.toContain('claim(')
  })
})
