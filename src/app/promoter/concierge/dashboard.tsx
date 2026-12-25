import { QRCode } from '@/components/QRCode'
import { SignOut } from '@/components/SignOut'
import type { DashboardData } from '@/lib/concierge/data'
import { canRequest, tierProgress, type ConciergeTier } from '@/lib/concierge/points'
import { shareLink } from '@/lib/concierge/venues'
import { scoreBody, scoreDisplay } from '../score-font'
import { RequestReward, ShareButtons } from './client'

const TIER_COLOUR: Record<ConciergeTier, string> = { bronze: '#cd7f32', silver: '#c0c0c0', gold: '#d4af37', elite: '#b28dff' }
const tierWord = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const n = (v: number) => v.toLocaleString('en-AU')

/**
 * The concierge's home (mock-up 3), in the promoter app's lime skin. Shown
 * instead of the promoter dashboard when the signed-in promoter's category is
 * 'concierge' and CONCIERGE_ENABLED is on (src/app/promoter/page.tsx).
 *
 * Guests appear by first name only; no surname, phone or email ever reaches
 * this screen (src/lib/concierge/data.ts).
 */
export function ConciergeDashboard({ d, demo = false }: { d: DashboardData; demo?: boolean }) {
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://promoter.lunagroup.com.au'
  const link = d.code ? shareLink(site, d.code) : ''
  const tier = tierProgress(d.month.earnedThisMonth, d.config)
  const pointsSet = [d.config.pts_guest_checkin, d.config.pts_dining_completed, d.config.pts_booth_completed,
    d.config.pts_ticket_paid, d.config.pts_guest_signup].some(v => v > 0)

  return (
    <div className={`skin-score ${scoreDisplay.variable} ${scoreBody.variable} min-h-screen`}>
      <div className="mx-auto w-full max-w-[520px] px-4 pb-10">
        <header className="flex h-[60px] items-center justify-between">
          <div className="sc-head text-[20px]" style={{ letterSpacing: '0.08em' }}>Luna <span className="sc-lime">Concierge</span></div>
          {demo ? <span className="sc-link text-[15px]">Sign out</span> : <SignOut />}
        </header>

        {demo && (
          <div className="mb-4 mt-1.5">
            <span className="inline-flex items-center rounded-full px-3 py-1 text-[13px] font-semibold"
              style={{ boxShadow: 'inset 0 0 0 1px #d4a24c', color: '#e0b877' }}>Example data · not real</span>
          </div>
        )}

        <h1 className="sc-head text-[40px] leading-none">
          Hi {d.firstName}.<br /><span className="sc-lime">Your guests, your rewards.</span>
        </h1>
        <p className="sc-muted mb-[18px] mt-2">{[d.propertyName, d.positionTitle].filter(Boolean).join(' · ')}</p>

        {/* ── Code, link, QR ── */}
        <section className="sc-card mb-3.5">
          <div className="sc-lab">Your code</div>
          <div className="my-2.5 rounded-xl p-3.5 text-center" style={{ background: '#1d1d24', border: '1px solid var(--sc-line)' }}>
            <div className="sc-num sc-lime text-[38px]" style={{ letterSpacing: '0.08em' }}>{d.code || '—'}</div>
          </div>
          {link && (
            <>
              <div className="sc-lab mb-2">Your share link</div>
              <div className="mb-3 flex h-11 min-w-0 items-center overflow-hidden whitespace-nowrap rounded-xl px-3.5 text-[13px] sc-muted"
                style={{ background: '#1d1d24', border: '1px solid var(--sc-line)' }}>
                <span className="truncate">{link.replace(/^https?:\/\//, '')}</span>
              </div>
              <ShareButtons link={link} />
              <div className="mt-4 flex items-center gap-4">
                <div className="shrink-0"><QRCode value={link} size={130} /></div>
                <div className="min-w-0">
                  <div className="mb-1 font-semibold">Your QR card</div>
                  <p className="sc-muted mb-3 text-[13px] leading-[18px]">Print it for the front desk. Every guest who scans is linked to you.</p>
                  <a href="/promoter/concierge/card" target="_blank" className="sc-btn sc-btn-line !min-h-[38px] w-full !rounded-[9px] text-[14px]">Download print card</a>
                </div>
              </div>
            </>
          )}
        </section>

        {/* ── This month ── */}
        <h2 className="sc-head mb-2.5 mt-5 text-[22px]">This month</h2>
        <div className="mb-3.5 grid grid-cols-3 gap-2.5">
          {[
            { v: d.month.checkedIn, l: <>guests<br />checked in</> },
            { v: d.month.dining, l: <>dining<br />bookings</> },
            { v: d.month.booths, l: <>VIP booths<br />booked</> },
          ].map((s, i) => (
            <div key={i} className="rounded-2xl px-2.5 py-3.5 text-center" style={{ background: '#141418', border: '1px solid var(--sc-line)' }}>
              <div className="sc-num text-[34px]">{n(s.v)}</div>
              <div className="sc-muted mt-1 text-[12px] leading-[14px]">{s.l}</div>
            </div>
          ))}
        </div>

        {/* ── Points and tier ── */}
        <section className="sc-card mb-3.5">
          <div className="flex items-start justify-between">
            <div>
              <div className="sc-lab">Points balance</div>
              <div className="sc-num text-[54px]">{n(d.balance)} <span className="sc-muted text-[24px]">pts</span></div>
            </div>
            {tier.configured && tier.current && (
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-bold"
                style={{ background: `${TIER_COLOUR[tier.current]}22`, color: TIER_COLOUR[tier.current] }}>
                ◆ {tierWord(tier.current)}
              </span>
            )}
          </div>
          {demo
            ? <p className="sc-muted mt-1.5 text-[13px]">Example numbers. Points values are not set yet.</p>
            : !pointsSet && <p className="sc-muted mt-1.5 text-[13px]">Points values are not set yet. Your guests still count, and points will show here once they are.</p>}
          {tier.configured ? (
            <>
              <div className="relative mt-3.5 h-3.5 overflow-hidden rounded-full" style={{ background: '#1d1d24' }}
                role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={tier.pct} aria-label="Tier progress this month">
                <div className="h-full rounded-full" style={{ width: `${tier.pct}%`, background: 'linear-gradient(90deg,#cd7f32,#c0c0c0,#d4af37)' }} />
              </div>
              <div className="relative mt-2 h-[46px]">
                {tier.marks.map(m => {
                  const top = tier.marks[tier.marks.length - 1].at
                  const reached = d.month.earnedThisMonth >= m.at
                  const left = Math.min(94, Math.max(6, (m.at / top) * 100))
                  return (
                    <div key={m.tier} className="absolute -translate-x-1/2 text-center text-[12px] font-semibold" style={{ left: `${left}%` }}>
                      <i className="mx-auto mb-1 block h-3 w-3 rounded-full border-2"
                        style={{ borderColor: TIER_COLOUR[m.tier], background: reached ? TIER_COLOUR[m.tier] : '#09090b' }} />
                      <span style={{ color: reached ? TIER_COLOUR[m.tier] : '#9a9aa8' }}>{tierWord(m.tier)}</span>
                    </div>
                  )
                })}
              </div>
              <p className="sc-muted text-[13px]">
                {tier.next
                  ? <>{n(tier.toNext)} more pts this month to reach <b style={{ color: TIER_COLOUR[tier.next] }}>{tierWord(tier.next)}</b></>
                  : <>You&apos;re at the top tier this month.</>}
              </p>
            </>
          ) : (
            <p className="sc-muted mt-3 text-[13px]">Tier levels (Bronze to Elite) are not set yet.</p>
          )}
        </section>

        {/* ── Rewards ── */}
        <h2 className="sc-head mb-2.5 mt-5 text-[22px]">Rewards</h2>
        <section className="sc-card mb-3.5 !pb-1.5">
          {d.open.length > 0 && (
            <div className="mb-2 rounded-xl px-3 py-2 text-[13px]" style={{ background: '#1d1d24' }}>
              {d.open.map((o, i) => <div key={i}><b>{o.title}</b> <span className="sc-muted">· {o.status === 'approved' ? 'approved, on its way' : 'requested'}</span></div>)}
            </div>
          )}
          {d.rewards.length === 0 && <p className="sc-muted pb-3 text-[14px]">The rewards catalogue is coming soon.</p>}
          {d.rewards.map((r, i) => (
            <div key={r.id} className={`py-3.5 ${i === 0 ? '!pt-1' : 'sc-rule'}`}>
              <div className="flex justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[16px] font-semibold">{r.title}</div>
                  {r.description && <div className="sc-muted text-[13px]">{r.description}</div>}
                </div>
                <div className="sc-num sc-lime whitespace-nowrap text-[22px]">{r.points_cost > 0 ? `${n(r.points_cost)} pts` : '—'}</div>
              </div>
              <RequestReward rewardId={r.id} affordable={canRequest(d.balance, r.points_cost)} demo={demo} />
            </div>
          ))}
        </section>

        {/* ── Recent activity, first names only ── */}
        <h2 className="sc-head mb-2.5 mt-5 text-[22px]">Recent activity</h2>
        <section className="sc-card !py-2">
          {d.activity.length === 0 && <p className="sc-muted py-2.5 text-[14px]">No guests yet. Share your link or put your QR card on the front desk.</p>}
          {d.activity.map((a, i) => (
            <div key={i} className={`flex items-center gap-3 py-2.5 ${i > 0 ? 'sc-rule' : ''}`}>
              <div className="sc-head sc-lime flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-[17px]" style={{ background: '#1d1d24' }}>
                {a.name.charAt(0)}
              </div>
              <div className="min-w-0">
                <div><b>{a.name}</b> {a.what}</div>
                {a.when && <div className="sc-muted text-[13px]">{a.when}</div>}
              </div>
            </div>
          ))}
        </section>
        <p className="sc-muted my-3.5 text-center text-[13px]">You see first names only. Guest contact details are never shown.</p>
        <p className="sc-muted text-center text-[12px]">
          <a href="/memberships/concierge/terms" className="underline">Luna Concierge terms</a> · Rewards have no cash value.
        </p>
      </div>
    </div>
  )
}
