'use client'
import Link from 'next/link'
import { useState } from 'react'
import { money } from '@/lib/pay/logic'
import type { BoardJson, BoardLine } from '@/lib/pay/board'
import { TIER_DOT } from './score-ui'

type Which = 'tonight' | 'month'

/**
 * The leaderboard on the Tonight tab: tonight's, with a switch to the leaders
 * over the tier window and about what their guests pay.
 *
 * Trent, 16 Dec 2026: "tonight's leaderboard but a little tab to switch to
 * the monthly leaders so people can see how much they could potentially earn".
 *
 * Tonight's rows arrive with the live count every 15 seconds, so the board
 * moves as the door scans people in. `board` null means it couldn't be read:
 * that is said, never drawn as an empty board.
 */
export function LeaderBoard({ board, q }: { board: BoardJson | null; q: string }) {
  const [which, setWhich] = useState<Which>('tonight')
  const rows: BoardLine[] = board ? board[which] : []
  const tab = (id: Which, label: string) => {
    const on = which === id
    return (
      <button type="button" role="tab" id={`board-tab-${id}`} aria-selected={on} aria-controls="board-panel" onClick={() => setWhich(id)}
        className="min-h-[44px] flex-1 rounded-[9px] px-3 text-[14px] font-semibold"
        style={on ? { background: 'var(--sc-lime)', color: '#0a0a0c' } : { color: '#f4f4f0' }}>
        {label}
      </button>
    )
  }
  return (
    <section aria-label="Leaderboard" className="sc-card">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="sc-lab m-0">Leaderboard</h2>
        <Link className="sc-link text-[14px]" href={`/promoter/tiers${q}`}>Tiers</Link>
      </div>
      <div role="tablist" aria-label="Which leaderboard" className="mb-2 flex gap-1 rounded-[12px] p-1" style={{ background: '#1d1d24', boxShadow: 'inset 0 0 0 1px var(--sc-line)' }}>
        {tab('tonight', 'Tonight')}
        {tab('month', board ? `Last ${board.windowDays} days` : 'This month')}
      </div>
      <div role="tabpanel" id="board-panel" aria-labelledby={`board-tab-${which}`}>
        {board === null && <p className="sc-muted m-0 py-2">The leaderboard can&apos;t be read right now.</p>}
        {board !== null && rows.length === 0 && (
          <p className="sc-muted m-0 py-2">{which === 'tonight' ? 'Nobody on the board yet tonight. First guest in takes the lead.' : 'Nobody on the board yet. Be the first.'}</p>
        )}
        {rows.map((r, i) => (
          <div key={`${r.rank}-${r.name}-${i}`} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="sc-num w-7 text-[22px]" style={{ color: r.me ? 'var(--sc-lime)' : '#a6a6b0' }}>{r.rank}</span>
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TIER_DOT[r.tier] }} />
              <span className={`truncate text-[15px] ${r.me ? 'font-semibold' : 'font-medium'}`}>{r.me ? 'You' : r.name}</span>
              {r.staff && <span className="sc-muted shrink-0 text-[12px]">Staff</span>}
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[15px] font-semibold">{r.count} in</div>
              {which === 'month' && r.aboutCents > 0 && <div className="sc-lime text-[13px] font-semibold">about {money(r.aboutCents)}</div>}
            </div>
          </div>
        ))}
        {which === 'month' && rows.length > 0 && (
          <p className="sc-muted m-0 mt-3 text-[13px] leading-[18px]">
            About what that many guests pays at today&apos;s rates, milestones included. Booths are on top. It isn&apos;t what anyone was actually paid.{rows.some(r => r.staff && r.aboutCents === 0) ? " Staff are ranked but aren't paid per guest." : ''}
          </p>
        )}
      </div>
    </section>
  )
}
