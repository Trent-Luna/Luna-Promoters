import Link from 'next/link'
import { Logo } from './Logo'
import { SidebarLink, TabLink } from './ui'
import { SignOut } from './SignOut'
import { Icon } from './icons'
import { SearchBox } from './SearchBox'
import { ADMIN_NAV, ADMIN_GROUPS, fullSize, groupsFor, groupLabelFor, sectionFor, tabsFor, type NavGroup, type NavItem } from './AdminNav'
import { PROMOTER_NAV, VENUE_NAV, roleLabel } from './nav'
import { NativeApp, PhoneSettingsLink } from './native/NativeApp'
import { getSession } from '@/lib/auth'
import { hasBothSides } from '@/lib/side'
import { displayFont } from '@/app/display-font'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { withConciergeNav } from '@/lib/concierge/nav'

export type { NavItem }

/**
 * The label for the page you are on, for the collapsed mobile menu. Falls back
 * to "Menu" rather than an empty string: an href that is not in the nav (a
 * detail page, say) is a normal thing to be looking at.
 */
function currentLabel(nav: NavItem[], current: string): string {
  return nav.find(n => n.href === current)?.label ?? 'Menu'
}

// Configurable Atlas home; falls back to the production URL so it is never
// missing in production. Same-tab navigation by default.
const ATLAS_URL = process.env.NEXT_PUBLIC_ATLAS_URL || 'https://atlas.lunagroup.com.au'

