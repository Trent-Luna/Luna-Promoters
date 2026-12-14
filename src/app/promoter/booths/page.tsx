import { CopyButton } from '@/components/CopyButton'
import { reservationsSlug } from '@/lib/reservations-offers'
import { boothLine, clockLabel, money, nightLabel } from '@/lib/pay/logic'
import { loadView } from '../load'
import { Card, KV, PromoterShell } from '../shell'

export const dynamic = 'force-dynamic'

export default async function Booths({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const s = view.settings
  const mine = view.booths.rows.filter(b => b.code.toUpperCase() === view.promoter.code.toUpperCase()).map(b => boothLine(b, s))
  const upcoming = mine.filter(b => b.night >= view.today).sort((a, b) => a.night.localeCompare(b.night))
  const past = mine.filter(b => b.night < view.today).sort((a, b) => b.night.localeCompare(a.night))
  const week = view.week

  // One booking link per club, carrying the promoter's code.
  const { data: venues } = await v.db.from('venues').select('name, slug').eq('active', true).order('name')
  const base = (process.env.RESERVATIONS_BASE_URL || '').replace(/\/+$/, '')
  const seen = new Set<string>()
  const links = base ? (venues ?? []).flatMap((ven: any) => {
    const slug = reservationsSlug(ven.slug)
    if (!slug || seen.has(slug)) return []
    seen.add(slug)
    return [{ name: ven.name as string, url: `${base}/bottle-service/${slug}?promo=${encodeURIComponent(view.promoter.code)}` }]
  }) : []

  const Row = ({ b, i }: { b: (typeof mine)[number]; i: number }) => (
    <div className={`flex items-center justify-between gap-3 py-3 ${i ? 'sc-rule' : ''}`}>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-medium">{b.guestName}{b.boothName ? ` · ${b.boothName}` : ''}</div>
        <div className="sc-muted truncate text-[13px]">
          {nightLabel(b.night)} · {b.venueName}{b.prepaidCents ? ` · ${money(b.prepaidCents)} prepaid` : ''}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {view.earns && !b.dead && <span className={`text-[15px] font-semibold ${b.earned ? 'sc-lime' : ''}`}>{b.earned ? '+' : ''}{money(b.cents)}</span>}
        <span className={`sc-pill ${b.earned ? 'sc-pill-in' : b.dead ? 'sc-pill-warn' : ''}`}>
          {b.dead ? 'Cancelled' : b.arrivedAt ? `Arrived ${clockLabel(b.arrivedAt)}` : b.night < view.today ? "Didn't arrive" : 'Not here yet'}
        </span>
      </div>
    </div>
  )

  return (
    <PromoterShell current="/promoter/booths" q={v.q} tier={view.tonight.tier} rateCents={view.earns ? view.tonight.rateCents : 0} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Your booths</h1>
      {view.earns && (
        <section className="sc-card" aria-label="Booth commission this week">
          <div className="sc-lab">Booth commission this week</div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="sc-num sc-lime text-[56px]">{money(week.boothsCents)}</div>
            {week.boothsPendingCents > 0 && <div className="sc-muted pb-1 text-right text-[14px]">{money(week.boothsPendingCents)} more<br />when they arrive</div>}
          </div>
          <p className="sc-muted m-0 mt-3 text-[14px]">
            You earn {s.boothPct}% of what a booth pays up front, once the booth arrives. A cancelled or refunded booth earns nothing.
          </p>
        </section>
      )}

      {!view.booths.available && (
        <Card label="Booths"><p className="m-0">Booths can&apos;t be read right now. Your bookings are safe and will show again shortly.</p></Card>
      )}

      {view.booths.available && (
        <>
          <Card label="Tonight and coming up">
            {upcoming.length === 0 && <p className="sc-muted m-0">No booths booked with your code yet. Send a booth link below to get your first.</p>}
            {upcoming.map((b, i) => <Row key={b.reference} b={b} i={i} />)}
          </Card>
          {past.length > 0 && <Card label="Earlier this week and last">{past.map((b, i) => <Row key={b.reference} b={b} i={i} />)}</Card>}
        </>
      )}

      <Card label="Your booth links">
        <p className="sc-muted m-0 mb-3 text-[14px]">
          A booth booked through your link carries your code <strong className="font-semibold text-luna-text">{view.promoter.code}</strong> automatically.
          A guest can also type it in the promoter code box when they book.
        </p>
        {links.length === 0 && <p className="sc-muted m-0 text-[14px]">Booth links aren&apos;t set up on this site yet.</p>}
        <div className="flex flex-col">
          {links.map((l, i) => (
            <div key={l.url} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
              <span className="min-w-0 truncate text-[15px] font-medium">{l.name}</span>
              <CopyButton text={l.url} label="Copy link" />
            </div>
          ))}
        </div>
      </Card>

      {view.earns && (
        <Card label="How a booth pays">
          <div className="flex flex-col gap-1">
            <KV left="Booth prepays" right="$450.00" />
            <KV left={`Your ${s.boothPct}%`} right={money(Math.round(45000 * s.boothPct / 100))} strong lime />
          </div>
        </Card>
      )}
    </PromoterShell>
  )
}
