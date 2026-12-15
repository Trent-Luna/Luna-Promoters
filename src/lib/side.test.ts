import { describe, expect, it } from 'vitest'
import { canUseSide, hasBothSides, openingPath, parseSide, sidePath } from './side'

// The admin/promoter switch (Trent, 15 Dec 2026). The rules that matter: only
// a login that is both gets the switch, the remembered side never sends anyone
// somewhere their roles don't reach, and everyone else opens where they always have.

const ADMIN_PROMOTER = ['admin', 'promoter']
const PID = 'p-1'

describe('which sides a login can use', () => {
  it('admin side: admins only', () => {
    expect(canUseSide(['admin'], null, 'admin')).toBe(true)
    expect(canUseSide(['promoter'], PID, 'admin')).toBe(false)
    expect(canUseSide(['venue_manager'], null, 'admin')).toBe(false)
  })
  it('promoter side: the promoter role and a promoter record of their own', () => {
    expect(canUseSide(['promoter'], PID, 'promoter')).toBe(true)
    expect(canUseSide(['promoter'], null, 'promoter')).toBe(false)
    expect(canUseSide(['admin'], PID, 'promoter')).toBe(false)
  })
  it('both sides only for an admin who is also a promoter', () => {
    expect(hasBothSides(ADMIN_PROMOTER, PID)).toBe(true)
    expect(hasBothSides(ADMIN_PROMOTER, null)).toBe(false)
    expect(hasBothSides(['admin'], PID)).toBe(false)
    expect(hasBothSides(['promoter'], PID)).toBe(false)
    expect(hasBothSides(['venue_manager', 'promoter'], PID)).toBe(false)
    expect(hasBothSides([], null)).toBe(false)
  })
})

describe('the remembered side', () => {
  it('reads only the two real values', () => {
    expect(parseSide('admin')).toBe('admin')
    expect(parseSide('promoter')).toBe('promoter')
    for (const bad of ['', 'Admin', 'door', '/admin', null, undefined]) expect(parseSide(bad)).toBeNull()
  })
  it('goes to each side’s home', () => {
    expect(sidePath('admin')).toBe('/admin')
    expect(sidePath('promoter')).toBe('/promoter')
  })
})

describe('where the app opens', () => {
  it('on the promoter side, for a login with both that last switched there', () => {
    expect(openingPath(ADMIN_PROMOTER, PID, 'promoter', '/admin')).toBe('/promoter')
  })
  it('on the admin side once they switch back', () => {
    expect(openingPath(ADMIN_PROMOTER, PID, 'admin', '/admin')).toBe('/admin')
  })
  it('where it always has, with no remembered side', () => {
    expect(openingPath(ADMIN_PROMOTER, PID, undefined, '/admin')).toBe('/admin')
    expect(openingPath(ADMIN_PROMOTER, PID, 'junk', '/admin')).toBe('/admin')
  })
  it('never lets the cookie take anyone somewhere their roles do not reach', () => {
    // A promoter with a hand-set cookie still opens on their own screens.
    expect(openingPath(['promoter'], PID, 'admin', '/promoter')).toBe('/promoter')
    // An admin who is not a promoter never lands on the promoter side.
    expect(openingPath(['admin'], null, 'promoter', '/admin')).toBe('/admin')
    // Venue managers and door staff are untouched.
    expect(openingPath(['venue_manager'], null, 'promoter', '/venue')).toBe('/venue')
    expect(openingPath(['reception'], null, 'admin', '/reception')).toBe('/reception')
  })
})
