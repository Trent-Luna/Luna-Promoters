'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { money, pointsLabel } from '@/lib/pay/logic'
import type { TonightJson } from '@/lib/pay/view'
import { LeaderBoard } from './board'
import { Card, KV, ScoreIcon, tierWord } from './score-ui'

const EVERY_MS = 15_000

/**
 * Tonight, live. The server draws the first count; this asks again every 15
 * seconds while the screen is open and in front, and straight away when the
 * promoter comes back to it. If a refresh fails the last count stays up and
 * says how old it is: a stale number is never passed off as live.
 */
export function LiveTonight({ first, q }: { first: TonightJson; q: string }) {
  const [t, setT] = useState(first)
  const [stale, setStale] = useState(false)
  const [bump, setBump] = useState(false)
  const last = useRef(first.inCount)

  useEffect(() => {
    let stop = false
    async function pull() {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch(`/api/promoter/tonight${q}`, { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        const next = (await res.json()) as TonightJson
        if (stop) return
        if (next.inCount > last.current) { setBump(true); setTimeout(() => setBump(false), 900) }
        last.current = next.inCount
        setT(next); setStale(false)
      } catch { if (!stop) setStale(true) }
    }
    const id = setInterval(pull, EVERY_MS)
    const onShow = () => { if (document.visibilityState === 'visible') pull() }
    document.addEventListener('visibilitychange', onShow)
    return () => { stop = true; clearInterval(id); document.removeEventListener('visibilitychange', onShow) }
  }, [q])

  const pct = t.onList > 0 ? Math.round((t.inCount / t.onList) * 100) : 0
  const when = new Date(t.updatedAt).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })
  const quiet = t.onList === 0

  return (
    <>
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          {stale ? (
            <span className="sc-pill sc-pill-warn">Not updating · as at {when}</span>
          ) : (
            <span className="sc-pill sc-pill-line inline-flex items-center gap-1.5"><span className="sc-live-dot" />LIVE</span>
          )}
          <span className="sc-muted text-[14px]">{[t.venues.join(', '), t.nightLabel].filter(Boolean).join(' · ')}</span>
        </div>
      </div>

      <section aria-label="Checked in tonight" className="sc-card" aria-live="polite">
        <div className="flex items-start justify-between">
          <h1 className="sc-lab m-0">Checked in tonight</h1>
          {t.earns && <div className="sc-lab">Earned tonight</div>}
        </div>
        <div className="mt-2 flex items-end justify-between">
          <div className="sc-num text-[112px]" style={{ color: bump ? 'var(--sc-lime)' : undefined, transition: 'color 300ms ease-out' }}>{t.inCount}</div>
          {t.earns && <div className="sc-num sc-lime pb-2 text-[44px]">{money(t.totalCents)}</div>}
        </div>
        <div className="sc-bar mt-3" role="img" aria-label={`${t.inCount} of ${t.onList} guests on your list have checked in`}>
          <div style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <div className="sc-muted mt-2 flex justify-between text-[14px]">
          <span>{quiet ? 'Nobody on your list for tonight yet' : `${t.inCount} of ${t.onList} on your list`}</span>
          {!quiet && <span>{pct}% turned up</span>}
        </div>
        {quiet && <Link href={`/promoter/share${q}`} className="sc-btn mt-4 w-full">Share your link</Link>}
      </section>

      {t.earns && t.milestones.length > 0 && (
        <section aria-label="Tonight's milestones" className="sc-card">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <div className="text-[16px] font-semibold">
              {t.next ? <>{t.next.toGo} more to unlock <span className="sc-lime">+{money(t.next.cents).replace('.00', '')}</span></> : 'Every milestone hit tonight'}
            </div>
            {t.next && <div className="sc-muted text-[14px]">{t.inCount} of {t.next.at}</div>}
          </div>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(3, t.milestones.length)}, minmax(0, 1fr))` }}>
            {t.milestones.map(m => (
              <div key={m.at} className="rounded-[14px] px-3 py-2.5"
                style={m.hit ? { background: 'var(--sc-lime)', color: '#0a0a0c' } : { background: '#1d1d24' }}>
                <div className="flex items-center gap-1 text-[12px] font-semibold tracking-[0.08em]">
                  {m.hit && <ScoreIcon name="check" size={14} sw={2.4} />}<span>{m.at} IN</span>
                </div>
                <div className="sc-num mt-1 text-[24px]">+{money(m.cents).replace('.00', '')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {t.board !== undefined && <LeaderBoard board={t.board} q={q} />}

      {t.earns && t.lines.length > 0 && (
        <Card label="How tonight adds up">
          <div className="flex flex-col gap-1">
            {t.lines.map((l, i) => <KV key={i} left={l.label} right={money(l.cents)} />)}
            <div className="sc-rule mt-2 pt-2"><KV left="Tonight so far" right={money(t.totalCents)} strong lime /></div>
          </div>
          {t.heldBack > 0 && (
            <p className="sc-muted m-0 mt-3 text-[13px]">
              {t.heldBack} {t.heldBack === 1 ? 'guest is' : 'guests are'} in but not counted. <Link className="sc-link" href={`/promoter/guests${q}`}>See why</Link>
            </p>
          )}
        </Card>
      )}

      {!t.earns && (
        <Card label="Your count">
          <p className="m-0 text-[15px]">Your link counts your guests here. Staff links aren&apos;t paid per head.</p>
        </Card>
      )}

      {(t.booths.length > 0 || !t.boothsAvailable) && (
        <Card label="Your booths tonight" right={<Link className="sc-link text-[14px]" href={`/promoter/booths${q}`}>All booths</Link>}>
          {!t.boothsAvailable && <p className="sc-muted m-0 text-[14px]">Booths can&apos;t be read right now. They&apos;ll show again shortly.</p>}
          <div className="flex flex-col">
            {t.booths.map((b, i) => (
              <div key={i} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium">{b.name}</div>
                  <div className="sc-muted truncate text-[13px]">{b.sub}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {t.earns && !b.dead && <span className={`text-[15px] font-semibold ${b.earned ? 'sc-lime' : ''}`}>{b.earned ? '+' : ''}{money(b.cents)}</span>}
                  <span className={`sc-pill ${b.earned ? 'sc-pill-in' : b.dead ? 'sc-pill-warn' : ''}`}>{b.state}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {t.justIn.length > 0 && (
        <Card label="Just in" right={<Link className="sc-link text-[14px]" href={`/promoter/guests${q}`}>Your list</Link>}>
          <div className="flex flex-col gap-2">
            {t.justIn.map((g, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="truncate font-medium">{g.name}</span>
                <span className="sc-muted shrink-0 text-[14px]">{g.when}{t.earns && <> · <span className="sc-lime font-semibold">+{money(g.cents)}</span></>}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {t.earns && (
        <Card label="Your balance" right={<Link className="sc-link text-[14px]" href={`/promoter/earnings${q}`}>Earnings</Link>}>
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="sc-num text-[40px]">{money(t.balanceCents)}</div>
              <div className="sc-muted mt-1 text-[14px]">{money(t.weekCents)} of it this week</div>
            </div>
            <div className="text-right">
              <div className="sc-num sc-lime text-[28px]">{t.weekPoints !== null ? `${pointsLabel(t.weekPoints)} pts` : money(t.weekCreditCents)}</div>
              <div className="sc-muted mt-1 text-[14px]">{t.weekPoints !== null ? `or ${money(t.weekCreditCents)} as Luna VIP points` : 'or as venue credit'}</div>
            </div>
          </div>
          {t.nextTier && (
            <p className="sc-muted m-0 mt-3 text-[14px]">
              {t.nextTier.toGo} more {t.nextTier.toGo === 1 ? 'guest' : 'guests'} in and you&apos;re {tierWord(t.nextTier.name)}: {money(t.nextTier.rateCents)} a head.
            </p>
          )}
        </Card>
      )}
    </>
  )
}
