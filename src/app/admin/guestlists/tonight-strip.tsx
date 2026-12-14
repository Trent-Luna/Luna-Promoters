import Link from 'next/link'
import type { NightVenue } from '../tonight-board'
import { byPromoter, doorFeed, type TonightRow } from '@/lib/admin-tonight'
import { nightLabel } from '@/lib/pay/logic'

/**
 * Tonight across every venue the viewer runs, above the list builder: one
 * card per venue (tap it to open that list), the latest scans at the door,
 * and who brought the list. Trent, 14 Dec 2026, on the back end mock-ups:
 * every venue's list in one place.
 *
 * `rows` is null when tonight's guests could not be read: the cards still
 * show, and the two panels say so rather than "nobody".
 */
export function TonightStrip({ date, venues, rows, selected }:
  { date: string; venues: NightVenue[]; rows: TonightRow[] | null; selected?: string }) {
  if (venues.length === 0) return null
  const feed = rows ? doorFeed(rows) : []
  const promoters = rows ? byPromoter(rows) : []
  return (
    <section aria-label="Tonight" className="mb-6">
      <h2 className="eyebrow mb-2">Tonight · {nightLabel(date)}</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {venues.map(v => {
          const pct = v.registered > 0 ? Math.round((v.checked_in / v.registered) * 100) : 0
          const on = v.venue_id === selected
          return (
            <Link key={v.venue_id} href={`/admin/guestlists?venue=${v.venue_id}&date=${date}`} aria-current={on ? 'true' : undefined}
              className={`card block p-4 transition ${on ? '!border-luna-gold/70' : 'hover:border-white/20'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{v.venue_name}</span>
                <span className={`text-xs whitespace-nowrap ${v.guestlist_open ? 'text-emerald-400' : 'text-luna-muted'}`}>{v.event_id ? (v.guestlist_open ? 'List open' : 'List closed') : 'No night'}</span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold tabular-nums">{v.checked_in}</span>
                <span className="text-xs text-luna-muted">in of {v.registered}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-white/[0.07] overflow-hidden" role="img" aria-label={`${pct}% of the list is in`}>
                <div className={`h-full rounded-full ${v.checked_in > 0 ? 'bg-emerald-400' : 'bg-luna-gold'}`} style={{ width: `${pct}%` }} />
              </div>
              {v.no_entry > 0 && <div className="mt-2 text-xs text-luna-muted">{v.no_entry} no entry</div>}
            </Link>
          )
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-3 mt-3 items-start">
        <div className="card p-5">
          <h3 className="font-bold mb-1">At the door</h3>
          {rows === null && <p className="text-sm text-luna-muted py-2">Tonight&apos;s scans couldn&apos;t be read just now.</p>}
          {rows !== null && feed.length === 0 && <p className="text-sm text-luna-muted py-2">Nobody has been scanned yet tonight.</p>}
          {feed.map((e, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07] first:border-0">
              <div className="min-w-0">
                <div className="font-semibold truncate">{e.name}</div>
                <div className="text-xs text-luna-muted truncate">{e.venue} · {e.via}</div>
              </div>
              <span className={`shrink-0 text-sm tabular-nums ${e.refused ? 'text-red-400' : ''}`}>{e.refused ? `No entry ${e.when}` : e.when}</span>
            </div>
          ))}
        </div>
        <div className="card p-5">
          <h3 className="font-bold mb-1">Who brought tonight&apos;s lists</h3>
          {rows === null && <p className="text-sm text-luna-muted py-2">Tonight&apos;s lists couldn&apos;t be read just now.</p>}
          {rows !== null && promoters.length === 0 && <p className="text-sm text-luna-muted py-2">Nobody is on a list for tonight yet.</p>}
          {promoters.map(p => (
            <div key={p.name} className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07] first:border-0">
              <span className="min-w-0 truncate font-semibold">{p.name}</span>
              <span className="shrink-0 text-sm tabular-nums">{p.in} in of {p.onList}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
