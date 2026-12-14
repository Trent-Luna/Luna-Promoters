import Link from 'next/link'
import { HELD_WORD, classifyNight, clockLabel, money, nightLabel, type FeedRow } from '@/lib/pay/logic'
import { loadView } from '../load'
import { Nudge } from '../nudge'
import { Card, PromoterShell } from '../shell'

export const dynamic = 'force-dynamic'

const TABS = [['tonight', 'Tonight'], ['coming', 'Coming up'], ['past', 'Past nights']] as const

export default async function Guests({ searchParams }: { searchParams?: { as?: string; tab?: string } }) {
  const { v, view } = await loadView(searchParams)
  const tab = TABS.some(t => t[0] === searchParams?.tab) ? searchParams!.tab! : 'tonight'
  const n = view.tonight
  const tonightRows = view.rows.filter(r => r.night === view.today)
  const state = new Map(n.heads.map(h => [h.row.registrationId, h]))
  const waiting = tonightRows.filter(r => r.status === 'registered')
  const site = process.env.NEXT_PUBLIC_SITE_URL || ''
  const sep = v.q ? '&' : '?'

  // Nights other than tonight, grouped.
  const byNight = new Map<string, FeedRow[]>()
  for (const r of view.rows) {
    if (r.night === view.today) continue
    const list = byNight.get(r.night); if (list) list.push(r); else byNight.set(r.night, [r])
  }
  const coming = [...byNight.entries()].filter(([d]) => d > view.today).sort((a, b) => a[0].localeCompare(b[0]))
  const past = [...byNight.entries()].filter(([d]) => d < view.today).sort((a, b) => b[0].localeCompare(a[0]))
  const people = (rows: FeedRow[]) => rows.reduce((a, r) => a + r.people, 0)

  return (
    <PromoterShell current="/promoter/guests" q={v.q} tier={n.tier} rateCents={view.earns ? n.rateCents : 0} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Your guests</h1>
      <div className="grid grid-cols-3 gap-1 rounded-[14px] p-1" style={{ background: '#141418' }} role="tablist" aria-label="Which nights">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/promoter/guests${v.q}${sep}tab=${key}`} role="tab" aria-selected={tab === key}
            className="flex min-h-[44px] items-center justify-center rounded-[10px] text-[14px] font-semibold no-underline"
            style={tab === key ? { background: 'var(--sc-lime)', color: '#0a0a0c' } : { color: '#a6a6b0' }}>{label}</Link>
        ))}
      </div>

      {tab === 'tonight' && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {[['In', n.inCount, true], ['On your list', n.onList, false], ['Not here yet', people(waiting), false]].map(([l, val, lime]) => (
              <div key={l as string} className="sc-card !px-3 !py-3 text-center">
                <div className={`sc-num text-[36px] ${lime ? 'sc-lime' : ''}`}>{val as number}</div>
                <div className="sc-lab mt-1 !text-[11px]">{l as string}</div>
              </div>
            ))}
          </div>
          {waiting.length > 0 && !v.preview && (
            <Nudge link={`${site}/p/${view.promoter.code}`} venue={waiting[0].venueName} count={people(waiting)} />
          )}
          <Card label={`${nightLabel(view.today)} · ${tonightRows.length} on your list`}>
            {tonightRows.length === 0 && <p className="sc-muted m-0">Nobody on your list for tonight yet. <Link className="sc-link" href={`/promoter/share${v.q}`}>Share your link</Link></p>}
            <div className="flex flex-col">
              {[...tonightRows].sort((a, b) => (b.checkedInAt ?? '').localeCompare(a.checkedInAt ?? '') || a.guestName.localeCompare(b.guestName)).map((r, i) => {
                const h = state.get(r.registrationId)
                return (
                  <div key={r.registrationId} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-medium">{r.guestName}{r.people > 1 ? ` + ${r.people - 1}` : ''}</div>
                      <div className="sc-muted truncate text-[13px]">
                        {r.venueName}
                        {h && !h.counted && h.reason ? ` · not counted: ${HELD_WORD[h.reason].replace("the promoter's", 'your')}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {h?.counted && view.earns && <span className="sc-lime text-[15px] font-semibold">+{money(h.cents ?? 0)}</span>}
                      {h ? <span className={`sc-pill ${h.counted ? 'sc-pill-in' : 'sc-pill-warn'}`}>In {clockLabel(r.checkedInAt!)}</span>
                        : r.status === 'no_entry' ? <span className="sc-pill sc-pill-warn">No entry</span>
                        : <span className="sc-pill">Not here yet</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </>
      )}

      {tab === 'coming' && (
        <Card label="Coming up">
          {coming.length === 0 && <p className="sc-muted m-0">Nobody on your list for a later night yet.</p>}
          {coming.map(([d, rows], i) => (
            <div key={d} className={`flex items-center justify-between gap-3 py-3 ${i ? 'sc-rule' : ''}`}>
              <div>
                <div className="text-[15px] font-medium">{nightLabel(d)}</div>
                <div className="sc-muted text-[13px]">{[...new Set(rows.map(r => r.venueName))].join(', ')}</div>
              </div>
              <div className="text-right"><span className="sc-num text-[28px]">{people(rows)}</span> <span className="sc-muted text-[13px]">on your list</span></div>
            </div>
          ))}
        </Card>
      )}

      {tab === 'past' && (
        <Card label="Past nights, last five weeks">
          {past.length === 0 && <p className="sc-muted m-0">No past nights yet.</p>}
          {past.map(([d, rows], i) => {
            const counted = classifyNight(rows, view.settings).filter(h => h.counted).reduce((a, h) => a + h.row.people, 0)
            const on = people(rows)
            return (
              <div key={d} className={`flex items-center justify-between gap-3 py-3 ${i ? 'sc-rule' : ''}`}>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium">{nightLabel(d)}</div>
                  <div className="sc-muted truncate text-[13px]">{[...new Set(rows.map(r => r.venueName))].join(', ')}</div>
                </div>
                <div className="shrink-0 text-right text-[14px]">
                  <div><span className="sc-lime font-semibold">{counted} in</span> <span className="sc-muted">of {on}</span></div>
                  <div className="sc-muted text-[13px]">{on ? Math.round((counted / on) * 100) : 0}% turned up</div>
                </div>
              </div>
            )
          })}
        </Card>
      )}
    </PromoterShell>
  )
}
