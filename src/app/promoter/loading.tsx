import { cookies } from 'next/headers'
import { SIDE_COOKIE } from '@/lib/side'
import { scoreBody, scoreDisplay } from './score-font'
import { PromoterTabBar } from './tab-bar'

/**
 * What a promoter sees between tapping a tab and the screen arriving: the
 * same frame as every screen (shell.tsx), the tabs still there with the tapped
 * one lit, and a small spinner where the screen goes.
 *
 * Trent, 15 Dec 2026: switching tabs "continues to go 'loading dashboard'".
 * This used to be the logo and "Loading your dashboard…" in place of
 * everything, tabs included, which on every tap looked like the app starting
 * again.
 *
 * It knows nobody's name or tier: a loading screen must not wait for the
 * database. The one thing it reads is the side cookie (src/lib/side.ts). Someone
 * who switched to the promoter side has a bar on top of every screen, so the
 * bar's height is kept here, empty, and the screen doesn't jump when it lands.
 */
export default function Loading() {
  const sideBar = cookies().get(SIDE_COOKIE)?.value === 'promoter'
  return (
    <div className={`skin-score lp-body ${scoreDisplay.variable} ${scoreBody.variable} min-h-screen`}>
      <div className="lp-frame mx-auto flex min-h-screen w-full flex-col">
        {sideBar && <div aria-hidden="true" className="min-h-[44px]" style={{ background: '#1d1d24' }} />}
        <header className="flex h-[60px] shrink-0 items-center pl-5 pr-4">
          <div className="sc-head whitespace-nowrap text-[20px]" style={{ letterSpacing: '0.08em' }}>Luna <span className="sc-lime">Promoters</span></div>
        </header>
        <main className="lp-main flex flex-1 items-center justify-center px-4 pb-[96px] pt-1" aria-busy="true">
          <span className="h-6 w-6 rounded-full border-2 border-white/15 motion-safe:animate-spin" style={{ borderTopColor: 'var(--sc-lime)' }} />
          <span className="sr-only">Loading</span>
        </main>
      </div>
      <PromoterTabBar />
    </div>
  )
}
