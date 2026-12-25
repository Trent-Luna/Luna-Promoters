import type { NavGroup, NavItem } from '@/components/AdminNav'

export const CONCIERGE_ADMIN_ITEM: NavItem = {
  href: '/admin/concierge', label: 'Concierge', icon: 'star', parent: '/admin/members',
}

/**
 * The admin menu with Concierge under People > Members, beside University,
 * Off Campus and Close Friends. Off: the very same `groups` array back, so
 * the menu is exactly as it was. ADMIN_GROUPS itself is never changed.
 */
export function withConciergeNav(groups: NavGroup[], enabled: boolean): NavGroup[] {
  if (!enabled) return groups
  return groups.map(g => {
    if (g.label !== 'People' || g.items.some(i => i.href === CONCIERGE_ADMIN_ITEM.href)) return g
    const items = [...g.items]
    const after = items.findIndex(i => i.href === '/admin/close-friends')
    items.splice(after >= 0 ? after + 1 : items.length, 0, CONCIERGE_ADMIN_ITEM)
    return { ...g, items }
  })
}
