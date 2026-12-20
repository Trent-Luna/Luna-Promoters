import Link from 'next/link'
import type { ReactNode } from 'react'
import { HELD_WORD, classifyNight, clockLabel, money, nightLabel, type FeedRow, type Head } from '@/lib/pay/logic'
import { pastNight } from '@/lib/pay/past-night'
import { loadView } from '../load'
import { Nudge } from '../nudge'
import { Card, PromoterShell, ScoreIcon } from '../shell'

export const dynamic = 'force-dynamic'

const TABS = [['tonight', 'Tonight'], ['coming', 'Coming up'], ['past', 'Past nights']] as const

export default async function Guests({ searchParams }: { searchParams?: { as?: string; tab?: string; night?: string } }) {
  const { v, view } = await loadView(searchParams)
  const tab = TABS.some(t => t[0] === searchParams?.tab) ? searchParams!.tab! : 'tonight'
  const n = view.tonight
  const tonightRows = view.rows.filter(r => r.night === view.today)
  const state = new Map(n.heads.map(h => [h.row.registrationId, h]))
  const waiting = tonightRows.filter(r => r.status === 'registered')
  const site = process.env.NEXT_PUBLIC_SITE_URL || ''
  const sep = v.q ? '&' : '?'
  // A past night opened from the list (Trent, 15 Dec 2026: "click the night
  // and see who scanned in"). Only a night in this promoter's own rows.
  const opened = tab === 'past' ? pastNight(view.rows, searchParams?.night, view.today, view.settings) : null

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
    <PromoterShell layout="single" current="/promoter/guests" q={v.q} tier={n.tier} rateCents={view.earns ? n.rateCents : 0} preview={v.preview ? view.promoter.name : null}>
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
          <Tiles tiles={[['In', n.inCount, true], ['On your list', n.onList, false], ['Not here yet', people(waiting), false]]} />
          {waiting.length > 0 && !v.preview && (
            <Nudge link={`${site}/p/${view.promoter.code}`} venue={waiting[0].venueName} count={people(waiting)} />
          )}
          <Card label={`${nightLabel(view.today)} · ${tonightRows.length} on your list`}>
            {tonightRows.length === 0 && <p className="sc-muted m-0">Nobody on your list for tonight yet. <Link className="sc-link" href={`/promoter/share${v.q}`}>Share your link</Link></p>}
            <div className="flex flex-col">
              {[...tonightRows].sort((a, b) => (b.checkedInAt ?? '').localeCompare(a.checkedInAt ?? '') || a.guestName.localeCompare(b.guestName)).map((r, i) => {
                const h = state.get(r.registrationId)
                return (
                  <GuestRow key={r.registrationId} r={r} h={h} first={i === 0}
                    extra={h?.counted && view.earns && <span className="sc-lime text-[15px] font-semibold">+{money(h.cents ?? 0)}</span>} />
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

      {tab === 'past' && opened && (
        <>
          <Link href={`/promoter/guests${v.q}${sep}tab=past`}
            className="flex min-h-[44px] items-center gap-1.5 self-start px-1 text-[15px] font-medium text-luna-text no-underline">
            <ScoreIcon name="back" size={20} /><span>Past nights</span>
          </Link>
          <Tiles tiles={[['In', opened.inPeople, true], ['On your list', opened.onList, false], ["Didn't come", opened.noShowPeople, false]]} />
          <Card label={`${nightLabel(opened.night)} · ${opened.venues.join(', ')}`}>
            <div className="flex flex-col">
              {opened.rows.map((r, i) => (
                <GuestRow key={r.registrationId} r={r} h={opened.heads.get(r.registrationId)} first={i === 0} past />
              ))}
            </div>
          </Card>
        </>
      )}

      {tab === 'past' && !opened && (
        <Card label="Past nights, last five weeks">
          {past.length === 0 && <p className="sc-muted m-0">No past nights yet.</p>}
          {past.map(([d, rows], i) => {
            const counted = classifyNight(rows, view.settings).filter(h => h.counted).reduce((a, h) => a + h.row.people, 0)
            const on = people(rows)
            return (
              <Link key={d} href={`/promoter/guests${v.q}${sep}tab=past&night=${d}`}
                className={`flex items-center justify-between gap-3 py-3 no-underline ${i ? 'sc-rule' : ''}`}>
                <div className="min-w-0">
                  <div className="text-[15px] font-medium">{nightLabel(d)}</div>
                  <div className="sc-muted truncate text-[13px]">{[...new Set(rows.map(r => r.venueName))].join(', ')}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right text-[14px]">
                    <div><span className="sc-lime font-semibold">{counted} in</span> <span className="sc-muted">of {on}</span></div>
                    <div className="sc-muted text-[13px]">{on ? Math.round((counted / on) * 100) : 0}% turned up</div>
                  </div>
                  <span className="sc-muted"><ScoreIcon name="next" size={18} /></span>
                </div>
              </Link>
            )
          })}
        </Card>
      )}
    </PromoterShell>
  )
}

/** The three counts above a night's list. */
function Tiles({ tiles }: { tiles: [string, number, boolean][] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {tiles.map(([l, val, lime]) => (
        <div key={l} className="sc-card !px-3 !py-3 text-center">
          <div className={`sc-num text-[36px] ${lime ? 'sc-lime' : ''}`}>{val}</div>
          <div className="sc-lab mt-1 !text-[11px]">{l}</div>
        </div>
      ))}
    </div>
  )
}

/**
 * One guest on a night's list: who, where, and whether they were scanned in.
 * Tonight says "Not here yet"; a past night that is over says "Didn't come".
 */
function GuestRow({ r, h, first, past = false, extra }: { r: FeedRow; h?: Head; first: boolean; past?: boolean; extra?: ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2.5 ${first ? '' : 'sc-rule'}`}>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-medium">{r.guestName}{r.people > 1 ? ` + ${r.people - 1}` : ''}</div>
        <div className="sc-muted truncate text-[13px]">
          {r.venueName}
          {h && !h.counted && h.reason ? ` · not counted: ${HELD_WORD[h.reason].replace("the promoter's", 'your')}` : ''}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {extra}
        {h ? <span className={`sc-pill ${h.counted ? 'sc-pill-in' : 'sc-pill-warn'}`}>In {clockLabel(r.checkedInAt!)}</span>
          : r.status === 'no_entry' ? <span className="sc-pill sc-pill-warn">No entry</span>
          : <span className="sc-pill">{past ? "Didn't come" : 'Not here yet'}</span>}
      </div>
    </div>
  )
}
