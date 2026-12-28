'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { REPORT_REASONS, chatTime } from '@/lib/chat/logic'
import type { Blocked, Report } from '@/lib/chat/data'

async function post(body: unknown): Promise<boolean> {
  const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  return !!r?.ok
}

/** Who a promoter has blocked, on their Chat tab. Shown only when there is somebody. */
export function BlockedList({ people }: { people: Blocked[] }) {
  const router = useRouter()
  const [note, setNote] = useState<string | null>(null)
  if (!people.length) return null
  async function undo(id: string) {
    if (await post({ unblock: id })) { setNote(null); router.refresh() } else setNote("That didn't work. Try again.")
  }
  return (
    <section aria-label="Blocked people" className="sc-card" style={{ padding: '12px 16px' }}>
      <h2 className="sc-lab m-0">Blocked</h2>
      {people.map(p => (
        <div key={p.id} className="flex min-h-[48px] items-center justify-between gap-3">
          <span className="truncate text-[15px]">{p.name}</span>
          <button type="button" className="sc-link min-h-[44px] shrink-0 text-[14px]" aria-label={`Unblock ${p.name}`} onClick={() => undo(p.id)}>Unblock</button>
        </div>
      ))}
      {note && <p role="status" className="sc-coral m-0 text-[14px]">{note}</p>}
    </section>
  )
}

/** Reported messages waiting on the Luna team, at the top of Admin > Chats. */
export function ReportList({ reports }: { reports: Report[] | null }) {
  const router = useRouter()
  const [note, setNote] = useState<string | null>(null)
  if (reports && !reports.length) return null
  async function settle(id: string, action: 'remove' | 'keep') {
    if (await post({ id, action })) { setNote(null); router.refresh() } else setNote("That didn't work. Try again.")
  }
  return (
    <section aria-label="Reported messages" className="sc-card flex flex-col gap-3" style={{ padding: '14px 16px' }}>
      <h2 className="sc-lab m-0">Reported messages</h2>
      {!reports && <p className="sc-coral m-0 text-[14px]">Reports couldn&apos;t be loaded. Refresh to try again.</p>}
      {reports?.map((r, i) => (
        <div key={r.messageId} className={`flex flex-col gap-2 ${i ? 'sc-rule pt-3' : ''}`}>
          <p className="sc-muted m-0 text-[13px]">
            {r.name} in {r.venue}, {chatTime(r.at, Date.now())}. Reported by {r.count} {r.count === 1 ? 'person' : 'people'}: {r.reasons.map(k => REPORT_REASONS.find(x => x.key === k)?.label.toLowerCase()).join(', ')}.
          </p>
          <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[21px]">{r.body}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="sc-btn sc-btn-line min-h-[44px] px-3 text-[13px]" onClick={() => settle(r.messageId, 'remove')}>Remove message</button>
            <button type="button" className="sc-btn sc-btn-line min-h-[44px] px-3 text-[13px]" onClick={() => settle(r.messageId, 'keep')}>Keep it</button>
          </div>
        </div>
      ))}
      {note && <p role="status" className="sc-coral m-0 text-[14px]">{note}</p>}
    </section>
  )
}
