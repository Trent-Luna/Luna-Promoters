import Link from 'next/link'
import type { Room } from '@/lib/chat/data'
import { chatTime } from '@/lib/chat/logic'
import { ScoreIcon } from '../score-ui'

/** Every venue's chat as a list: last message, unread count. Shared by the promoter tab and Admin > Chats. */
export function RoomList({ rooms, base, q = '' }: { rooms: Room[]; base: string; q?: string }) {
  const now = Date.now()
  return (
    <section aria-label="Venue chats" className="sc-card" style={{ padding: '4px 16px' }}>
      {rooms.map((r, i) => (
        <Link key={r.id} href={`${base}/${r.slug}${q}`} className={`flex min-h-[64px] items-center gap-3 py-3 no-underline ${i ? 'sc-rule' : ''}`} style={{ color: '#f4f4f0' }}>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[16px] font-semibold">{r.name}</span>
              {r.last && <span className="sc-muted shrink-0 text-[12px]">{chatTime(r.last.at, now)}</span>}
            </div>
            <div className="sc-muted truncate text-[14px]">{r.last ? `${r.last.name}: ${r.last.body}` : 'No messages yet'}</div>
          </div>
          {r.unread > 0 && (
            <span className="sc-pill-in flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-2 text-[12px] font-semibold" aria-label={`${r.unread} unread`}>
              {r.unread > 99 ? '99+' : r.unread}
            </span>
          )}
          <ScoreIcon name="next" size={18} />
        </Link>
      ))}
    </section>
  )
}
