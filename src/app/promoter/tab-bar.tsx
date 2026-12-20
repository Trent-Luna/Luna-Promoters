'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ScoreIcon } from './score-ui'

const TABS = [
  { href: '/promoter', label: 'Tonight', icon: 'tonight' },
  { href: '/promoter/guests', label: 'Guests', icon: 'guests' },
  { href: '/promoter/booths', label: 'Booths', icon: 'booths' },
  { href: '/promoter/earnings', label: 'Earnings', icon: 'earnings' },
  // Trent, 15 Dec 2026: What's On "as a seperate tab like the luna vip".
  { href: '/promoter/whats-on', label: "What's On", icon: 'whatson' },
  { href: '/promoter/share', label: 'Share', icon: 'share' },
] as const

/**
 * The six tabs along the bottom of the promoter app.
 *
 * Its own client component so the loading screen can draw exactly the same
 * bar (loading.tsx). Each promoter screen draws its own frame, so a tap on a
 * tab used to swap the whole screen, tabs and all, for a spinner until the
 * next screen came back. Now the bar stays where it is, lit on the tab that
 * was tapped, and only the middle waits.
 *
 * A screen says which tab it is (`current`). The loading screen doesn't know
 * which screen is coming, so without `current` the address decides: it has
 * already changed to the tab that was tapped.
 */
export function PromoterTabBar({ current, q = '' }: {
  current?: string
  /** "?as=<id>" while an admin is previewing, carried on every link. */
  q?: string
}) {
  const pathname = usePathname()
  const lit = current ?? pathname
  return (
    <nav aria-label="Main" className="lp-tabs fixed inset-x-0 bottom-0 z-20" style={{ background: '#141418', borderTop: '1px solid var(--sc-line)' }}>
      <div className="lp-tabs-row mx-auto grid h-[68px] w-full max-w-[520px] grid-cols-6" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {TABS.map(t => {
          const on = t.href === lit
          return (
            <Link key={t.href} href={`${t.href}${q}`} aria-current={on ? 'page' : undefined}
              // Six tabs share 320px on the smallest iPhones: a size smaller there.
              className="flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] no-underline min-[375px]:text-[12px]"
              style={{ color: on ? 'var(--sc-lime)' : '#a6a6b0', fontWeight: on ? 600 : 500, letterSpacing: '0.01em' }}>
              <ScoreIcon name={t.icon} /><span className="whitespace-nowrap">{t.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
