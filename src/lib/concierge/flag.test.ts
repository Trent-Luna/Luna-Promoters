import { afterEach, describe, expect, it, vi } from 'vitest'
import { conciergeEnabled } from './flag'
import { conciergeDemo } from './demo'
import { ADMIN_GROUPS } from '@/components/AdminNav'
import { CONCIERGE_ADMIN_ITEM, withConciergeNav } from './nav'
import { membershipOptions } from '@/app/memberships/landing'

afterEach(() => { vi.unstubAllEnvs() })

describe('CONCIERGE_ENABLED', () => {
  it('is off unless it is exactly "true"', () => {
    vi.stubEnv('CONCIERGE_ENABLED', '')
    expect(conciergeEnabled()).toBe(false)
    for (const v of ['1', 'TRUE', 'yes', 'on', ' true', 'false']) {
      vi.stubEnv('CONCIERGE_ENABLED', v)
      expect(conciergeEnabled(), v).toBe(false)
    }
    vi.stubEnv('CONCIERGE_ENABLED', 'true')
    expect(conciergeEnabled()).toBe(true)
  })

  it('is off when unset', () => {
    vi.stubEnv('CONCIERGE_ENABLED', undefined as unknown as string)
    expect(conciergeEnabled()).toBe(false)
  })
})

describe('demo fixtures', () => {
  it('can never switch on in a production build', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('CONCIERGE_DEMO', 'true')
    expect(conciergeDemo()).toBe(false)
  })

  it('needs CONCIERGE_DEMO=true outside production', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CONCIERGE_DEMO', '')
    expect(conciergeDemo()).toBe(false)
    vi.stubEnv('CONCIERGE_DEMO', 'true')
    expect(conciergeDemo()).toBe(true)
  })
})

describe('admin menu', () => {
  it('is the very same groups when off', () => {
    expect(withConciergeNav(ADMIN_GROUPS, false)).toBe(ADMIN_GROUPS)
  })

  it('adds Concierge under Members, after Close Friends, when on, without touching ADMIN_GROUPS', () => {
    const before = JSON.stringify(ADMIN_GROUPS)
    const groups = withConciergeNav(ADMIN_GROUPS, true)
    const people = groups.find(g => g.label === 'People')!.items.map(i => i.href)
    expect(people.indexOf('/admin/concierge')).toBe(people.indexOf('/admin/close-friends') + 1)
    expect(groups.find(g => g.label === 'People')!.items.find(i => i.href === '/admin/concierge')).toEqual(CONCIERGE_ADMIN_ITEM)
    expect(JSON.stringify(ADMIN_GROUPS)).toBe(before)
    // once only
    expect(withConciergeNav(groups, true).flatMap(g => g.items).filter(i => i.href === '/admin/concierge')).toHaveLength(1)
  })
})

describe('memberships tiles', () => {
  it('are exactly as before when off', () => {
    const off = membershipOptions(false)
    expect(off.map(o => o.key)).not.toContain('concierge')
    expect(off).toBe(membershipOptions(false))
  })

  it('add Luna Concierge before Staff when on, and leave Close Friends alone', () => {
    const keys = membershipOptions(true).map(o => o.key)
    expect(keys.indexOf('concierge')).toBe(keys.indexOf('staff') - 1)
    expect(keys.filter(k => k !== 'concierge')).toEqual(membershipOptions(false).map(o => o.key))
    const tile = membershipOptions(true).find(o => o.key === 'concierge')!
    expect(tile).toMatchObject({ label: 'Luna Concierge', href: '/memberships/concierge', isNew: true, icon: '🛎️' })
  })
})
