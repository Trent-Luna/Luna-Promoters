import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/auth', () => ({ getSession: async () => null, hasRole: () => false }))

import { freshFetch, joinLook } from './join-look'

const row = (live: boolean) => ({
  id: 1, live, rate_bronze_cents: 100, rate_silver_cents: 150, rate_gold_cents: 200, rate_elite_cents: 200,
  milestones: [{ at: 50, cents: 7500 }], booth_pct: 5, credit_bonus_pct: 50, min_cash_cents: 2000,
  signup_gap_minutes: 30, tier_window_days: 30, earn_promoters: true, earn_djs: true, earn_staff: false,
  credit_as_vip_points: true, vip_points_per_dollar: 100,
})

describe('reading the pay switch for the public pages', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('never accepts a kept copy of the answer', async () => {
    const seen: RequestInit[] = []
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => { seen.push(init ?? {}); return new Response('{}') }))
    await freshFetch('https://example.test/x', { headers: { a: 'b' } })
    expect(seen[0].cache).toBe('no-store')
    expect(seen[0].headers).toEqual({ a: 'b' })
  })

  it('asks the database fresh every time, and follows the switch', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.test')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-key-not-real')
    let live = false
    const caches: (string | undefined)[] = []
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
      caches.push(init?.cache)
      return new Response(JSON.stringify(row(live)), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    expect((await joinLook()).on).toBe(false)
    live = true
    const on = await joinLook()
    expect(on.on).toBe(true)
    expect(on.previewing).toBe(false)
    expect(on.deal.perGuest).toBe('$1–$2')
    expect(caches.length).toBe(2)
    expect(caches.every(c => c === 'no-store')).toBe(true)
  })

  it('stays as it was when the pay tables cannot be read', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.test')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-key-not-real')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: 'PGRST205', message: 'Could not find the table' }), { status: 404, headers: { 'content-type': 'application/json' } })))
    expect((await joinLook()).on).toBe(false)
  })
})
