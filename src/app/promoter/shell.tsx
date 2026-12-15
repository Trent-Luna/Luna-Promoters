import Link from 'next/link'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/auth'
import { hasBothSides } from '@/lib/side'
import { money, type TierName } from '@/lib/pay/logic'
import { NativeApp, PhoneSettingsLink } from '@/components/native/NativeApp'
import { scoreBody, scoreDisplay } from './score-font'

const ICONS: Record<string, ReactNode> = {
  tonight: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  guests: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18 14.8c2 .7 3.2 2.4 3.6 5.2" /></>,
  booths: <><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" /><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z" /><path d="M5 18v2M19 18v2" /></>,
  earnings: <><circle cx="12" cy="12" r="9" /><path d="M12 6.5v11" /><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-2.8.8-2.8 2s1.1 1.7 2.8 2 2.8.9 2.8 2.1-1.2 1.9-2.8 1.9c-1.4 0-2.5-.5-3-1.5" /></>,
  share: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3z" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
}

export function ScoreIcon({ name, size = 22, sw = 1.8 }: { name: keyof typeof ICONS | string; size?: number; sw?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
  )
}

export const TIER_DOT: Record<TierName, string> = { bronze: '#d9a47a', silver: '#d3d8e0', gold: '#efcb68', elite: '#c6f432' }
export const tierWord = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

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
              <SwapIcon />Switch to admin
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

/** Two arrows, one each way: the admin/promoter switch. */
function SwapIcon() {
  return (
    <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />
    </svg>
  )
}

/** A label on the left, a figure on the right. */
export function KV({ left, right, strong, lime }: { left: ReactNode; right: ReactNode; strong?: boolean; lime?: boolean }) {
  return (
    <div className="sc-kv">
      <span className={strong ? 'font-semibold' : 'sc-muted'}>{left}</span>
      <span className={lime ? 'sc-lime' : ''} style={strong ? { fontWeight: 600 } : undefined}>{right}</span>
    </div>
  )
}

export function Card({ label, right, children, className = '' }: { label?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={`sc-card ${className}`}>
      {(label || right) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {label && <h2 className="sc-lab m-0">{label}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
