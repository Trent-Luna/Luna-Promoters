import { money, type TierName } from '@/lib/pay/logic'
import { buildBoard } from '@/lib/pay/view'
import { loadView } from '../load'
import { Card, PromoterShell, TIER_DOT, tierWord } from '../shell'

export const dynamic = 'force-dynamic'

export default async function Tiers({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const s = view.settings
  const n = view.tonight
  const board = await buildBoard(v.db, s, view.steps, view.today).catch(() => null)
  const top = (board ?? []).slice(0, 10)
  const mine = (board ?? []).find(r => r.promoterId === view.promoter.id)
  const show = mine && !top.some(r => r.promoterId === mine.promoterId) ? [...top, mine] : top
  const ladder: { name: TierName; min: number | null }[] = [...view.steps, ...(view.promoter.eliteOverride ? [{ name: 'elite' as TierName, min: null }] : [])]
  const next = n.nextTier
  const from = view.steps.filter(x => x.min <= n.tierCount).pop()?.min ?? 0
  const pct = next ? Math.round(((n.tierCount - from) / Math.max(1, next.min - from)) * 100) : 100

  return (
    <PromoterShell current="" q={v.q} back={{ href: '/promoter', label: 'Tonight' }} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Tiers and leaderboard</h1>

      <section className="sc-card" aria-label="Your tier">
        <div className="flex items-center justify-between gap-3">
          <div className="sc-lab">Your tier</div>
          <div className="sc-muted text-[13px]">last {s.tierWindowDays} days</div>
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="h-3 w-3 rounded-full" style={{ background: TIER_DOT[n.tier] }} />
            <span className="sc-num text-[48px]">{tierWord(n.tier)}</span>
          </div>
          {view.earns && <div className="sc-num sc-lime pb-1 text-[30px]">{money(n.rateCents)} a head</div>}
        </div>
        <div className="sc-bar mt-3" role="img" aria-label={next ? `${n.tierCount} of ${next.min} guests toward ${tierWord(next.name)}` : 'Top tier'}>
          <div style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
        </div>
        <p className="sc-muted m-0 mt-2 text-[14px]">
          {n.tierCount} {n.tierCount === 1 ? 'guest' : 'guests'} in over the last {s.tierWindowDays} days.{' '}
          {next ? `${next.toGo} more and you're ${tierWord(next.name)}${view.earns ? `: ${money(next.rateCents)} a head` : ''}.` : n.tier === 'elite' ? 'Elite is by invitation.' : "You're at the top."}
        </p>
      </section>

      <Card label="The ladder">
        {ladder.map((t, i) => {
          const on = t.name === n.tier
          return (
            <div key={t.name} className={`flex items-center justify-between gap-3 py-3 ${i ? 'sc-rule' : ''}`}>
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIER_DOT[t.name] }} />
                <div>
                  <div className="text-[15px] font-semibold">{tierWord(t.name)} {on && <span className="sc-pill sc-pill-in ml-1">You</span>}</div>
                  <div className="sc-muted text-[13px]">{t.min === null ? 'By invitation' : t.min === 0 ? 'Where everyone starts' : `${t.min} guests in over ${s.tierWindowDays} days`}</div>
                </div>
              </div>
              <div className="sc-num text-[24px]">{money(s.rateCents[t.name])}</div>
            </div>
          )
        })}
        <p className="sc-muted m-0 mt-2 text-[13px] leading-[18px]">
          Your tier moves with you: pass a line mid-night and every guest after it is paid at the new rate. It looks at the last {s.tierWindowDays} days, so keep bringing people to hold it.
        </p>
      </Card>

      <Card label={`Leaderboard · last ${s.tierWindowDays} days`}>
        {board === null && <p className="sc-muted m-0">The leaderboard can&apos;t be read right now.</p>}
        {board !== null && show.length === 0 && <p className="sc-muted m-0">Nobody on the board yet. Be the first.</p>}
        {show.map((r, i) => {
          const me = r.promoterId === view.promoter.id
          return (
            <div key={r.promoterId} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="sc-num w-7 text-[22px]" style={me ? { color: 'var(--sc-lime)' } : { color: '#a6a6b0' }}>{r.rank}</span>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TIER_DOT[r.tier] }} />
                <span className={`truncate text-[15px] ${me ? 'font-semibold' : 'font-medium'}`}>{me ? 'You' : r.name}</span>
              </div>
              <span className="shrink-0 text-[15px] font-semibold">{r.count} in</span>
            </div>
          )
        })}
      </Card>
    </PromoterShell>
  )
}
