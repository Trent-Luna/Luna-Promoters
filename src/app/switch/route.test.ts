import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// /switch and /dashboard together: the switch remembers the side and goes
// there; the app's start page opens on it. Signed out, or a side the login
// can't use, changes nothing.

const h = vi.hoisted(() => ({
  session: null as null | { roles: string[]; promoterId: string | null },
}))

vi.mock('@/lib/auth', () => ({
  getSession: async () => h.session,
  homeForRoles: (roles: string[]) =>
    roles.includes('admin') ? '/admin' : roles.includes('venue_manager') ? '/venue' : roles.includes('promoter') ? '/promoter' : '/login',
}))

import { GET as switchSide } from './route'
import { GET as dashboard } from '../dashboard/route'

const ORIGIN = 'https://promoter.lunagroup.com.au'
const req = (path: string, cookie?: string) =>
  new NextRequest(`${ORIGIN}${path}`, cookie ? { headers: { cookie } } : undefined)

beforeEach(() => {
  h.session = { roles: ['admin', 'promoter'], promoterId: 'p-1' }
})

describe('/switch', () => {
  it('to the promoter side: remembers it and goes there', async () => {
    const res = await switchSide(req('/switch?to=promoter'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/promoter`)
    const set = res.headers.get('set-cookie') ?? ''
    expect(set).toMatch(/lp_side=promoter/)
    expect(set).toMatch(/HttpOnly/i)
    expect(set).toMatch(/Secure/i)
    expect(set).toMatch(/SameSite=lax/i)
  })
  it('back to the admin side', async () => {
    const res = await switchSide(req('/switch?to=admin'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/admin`)
    expect(res.headers.get('set-cookie') ?? '').toMatch(/lp_side=admin/)
  })
  it('signed out: to sign in, nothing remembered', async () => {
    h.session = null
    const res = await switchSide(req('/switch?to=promoter'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/login`)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
  it('a side the login cannot use: to their usual start, nothing remembered', async () => {
    h.session = { roles: ['admin'], promoterId: null }
    const res = await switchSide(req('/switch?to=promoter'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/dashboard`)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
  it('nonsense: ignored', async () => {
    const res = await switchSide(req('/switch?to=https://evil.example'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/dashboard`)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

describe('/dashboard, where the app opens', () => {
  it('on the side last switched to', async () => {
    const res = await dashboard(req('/dashboard', 'lp_side=promoter'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/promoter`)
  })
  it('on the admin side with nothing remembered', async () => {
    const res = await dashboard(req('/dashboard'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/admin`)
  })
  it('a promoter is never sent to the admin side by a cookie', async () => {
    h.session = { roles: ['promoter'], promoterId: 'p-2' }
    const res = await dashboard(req('/dashboard', 'lp_side=admin'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/promoter`)
  })
  it('signed out: to sign in', async () => {
    h.session = null
    const res = await dashboard(req('/dashboard', 'lp_side=promoter'))
    expect(res.headers.get('location')).toBe(`${ORIGIN}/login`)
  })
})
