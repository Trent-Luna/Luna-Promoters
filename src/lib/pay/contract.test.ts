import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cleanWeek } from './admin'

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

describe('promoter pay: the guard rails', () => {
  const sql = read('supabase/migrations/0063_promoter_pay.sql')

  it('every pay table has row level security on, and pay starts switched off', () => {
    for (const t of ['promoter_pay_settings', 'promoter_pay_weeks', 'promoter_pay_choices', 'promoter_payouts']) {
      expect(sql).toContain(`create table if not exists public.${t}`)
      expect(sql).toContain(`alter table public.${t}`)
      expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`))
    }
    expect(sql).toMatch(/live\s+boolean not null default false/)
  })

  it('the migration adds tables only: nothing existing is altered and no trigger sits on the door', () => {
    expect(sql).not.toMatch(/alter table public\.(promoters|guest_registrations|check_ins|events|guests)\b/)
    expect(sql).not.toMatch(/create (or replace )?trigger/i)
    expect(sql).not.toMatch(/drop table|truncate|delete from/i)
  })

  it('a promoter can only ever be themselves on the live route and the choice', () => {
    const route = read('src/app/api/promoter/tonight/route.ts')
    // The id comes from the session; ?as= is honoured for admins alone.
    expect(route).toContain("hasRole(s, 'admin') && !!as && UUID.test(as)")
    expect(route).toContain("hasRole(s, 'promoter') ? s.promoterId : null")
    const choice = read('src/app/promoter/earnings/actions.ts')
    expect(choice).not.toMatch(/formData\.get\('promoter/)
    expect(choice).toContain('promoter_id: s.promoterId')
  })

  it('every admin payout action checks for an admin before it touches the service client', () => {
    const src = read('src/app/admin/payouts/actions.ts')
    const actions = src.split(/\nexport async function /).slice(1)
    expect(actions.length).toBeGreaterThanOrEqual(6)
    for (const a of actions) expect(a.slice(0, 200)).toContain('await admin()')
    expect(src.match(/createServiceClient\(\)/g)?.length).toBe(1)
  })

  it('until pay is live, a promoter gets the old dashboard', () => {
    const page = read('src/app/promoter/page.tsx')
    expect(page).toContain('if (!v.newApp) return <LegacyDashboard s={v.session} />')
    expect(read('src/app/promoter/viewer.ts')).toContain('newApp: pay.ready && (pay.settings.live || preview)')
  })
})

describe('the week an admin asks for', () => {
  it('is the Monday of that week, never a week that has not started', () => {
    expect(cleanWeek('2026-12-09', '2026-12-13')).toBe('2026-12-07')
    expect(cleanWeek('2026-11-30', '2026-12-13')).toBe('2026-11-30')
    expect(cleanWeek('2027-01-04', '2026-12-13')).toBe('2026-12-07')
    expect(cleanWeek(undefined, '2026-12-13')).toBe('2026-12-07')
    expect(cleanWeek("x'; drop", '2026-12-13')).toBe('2026-12-07')
    expect(cleanWeek('2026-13-45', '2026-12-13')).toBe('2026-12-07')
  })
})
