import Link from 'next/link'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/auth'
import { hasBothSides } from '@/lib/side'
import { money, type TierName } from '@/lib/pay/logic'
import { NativeApp, PhoneSettingsLink } from '@/components/native/NativeApp'
import { scoreBody, scoreDisplay } from './score-font'
import { ScoreIcon, TIER_DOT, tierWord } from './score-ui'
import { PromoterTabBar } from './tab-bar'

// SERVER ONLY from here on: the shell reads the session. A client component
// takes the small pieces from './score-ui' instead (see the note there).
export { Card, KV, ScoreIcon, TIER_DOT, tierWord } from './score-ui'

/**
 * The promoter app's frame: a phone-width column, the tier chip up top, the
 * tabs along the bottom. On a wide screen (iPhone Duo open, iPad) the cards
 * flow in two columns, and on its side the tabs move to a rail on the right
 * (globals.css, .lp-frame). A promoter lives in this on their phone at the door,
 * so the tabs stay put and everything is one thumb away.
 *
 * An admin on their own promoter screens gets a thin bar on top with the way
 * back to the admin side (src/lib/side.ts). Promoters never see it.
 */
export async function PromoterShell({
  current, q = '', tier, rateCents, back, preview, layout = 'cols', children,
}: {
  current: string
  /** "?as=<id>" while an admin is previewing, carried on every link. */
  q?: string
  tier?: TierName
  rateCents?: number
  back?: { href: string; label: string }
  preview?: string | null
  /** On a wide screen (iPhone Duo open, iPad): cards in two columns, or one
   *  readable column for a long list or a form. See .lp-frame in globals.css. */
  layout?: 'cols' | 'single'
  children: ReactNode
}) {
  // Cached per request (React cache), so this is the lookup the page already made.
  // Both sides, not just "an admin": staff reach /account through this shell
  // too, and an admin who isn't a promoter has no promoter side to be on.
  const s = await getSession()
  const adminToo = !preview && !!s && hasBothSides(s.roles, s.promoterId)
  return (
    <div className={`skin-score lp-body ${scoreDisplay.variable} ${scoreBody.variable} min-h-screen`}>
      {/* Inside the iPhone app only, and not while an admin is looking at somebody else's screens. */}
      {!preview && <NativeApp push />}
      <div className="lp-frame mx-auto flex min-h-screen w-full flex-col">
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
                {/* "a head" goes on the narrowest phones: at 402px (iPhone 17) the chip ran off the edge. */}
                {tierWord(tier)}{rateCents ? <>{` · ${money(rateCents)}`}<span className="max-[419px]:hidden"> a head</span></> : ''}
              </span>
            </Link>
          )}
        </header>
        <main className={`lp-main ${layout === 'single' ? 'lp-single' : 'lp-cols'} flex flex-1 flex-col gap-3 px-4 pb-[96px] pt-1`}>
          {children}
          {!preview && current !== '/account' && <PhoneSettingsLink always className="lp-span sc-muted mx-auto mt-1 flex min-h-[44px] items-center px-3 text-[13px] no-underline" />}
        </main>
      </div>
      <PromoterTabBar current={current} q={q} />
    </div>
  )
}

