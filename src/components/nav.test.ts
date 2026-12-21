import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { ADMIN_GROUPS, ADMIN_NAV, fullSize, groupLabelFor, groupsFor, sectionFor, tabsFor } from './AdminNav'
import { VENUE_NAV } from './nav'

/**
 * One nav, not two.
 *
 * The bug this exists to prevent: the admin sidebar is hidden below `lg`, and
 * the mobile top bar rendered a separate hand-written list of four items —
 * Overview, Promoters, Guests, Door. On a phone those four were the only way to
 * reach anything, so twelve admin pages were not merely buried, they were
 * unreachable.
 *
 * The list had been correct once. It drifted because every page added to
 * ADMIN_GROUPS afterwards had to be remembered in a second place, and nothing
 * failed when it wasn't. These tests fail instead.
 */

const shell = readFileSync(path.resolve(__dirname, 'AppShell.tsx'), 'utf8')
const adminNav = readFileSync(path.resolve(__dirname, 'AdminNav.tsx'), 'utf8')

/** Strips comments, so a rule matches code rather than the prose about it. */
function codeOnly(source: string): string {
  return source
    .split('\n')
    .filter(l => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*'))
    .join('\n')
}

describe('admin navigation', () => {
  it('renders the same groups on mobile as in the sidebar', () => {
    // Two occurrences: the desktop sidebar and the mobile disclosure both
    // render <NavGroups groups={groups}> from the one `groups` value. If either
    // stops using it, one of them is being fed from somewhere else.
    const uses = codeOnly(shell).match(/<NavGroups groups=\{groups\}/g) ?? []
    expect(uses.length).toBe(2)
    // and there is exactly one place that decides what `groups` is
    expect((codeOnly(shell).match(/groupsFor\(nav\)/g) ?? []).length).toBe(1)
  })

  it('has no second navigation list to fall out of step', () => {
    const code = codeOnly(adminNav)
    // The specific thing that broke. A condensed set may exist again one day,
    // but it has to be DERIVED from ADMIN_GROUPS, not retyped as hrefs.
    expect(code).not.toMatch(/ADMIN_NAV_MOBILE/)
    const literalHrefLists = code.match(/:\s*NavItem\[\]\s*=\s*\[/g) ?? []
    expect(literalHrefLists.length).toBe(0)
  })

  it('reaches every admin page from a phone', () => {
    // Every item in the grouped nav must be in the flat nav. The mobile
    // disclosure lists the sections and each section's pages are the tabs
    // across the top of the page, so this is the list a phone can reach.
    const grouped = ADMIN_GROUPS.flatMap(g => g.items).map(i => i.href)
    expect(ADMIN_NAV.map(i => i.href)).toEqual(grouped)

    // The twelve that were unreachable. Named explicitly, because "the counts
    // match" would still pass if somebody deleted a page from both lists.
    for (const href of [
      '/admin/mylink', '/admin/summary', '/admin/university', '/admin/guestlists',
      '/admin/events', '/admin/whats-on', '/admin/blackout', '/admin/venues', '/admin/staff',
      '/admin/leaderboards', '/admin/exports', '/admin/tiers',
    ]) {
      expect(grouped).toContain(href)
    }
  })

  it('does not hide the mobile menu behind JavaScript', () => {
    // AppShell is a server component. A client-side drawer would need
    // hydration; a native <details> works before any JS loads, which matters
    // for a door team on a phone inside a venue.
    expect(shell).toMatch(/<details/)
    expect(shell).not.toMatch(/'use client'/)
  })

  it('keeps ADMIN_NAV a single array instance', () => {
    // AppShell decides whether to render admin chrome via `nav === ADMIN_NAV`.
    // Rebuilding the array at a call site silently loses the sidebar and the
    // "Back to Atlas" link.
    expect(ADMIN_NAV).toBe(ADMIN_NAV)
    expect(codeOnly(shell)).toMatch(/nav === ADMIN_NAV/)
  })

  it('has no duplicate hrefs', () => {
    const hrefs = ADMIN_NAV.map(i => i.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it('gives every item an icon and a group label for the eyebrow', () => {
    for (const i of ADMIN_NAV) expect(i.icon, i.href).toBeTruthy()
    expect(groupLabelFor('/admin/promoters')).toBe('People')
    expect(groupLabelFor('/admin')).toBe('Home')
  })

  it('derives the venue-manager sidebar from the admin groups', () => {
    const groups = groupsFor(VENUE_NAV)
    const hrefs = groups.flatMap(g => g.items).map(i => i.href)
    // every venue item is present, once, and /venue leads the first group
    expect(hrefs.sort()).toEqual([...VENUE_NAV.map(i => i.href)].sort())
    expect(groups[0].items[0].href).toBe('/venue')
    expect(groups[0].label).toBeUndefined()
    // labelled groups keep the admin order and labels
    expect(groups.filter(g => g.label).map(g => g.label)).toEqual(['Home', 'Tonight', 'People', 'Nights', 'Set-up'])
  })

  it('shows six sections in the side menu, by job, each with a name and an icon', () => {
    // Trent, 14 Dec 2026: "too much in the menu". The side menu is the
    // sections; a section's pages are tabs across the top of the page.
    expect(ADMIN_GROUPS.map(g => g.label)).toEqual(['Home', 'Tonight', 'People', 'Nights', 'Money', 'Set-up'])
    for (const g of ADMIN_GROUPS) {
      expect(g.icon, g.label).toBeTruthy()
      expect(g.items.length, g.label).toBeGreaterThan(0)
    }
    expect(ADMIN_GROUPS[0].items[0].href).toBe('/admin')
  })

  it('reaches the pages inside a section through tabs that need no JavaScript', () => {
    // One tab strip, fed from the same `groups` as the menu, rendered as links.
    const code = codeOnly(shell)
    expect((code.match(/<SectionTabs groups=\{groups\} current=\{current\}/g) ?? []).length).toBe(1)
    expect(sectionFor(ADMIN_GROUPS, '/admin/whats-on')?.items.map(i => i.href)).toEqual(
      ['/admin/events', '/admin/whats-on', '/admin/blackout', '/admin/moved-nights'])
    expect(sectionFor(ADMIN_GROUPS, '/somewhere/else')).toBeUndefined()
    // A venue manager's tabs are only the pages they may open.
    expect(sectionFor(groupsFor(VENUE_NAV), '/admin/events')?.items.map(i => i.href)).toEqual(
      ['/admin/events', '/admin/whats-on', '/admin/blackout'])
  })

  it('puts University, Off Campus and Close Friends under one Members tab', () => {
    const people = sectionFor(ADMIN_GROUPS, '/admin/promoters')!
    // Six tabs, not nine: the three programs sit under Members. (Notifications and Chats are tabs of their own.)
    expect(tabsFor(people, '/admin/promoters')).toMatchObject({ active: '/admin/promoters', under: [] })
    expect(tabsFor(people, '/admin/promoters').tabs.map(i => i.label)).toEqual(['Promoters', 'Notifications', 'Chats', 'Members', 'Guests', 'Staff'])
    // On a program's page the Members tab is lit and the programs are the row beneath it.
    const uni = tabsFor(people, '/admin/university')
    expect(uni.active).toBe('/admin/members')
    expect(uni.under.map(i => [i.label, i.href])).toEqual([
      ['All', '/admin/members'], ['University', '/admin/university'], ['Off Campus', '/admin/offcampus'], ['Close Friends', '/admin/close-friends'],
    ])
    expect(tabsFor(people, '/admin/members').under).toHaveLength(4)
    // Still reachable, each exactly once.
    for (const href of ['/admin/members', '/admin/university', '/admin/offcampus', '/admin/close-friends']) expect(ADMIN_NAV.map(i => i.href)).toContain(href)
    // A venue manager cannot open Members, so Close Friends is a tab of its own for them.
    const theirs = sectionFor(groupsFor(VENUE_NAV), '/admin/close-friends')!
    expect(tabsFor(theirs, '/admin/close-friends')).toMatchObject({ active: '/admin/close-friends', under: [] })
    expect(tabsFor(theirs, '/admin/close-friends').tabs.map(i => i.href)).toEqual(['/admin/close-friends'])
  })

  it('names a one-page section by its page when the viewer can reach only one of several', () => {
    // A venue manager reaches only Leaderboards in Home: the menu says
    // "Leaderboards", not a "Home" that opens somebody else's overview.
    const home = groupsFor(VENUE_NAV).find(g => g.label === 'Home')
    expect(home?.items.map(i => i.href)).toEqual(['/admin/leaderboards'])
    expect(fullSize('Home')).toBe(3)
    expect(fullSize('Money')).toBe(1)
    expect(codeOnly(shell)).toMatch(/group\.items\.length === 1 && fullSize\(group\.label\) > 1/)
  })
})