function AtlasLink({ className = '' }: { className?: string }) {
  return (
    <a
      href={ATLAS_URL}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-luna-border px-2.5 py-1.5 text-sm text-luna-muted hover:text-white hover:border-white/30 transition ${className}`}
      title="Back to Luna Atlas"
    >
      <Icon name="back" size={14} /> Back to Atlas
    </a>
  )
}

/**
 * To the promoter side, for an admin who is also a promoter (src/lib/side.ts).
 * A plain <a>, never <Link>: /switch remembers the side, and a prefetch would
 * do that without a tap.
 */
function PromoterSideLink({ className = '' }: { className?: string }) {
  return (
    <a
      href="/switch?to=promoter"
      className={`inline-flex items-center gap-1.5 rounded-lg border border-luna-border px-2.5 py-1.5 text-sm text-luna-muted hover:text-white hover:border-white/30 transition ${className}`}
    >
      <Icon name="swap" size={14} /> Promoter side
    </a>
  )
}

/**
 * The side menu. Rendered twice, sidebar and mobile menu, from ONE list.
 *
 * One row per section (Home, Tonight, People, Nights, Money, Set-up), lit when
 * the page on screen is anywhere inside it and linking to the section's first
 * page; the rest of the section is the tab strip across the top of the page
 * (SectionTabs). Two exceptions keep a narrower nav honest: items outside any
 * section (a venue manager's own overview) are listed as themselves, and a
 * section a viewer can reach only one page of shows that page by name rather
 * than a section label that promises more.
 */
function NavGroups({ groups, current }: { groups: NavGroup[]; current: string }) {
  return (
    <div className="space-y-0.5">
      {groups.map((group, i) => {
        if (!group.label) {
          return group.items.map(item => <SidebarLink key={item.href} {...item} active={current === item.href} />)
        }
        if (group.items.length === 1 && fullSize(group.label) > 1) {
          const item = group.items[0]
          return <SidebarLink key={item.href} {...item} active={current === item.href} />
        }
        return (
          <SidebarLink key={group.label ?? `group-${i}`} href={group.items[0].href} label={group.label} icon={group.icon}
            active={group.items.some(item => item.href === current)} />
        )
      })}
    </div>
  )
}

/**
 * A section's pages, as tabs across the top of the page. They wrap onto a
 * second line on a phone rather than scroll sideways. Plain links, no
 * JavaScript: this is how a phone reaches every page inside a section.
 */
function SectionTabs({ groups, current }: { groups: NavGroup[]; current: string }) {
  const section = sectionFor(groups, current)
  if (!section || section.items.length < 2) return null
  const { tabs, active, under } = tabsFor(section, current)
  return (
    <>
      <nav aria-label={section.label} className={`${under.length ? 'mb-3' : 'mb-6'} flex flex-wrap gap-x-6 gap-y-1 border-b border-white/[0.07]`}>
        {tabs.map(item => {
          const on = item.href === active
          return (
            <Link key={item.href} href={item.href} aria-current={on ? (item.href === current ? 'page' : 'true') : undefined}
              className={`-mb-px inline-flex min-h-[44px] items-center border-b-2 text-sm transition ${
                on ? 'border-luna-gold text-luna-text' : 'border-transparent text-luna-muted hover:text-luna-text'}`}>
              {item.label}
            </Link>
          )
        })}
      </nav>
      {under.length > 0 && (
        <nav aria-label={`${section.label}: more`} className="mb-6 flex flex-wrap gap-2">
          {under.map(item => {
            const on = item.href === current
            return (
              <Link key={item.href} href={item.href} aria-current={on ? 'page' : undefined}
                className={`inline-flex min-h-[36px] items-center rounded-full px-3.5 text-sm transition ${
                  on ? 'side-active' : 'border border-white/[0.07] text-luna-muted hover:text-luna-text'}`}>
                {item.label}
              </Link>
            )
          })}
        </nav>
      )}
    </>
  )
}

function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const txt = (parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)).toUpperCase()
  return (
    <div className="side-active w-7 h-7 rounded-full text-[11px] flex items-center justify-center shrink-0">
      {txt || '·'}
    </div>
  )
}

/**
 * Sidebar chrome — admins and venue managers. Persistent 240px sidebar on
 * desktop, a native <details> menu on phones (no JS needed; matters for a
 * manager on a phone in a venue basement). Mirrors Atlas, which has worn the
 * "Silver glass" look since 23 Nov 2026 (Trent, 24 Nov: "i also want you to
 * update the promoters app"): dark glass sidebar and top bar, hairline rules,
 * a chrome silver active state. The look is the .skin-glass block in
 * globals.css. PublicShell below wears the same skin; the public pages
 * (guest list forms, sign-up, login) are outside it and unchanged.
 */
async function SidebarShell({
  nav, groups, current, title, subtitle, eyebrow, children, right,
}: {
  nav: NavItem[]; groups: NavGroup[]; current: string
  title?: string; subtitle?: React.ReactNode; eyebrow?: string
  children: React.ReactNode; right?: React.ReactNode
}) {
  const s = await getSession()
  const isAdmin = !!s?.roles.includes('admin')
  // An admin who is also a promoter can switch to their own promoter screens.
  const bothSides = nav === ADMIN_NAV && !!s && hasBothSides(s.roles, s.promoterId)
  const name = s?.fullName || s?.email?.split('@')[0] || 'Signed in'
  const eyebrowText = eyebrow ?? (nav === ADMIN_NAV ? groupLabelFor(current) : undefined)

  return (
    <div className={`skin-glass ${displayFont.variable} min-h-screen lg:grid lg:grid-cols-[240px_1fr]`}>
      {/* ---------- desktop sidebar ---------- */}
      <aside className="glass-rail hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen border-r border-white/[0.07]">
        <div className="px-5 pt-5 pb-3">
          <a href={nav === ADMIN_NAV ? '/admin' : '/venue'} className="block">
            <Logo size={22} />
          </a>
          <div className="eyebrow mt-1.5">Promoters</div>
        </div>

        <div className="px-3 pb-3 space-y-2">
          <AtlasLink className="w-full justify-start" />
          {bothSides && <PromoterSideLink className="w-full justify-start" />}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
          <NavGroups groups={groups} current={current} />
        </nav>

        <div className="border-t border-white/[0.07] px-4 py-3 flex items-center gap-2.5">
          <Initials name={name} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold truncate">{name}</div>
            <div className="text-xs text-luna-muted truncate">{roleLabel(s?.roles ?? [])} · via Atlas</div>
          </div>
          <SignOut icon />
        </div>
      </aside>

      <div className="min-w-0 flex flex-col">
        {/* ---------- top bar ---------- */}
        <header className="glass-topbar sticky top-0 z-30 h-16 flex items-center gap-3 px-4 lg:px-10
                           border-b border-white/[0.07]">
          <div className="lg:hidden"><Logo size={20} /></div>
          {title && (
            <span className="hidden lg:block text-sm font-medium text-luna-text truncate">
              {title}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {isAdmin && <div className="hidden md:block"><SearchBox /></div>}
            <div className="lg:hidden"><AtlasLink /></div>
            <PhoneSettingsLink className="lg:hidden text-sm text-luna-muted hover:text-luna-gold px-2 py-1" />
            <div className="lg:hidden"><SignOut /></div>
          </div>
        </header>

        {/* ---------- phones: the switch to the promoter side, the same bar the promoter side has ---------- */}
        {bothSides && (
          <div className="lg:hidden flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 text-sm">
            <span className="text-luna-muted">You&apos;re on the admin side</span>
            {/* A plain link on purpose: a prefetching <Link> would run the switch without a tap. */}
            <a href="/switch?to=promoter" className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-luna-text hover:text-luna-gold">
              <Icon name="swap" size={16} className="text-luna-muted" /> Switch to promoter side
            </a>
          </div>
        )}

        {/* ---------- mobile nav: a native disclosure, no hydration needed ---------- */}
        <details className="lg:hidden border-b border-white/[0.07] group">
          <summary
            className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm
                       text-luna-text marker:hidden [&::-webkit-details-marker]:hidden"
          >
            <Icon name="menu" size={16} className="text-luna-muted" />
            <span className="font-medium truncate">{currentLabel(nav, current)}</span>
            <span aria-hidden className="ml-auto text-luna-muted transition-transform group-open:rotate-180">
              <Icon name="chevd" size={16} />
            </span>
          </summary>
          <nav className="px-2 pb-3 space-y-4">
            <NavGroups groups={groups} current={current} />
          </nav>
        </details>

        {/* ---------- content (Atlas: max 1280px, 32/40 padding) ---------- */}
        <main className="min-w-0 w-full max-w-atlas mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          <SectionTabs groups={groups} current={current} />
          {(title || right) && (
            <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 mb-6">
              <div className="min-w-0">
                {eyebrowText && <div className="eyebrow mb-1">{eyebrowText}</div>}
                {title && <h1 className="text-2xl font-bold leading-tight">{title}</h1>}
                {subtitle && <p className="text-sm text-luna-muted mt-1">{subtitle}</p>}
              </div>
              {/* On a phone the actions wrap under the title at full width; shrink-0
                  only applies from sm up, where the row has room for them. */}
              {right && <div className="sm:ml-auto flex items-center gap-2 sm:shrink-0 flex-wrap sm:justify-end min-w-0">{right}</div>}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}

/**
 * Public chrome: the promoter portal and the door. Top tabs on desktop, a
 * bottom tab bar on phones — thumbs live at the bottom of the screen and the
 * old wrapping tab strip pushed content down every time a tab was added.
 *
 * It wears the Silver glass skin too (Trent, 24 Nov 2026, asked whether the
 * portal and the door should follow the admin: "yes all of the promoter
 * change"), so a promoter, a door host and an admin see one product.
 */
function PublicShell({
  nav, current, title, subtitle, children, right,
}: { nav: NavItem[]; current: string; title?: string; subtitle?: React.ReactNode; children: React.ReactNode; right?: React.ReactNode }) {
  const tabs = nav.length > 1
  return (
    <div className={`skin-glass ${displayFont.variable} min-h-screen`}>
      <header className="glass-topbar sticky top-0 z-30 border-b border-white/[0.07]">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-3">
          <Logo size={24} />
          {tabs && (
            <nav className="hidden sm:flex items-center gap-1 ml-4">
              {nav.map(n => <TabLink key={n.href} {...n} active={current === n.href} />)}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-2">
            {right}
            {/* A promoter always has the link (Account is where they delete their account); door staff only in the app. */}
            <PhoneSettingsLink always={nav === PROMOTER_NAV} className="text-sm text-luna-muted hover:text-luna-gold px-2 py-1" />
            <SignOut />
          </div>
        </div>
      </header>
      <main className={`max-w-6xl mx-auto px-4 py-6 ${tabs ? 'pb-28 sm:pb-6' : ''}`}>
        {title && (
          <div className="mb-5">
            <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">{title}</h1>
            {subtitle && <p className="text-sm text-luna-muted mt-1">{subtitle}</p>}
          </div>
        )}
        {children}
      </main>
      {tabs && (
        <nav className="glass-tabbar sm:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur border-t border-white/[0.07]
                        flex px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] gap-1">
          {nav.map(n => <TabLink key={n.href} {...n} active={current === n.href} bottom />)}
        </nav>
      )}
    </div>
  )
}

export function AppShell({
  nav, current, title, subtitle, eyebrow, children, right,
}: {
  nav: NavItem[]; current: string; title?: string; subtitle?: React.ReactNode; eyebrow?: string
  children: React.ReactNode; right?: React.ReactNode
}) {
  // The admin and venue-manager experiences get the sidebar; never public sign-up
  // or the promoter portal. `nav === ADMIN_NAV` is an identity check on purpose —
  // see the note on ADMIN_NAV.
  if (nav === ADMIN_NAV || nav === VENUE_NAV) {
    // Concierge joins the admin menu only while CONCIERGE_ENABLED is on; off, this is ADMIN_GROUPS itself.
    const groups = nav === ADMIN_NAV ? withConciergeNav(ADMIN_GROUPS, conciergeEnabled()) : groupsFor(nav)
    return (
      <>
        {/* Inside the iPhone app only; nothing in a browser. */}
        <NativeApp />
        <SidebarShell nav={nav} groups={groups} current={current} title={title} subtitle={subtitle} eyebrow={eyebrow} right={right}>
          {children}
        </SidebarShell>
      </>
    )
  }
  return (
    <>
      {/* Inside the iPhone app only; a promoter's own screens are also offered notifications. */}
      <NativeApp push={nav === PROMOTER_NAV} />
      <PublicShell nav={nav} current={current} title={title} subtitle={subtitle} right={right}>
        {children}
      </PublicShell>
    </>
  )
}
