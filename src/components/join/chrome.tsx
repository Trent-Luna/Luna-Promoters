import Link from 'next/link'
import { scoreBody, scoreDisplay } from '@/app/promoter/score-font'
import type { DealTile } from '@/lib/join'

/**
 * The shared pieces of the green and black sign-up, Login and after-apply
 * pages. No state in here, so both server pages and the client form can use
 * them. Everything is scoped to .skin-score.sc-join in globals.css.
 */
export function JoinFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className={`skin-score sc-join ${scoreDisplay.variable} ${scoreBody.variable} flex min-h-screen flex-col`}>
      {children}
    </div>
  )
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <div className="sc-head whitespace-nowrap" style={{ fontSize: size, letterSpacing: '0.08em', lineHeight: 1 }}>
      Luna <span className="sc-lime">Promoters</span>
    </div>
  )
}

export function JoinTop({ label, href, wide = false }: { label: string; href: string; wide?: boolean }) {
  return (
    <header className={`mx-auto flex h-[60px] w-full shrink-0 items-center justify-between pl-5 pr-4 ${wide ? 'max-w-[1120px] lg:h-[72px] lg:px-8' : 'max-w-[460px]'}`}>
      <Wordmark />
      <Link href={href} className="sc-link flex min-h-[44px] items-center px-1 text-[15px] font-semibold">{label}</Link>
    </header>
  )
}

/** The headline numbers. `size` picks how much room each label gets. */
export function DealTiles({ tiles, size }: { tiles: DealTile[]; size: 'hero' | 'small' }) {
  if (!tiles.length) return null
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
      {tiles.map(t => (
        <div key={t.num} className="sc-tile">
          <div className={`sc-num sc-lime whitespace-nowrap ${size === 'hero' ? 'text-[28px] lg:text-[38px]' : 'text-[24px]'}`}>{t.num}</div>
          {size === 'hero' ? (
            <div className="sc-muted mt-1.5 text-[13px] leading-[17px]">
              <span className="lg:hidden">{t.short}</span>
              <span className="hidden lg:inline">{t.long}</span>
            </div>
          ) : (
            <div className="sc-muted mt-1.5 text-[13px] leading-[17px]">{t.tiny}</div>
          )}
        </div>
      ))}
    </div>
  )
}

export function Steps({ label, steps }: { label: string; steps: { title: string; body: string }[] }) {
  return (
    <section aria-label={label} className="sc-card">
      <div className="sc-lab mb-3">{label}</div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-start gap-3.5">
            <span aria-hidden className="sc-num sc-lime w-[22px] shrink-0 text-[30px] leading-[30px]">{i + 1}</span>
            <div>
              <div className="text-[15px] font-semibold leading-[22px]">{s.title}</div>
              <div className="sc-muted text-[14px] leading-5">{s.body}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function TickBadge({ filled = false }: { filled?: boolean }) {
  return (
    <div aria-hidden className="flex h-[72px] w-[72px] items-center justify-center rounded-full"
      style={filled ? { background: '#c6f432', color: '#0a0a0c' } : { background: '#1d1d24', color: '#c6f432' }}>
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
        <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}
