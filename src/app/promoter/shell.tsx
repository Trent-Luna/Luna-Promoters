import Link from 'next/link'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/auth'
import { hasBothSides } from '@/lib/side'
import { money, type TierName } from '@/lib/pay/logic'
import { NativeApp, PhoneSettingsLink } from '@/components/native/NativeApp'
import { scoreBody, scoreDisplay } from './score-font'
import { ScoreIcon, TIER_DOT, tierWord } from './score-ui'

// SERVER ONLY from here on: the shell reads the session. A client component
// takes the small pieces from './score-ui' instead (see the note there).
export { Card, KV, ScoreIcon, TIER_DOT, tierWord } from './score-ui'

const TABS = [
  { href: '/promoter', label: 'Tonight', icon: 'tonight' },
  { href: '/promoter/guests', label: 'Guests', icon: 'guests' },
  { href: '/promoter/booths', label: 'Booths', icon: 'booths' },
  { href: '/promoter/earnings', label: 'Earnings', icon: 'earnings' },
  { href: '/promoter/share', label: 'Share', icon: 'share' },
] as const

/**
 * The promoter app's frame: a phone-width column, the tier chip up top, five
 * tabs along the bottom. A promoter lives in this on their phone at the door,
 * so the tabs stay put and everything is one thumb away.
 *
 * An admin on their own promoter screens gets a thin bar on top with the way
 * back to the admin side (src/lib/side.ts). Promoters never see it.
 */
export async function PromoterShell({
  current, q = '', tier, rateCents, back, preview, children,
}: {
  current: string
  /** "?as=<id>" while an admin is previewing, carried on every link. */
  q?: string
  tier?: TierName
  rateCents?: number
  back?: { href: string; label: string }
  preview?: string | null
  children: ReactNode
}) {
  // Cached per request (React cache), so this is the lookup the page already made.
  // Both sides, not just "an admin": staff reach /account through this shell
  // too, and an admin who isn't a promoter has no promoter side to be on.
  const s = await getSession()
  const adminToo = !preview && !!s && hasBothSides(s.roles, s.promoterId)
  return (
    <div className={`skin-score ${scoreDisplay.variable} ${scoreBody.variable} min-h-screen`}>
      {/* Inside the iPhone app only, and not while an admin is looking at somebody else's screens. */}
      {!preview && <NativeApp push />}
      <div className="mx-auto flex min-h-screen w-full max-w-[520px] flex-col">
        {preview && (
          <div className="flex items-center justify-between gap-3 px-5 py-2 text-[13px]" style={{ background: '#1d1d24' }}>
            <span>Viewing as <strong className="font-semibold">{preview}</strong>. Nothing here can be changed.</span>
            <Link href="/admin/payouts" className="sc-link shrink-0">Back to Payouts</Link>
          </div>
        )}
        {adminToo && (
          <div className="flex items-center justify-between gap-3 px-5 text-[13px]" style={{ background: '#1d1d24' }}>
            <span className="sc-muted">You&apos;re on the promoter side</span>
            {/* A plain link on purpose: a prefetching <Link> would run the switch without a tap. */}
            <a href="/switch?to=admin" className="sc-link flex min-h-[44px] shrink-0 items-center gap-1.5 font-semibold no-underline">
              <ScoreIcon name="swap" size={16} />Switch to admin
            </a>
          </div>
        )}
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 pl-5 pr-4">
          {back ? (
            <Link href={`${back.href}${q}`} className="flex min-h-[44px] items-center gap-1.5 text-[15px] font-medium text-luna-text no-underline">
              <ScoreIcon name="back" size={20} /><span>{back.label}</span>
            </Link>
          ) : (
            <div className="sc-head whitespace-nowrap text-[20px]" style={{ letterSpacing: '0.08em' }}>Luna <span className="sc-lime">Promoters</span></div>
          )}
          {!back && tier && (
            <Link href={`/promoter/tiers${q}`} className="flex min-h-[44px] items-center no-underline"
              aria-label={`Your tier: ${tierWord(tier)}${rateCents ? `, ${money(rateCents)} a head` : ''}. Open tiers and leaderboard`}>
              <span className="flex items-center gap-[7px] whitespace-nowrap rounded-full px-[11px] py-1.5 text-[13px] font-semibold text-luna-text"
                style={{ boxShadow: 'inset 0 0 0 1px var(--sc-line)' }}>
                <span className="h-2 w-2 rounded-full" style={{ background: TIER_DOT[tier] }} />
                {tierWord(tier)}{rateCents ? ` · ${money(rateCents)} a head` : ''}
              </span>
            </Link>
          )}
        </header>
        <main className="flex flex-1 flex-col gap-3 px-4 pb-[96px] pt-1">
          {children}
          {!preview && current !== '/account' && <PhoneSettingsLink always className="sc-muted mx-auto mt-1 flex min-h-[44px] items-center px-3 text-[13px] no-underline" />}
        </main>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20" style={{ background: '#141418', borderTop: '1px solid var(--sc-line)' }}>
        <div className="mx-auto grid h-[68px] w-full max-w-[520px] grid-cols-5" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {TABS.map(t => {
            const on = t.href === current
            return (
              <Link key={t.href} href={`${t.href}${q}`} aria-current={on ? 'page' : undefined}
                className="flex flex-col items-center justify-center gap-1 text-[12px] no-underline"
                style={{ color: on ? 'var(--sc-lime)' : '#a6a6b0', fontWeight: on ? 600 : 500, letterSpacing: '0.02em' }}>
                <ScoreIcon name={t.icon} /><span>{t.label}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

