'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CHAT_RULES, MAX_BODY, POLL_MS, REPORT_REASONS, chatTime, type ReportReason } from '@/lib/chat/logic'
import type { ChatMessage } from '@/lib/chat/data'

/**
 * One venue's chat. Asks for new messages every few seconds while it is on
 * screen (and straight away when the phone comes back to it), sends with an
 * id made here so a retry on a bad connection is stored once, and shows a
 * message the moment it is sent, marked "Sending" until the server has it.
 *
 * The Luna team (team) can pin, remove, and mute the promoter who wrote a
 * message. A promoter can report anyone's message and block another promoter.
 */
export function ChatRoom({ slug, venueName, initial, pinned: initialPinned, more: initialMore, team, canPost, muted, notify: initialNotify }: {
  slug: string
  venueName: string
  initial: ChatMessage[]
  pinned: ChatMessage[]
  more: boolean
  team: boolean
  canPost: boolean
  muted: boolean
  notify: boolean | null
}) {
  const [msgs, setMsgs] = useState<(ChatMessage & { sending?: boolean; failed?: boolean })[]>(initial)
  const [pinned, setPinned] = useState(initialPinned)
  const [more, setMore] = useState(initialMore)
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [notify, setNotify] = useState(initialNotify)
  const [open, setOpen] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastAt = useRef<string | null>(initial.length ? initial[initial.length - 1].at : null)
  const atBottom = useRef(true)

  const scrollDown = useCallback(() => {
    requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight }))
  }, [])

  useEffect(() => { scrollDown() }, [scrollDown])

  useEffect(() => {
    const onScroll = () => { atBottom.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160 }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const poll = useCallback(async () => {
    if (document.visibilityState !== 'visible') return
    const since = lastAt.current ?? new Date(Date.now() - 60_000).toISOString()
    try {
      const r = await fetch(`/api/chat?venue=${encodeURIComponent(slug)}&after=${encodeURIComponent(since)}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = await r.json() as { messages: ChatMessage[]; pinned: ChatMessage[]; removed: string[] }
      setPinned(d.pinned)
      setMsgs(prev => {
        const gone = new Set(d.removed)
        const have = new Set(prev.map(m => m.id))
        const next = prev.filter(m => !gone.has(m.id)).map(m => {
          const fresh = d.messages.find(x => x.id === m.id)
          return fresh ? { ...fresh } : m
        })
        for (const m of d.messages) if (!have.has(m.id)) next.push(m)
        return next
      })
      if (d.messages.length) {
        lastAt.current = d.messages[d.messages.length - 1].at
        if (atBottom.current) scrollDown()
      }
    } catch { /* next tick tries again */ }
  }, [slug, scrollDown])

  useEffect(() => {
    const t = setInterval(poll, POLL_MS)
    const onVis = () => { if (document.visibilityState === 'visible') poll() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [poll])

  async function send(id: string, body: string) {
    setMsgs(prev => prev.map(m => (m.id === id ? { ...m, sending: true, failed: false } : m)))
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venue: slug, id, body }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        setNote(d.error === 'too_fast' ? 'Slow down a little: try again in a minute.' : d.error === 'not_allowed' ? "That message has a word that isn't allowed in the chats." : d.error === 'muted' ? 'The Luna team has paused your posting in the chats.' : "That didn't send. Tap it to try again.")
        setMsgs(prev => prev.map(m => (m.id === id ? { ...m, sending: false, failed: true } : m)))
        return
      }
      setNote(null)
      setMsgs(prev => prev.map(m => (m.id === id ? { ...d.message } : m)))
      if (!lastAt.current || d.message.at > lastAt.current) lastAt.current = d.message.at
    } catch {
      setNote("That didn't send. Tap it to try again.")
      setMsgs(prev => prev.map(m => (m.id === id ? { ...m, sending: false, failed: true } : m)))
    }
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault()
    const body = text.trim()
    if (!body) return
    const id = crypto.randomUUID()
    setMsgs(prev => [...prev, { id, name: 'You', kind: team ? 'team' : 'promoter', body, at: new Date().toISOString(), pinned: false, mine: true, sending: true }])
    setText('')
    scrollDown()
    send(id, body)
  }

  async function older() {
    const first = msgs.find(m => !m.sending)
    if (!first) return
    try {
      const r = await fetch(`/api/chat?venue=${encodeURIComponent(slug)}&before=${encodeURIComponent(first.at)}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = await r.json() as { messages: ChatMessage[]; more: boolean }
      setMsgs(prev => [...d.messages.filter(m => !prev.some(p => p.id === m.id)), ...prev])
      setMore(d.more)
    } catch { /* the button stays */ }
  }

  async function act(id: string, action: 'remove' | 'pin' | 'unpin' | 'mute' | 'unmute') {
    setOpen(null)
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) }).catch(() => null)
    if (!r?.ok) { setNote("That didn't work. Try again."); return }
    if (action === 'remove') { setMsgs(prev => prev.filter(m => m.id !== id)); setPinned(prev => prev.filter(m => m.id !== id)) }
    if (action === 'mute') setNote('Muted: they can read the chats but not post. Unmute from any of their messages.')
    if (action === 'unmute') setNote('Unmuted: they can post again.')
    poll()
  }

  // The message box floats over the bottom of the chat, so bring the report
  // panel clear of it: Block is its last button.
  const reportRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) reportRef.current?.scrollIntoView({ block: 'center' }) }, [open])

  async function report(id: string, reason: ReportReason) {
    setOpen(null)
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, report: reason }) }).catch(() => null)
    if (!r?.ok) { setNote("That report didn't send. Try again."); return }
    setMsgs(prev => prev.filter(m => m.id !== id))
    setPinned(prev => prev.filter(m => m.id !== id))
    setNote("Reported. The Luna team will look at it, and you won't see it again.")
  }

  async function block(id: string) {
    setOpen(null)
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, block: true }) }).catch(() => null)
    if (!r?.ok) { setNote("That didn't work. Try again."); return }
    // The server leaves out everything they wrote, so load the chat afresh.
    window.location.reload()
  }

  async function toggleNotify() {
    const on = !notify
    setNotify(on)
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venue: slug, notify: on }) }).catch(() => null)
    if (!r?.ok) { setNotify(!on); setNote("That didn't save. Try again.") }
  }

  return (
    <div className="lp-chat flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 px-1">
        <p className="sc-muted m-0 text-[13px] leading-[18px]">{CHAT_RULES}</p>
        {notify !== null && (
          <button type="button" onClick={toggleNotify} aria-pressed={notify}
            className="flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-[13px] font-semibold"
            style={{ color: notify ? '#0a0a0c' : '#f4f4f0', background: notify ? 'var(--sc-lime)' : 'transparent', boxShadow: notify ? 'none' : 'inset 0 0 0 1px var(--sc-line)' }}>
            {notify ? 'Notifications on' : 'Notifications off'}
          </button>
        )}
      </div>

      {pinned.length > 0 && (
        <section aria-label="Pinned" className="sc-card flex flex-col gap-2" style={{ padding: '12px 16px' }}>
          <h2 className="sc-lab m-0">Pinned</h2>
          {pinned.map(p => (
            <div key={p.id} className="flex items-start justify-between gap-3">
              <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[21px]"><span className="sc-lime font-semibold">{p.name}:</span> {p.body}</p>
              {team && <button type="button" className="sc-link min-h-[44px] shrink-0 text-[13px]" onClick={() => act(p.id, 'unpin')}>Unpin</button>}
            </div>
          ))}
        </section>
      )}

      <div ref={listRef} className="flex flex-col gap-2" aria-live="polite" aria-label={`${venueName} chat`}>
        {more && (
          <button type="button" onClick={older} className="sc-btn sc-btn-line mx-auto min-h-[44px] text-[14px]">Show earlier messages</button>
        )}
        {msgs.length === 0 && (
          <p className="sc-muted m-0 px-1 py-6 text-center text-[15px]">No messages yet. Say hi to the {venueName} crew.</p>
        )}
        {msgs.map(m => (
          <div key={m.id} className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}>
            <div className="max-w-[85%] rounded-[16px] px-3.5 py-2.5"
              style={{ background: m.mine ? '#26301a' : '#1d1d24', boxShadow: m.kind === 'team' && !m.mine ? 'inset 0 0 0 1px var(--sc-lime)' : 'none' }}
              onClick={m.failed ? () => send(m.id, m.body) : undefined}>
              {!m.mine && (
                <div className="mb-0.5 flex items-center gap-2 text-[13px]">
                  <span className="font-semibold">{m.name}</span>
                  {m.kind === 'team' && <span className="sc-lime text-[12px] font-semibold">Luna team</span>}
                </div>
              )}
              <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-[21px]">{m.body}</p>
            </div>
            <div className="sc-muted mt-0.5 flex items-center gap-2 px-1 text-[12px]">
              <span>{m.sending ? 'Sending' : m.failed ? 'Not sent, tap to retry' : chatTime(m.at, Date.now())}</span>
              {team && !m.sending && !m.failed && (
                <button type="button" className="sc-link min-h-[32px] px-1 text-[12px]" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>Manage</button>
              )}
              {!team && !m.mine && (
                <button type="button" className="min-h-[44px] px-2 text-[12px] underline" aria-expanded={open === m.id}
                  aria-label={m.kind === 'promoter' ? `Report or block ${m.name}` : `Report this message from ${m.name}`}
                  onClick={() => setOpen(open === m.id ? null : m.id)}>{m.kind === 'promoter' ? 'Report or block' : 'Report'}</button>
              )}
            </div>
            {!team && !m.mine && open === m.id && (
              <div ref={reportRef} className="sc-card mt-1 flex w-full max-w-[420px] flex-col gap-2" style={{ padding: '12px 14px' }}>
                <p className="m-0 text-[14px] font-semibold">Report this message for</p>
                <div className="flex flex-wrap gap-2">
                  {REPORT_REASONS.map(r => (
                    <button key={r.key} type="button" className="sc-btn sc-btn-line min-h-[44px] px-3 text-[13px]" onClick={() => report(m.id, r.key)}>{r.label}</button>
                  ))}
                </div>
                {m.kind === 'promoter' && <>
                  <p className="sc-muted m-0 mt-1 text-[13px] leading-[18px]">Blocking hides everything {m.name} writes, in every chat. They aren&apos;t told, and you can undo it on the Chat tab.</p>
                  <button type="button" className="sc-btn sc-btn-line min-h-[44px] self-start px-3 text-[13px]" onClick={() => block(m.id)}>Block {m.name}</button>
                </>}
                <button type="button" className="sc-link min-h-[44px] self-start text-[13px]" onClick={() => setOpen(null)}>Cancel</button>
              </div>
            )}
            {team && open === m.id && (
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" className="sc-btn sc-btn-line min-h-[40px] px-3 text-[13px]" onClick={() => act(m.id, m.pinned ? 'unpin' : 'pin')}>{m.pinned ? 'Unpin' : 'Pin'}</button>
                <button type="button" className="sc-btn sc-btn-line min-h-[40px] px-3 text-[13px]" onClick={() => act(m.id, 'remove')}>Remove</button>
                {m.kind === 'promoter' && m.promoterId && <>
                  <button type="button" className="sc-btn sc-btn-line min-h-[40px] px-3 text-[13px]" onClick={() => act(m.id, 'mute')}>Mute {m.name}</button>
                  <button type="button" className="sc-btn sc-btn-line min-h-[40px] px-3 text-[13px]" onClick={() => act(m.id, 'unmute')}>Unmute</button>
                </>}
              </div>
            )}
          </div>
        ))}
      </div>

      {note && <p role="status" className="sc-coral m-0 px-1 text-[14px]">{note}</p>}

      {canPost ? (
        <form onSubmit={submit} className="lp-composer flex items-end gap-2 py-2">
          <label htmlFor="chat-text" className="sr-only">Message the {venueName} chat</label>
          <textarea id="chat-text" value={text} maxLength={MAX_BODY} rows={1} placeholder={`Message ${venueName}`}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); submit() } }}
            className="max-h-[140px] min-h-[48px] flex-1 resize-none rounded-[14px] px-3.5 py-3 text-[16px] leading-[22px]"
            style={{ background: '#1d1d24', border: '1px solid var(--sc-line)', color: '#f4f4f0' }} />
          <button type="submit" className="sc-btn shrink-0" disabled={!text.trim()}>Send</button>
        </form>
      ) : (
        <p className="sc-muted m-0 px-1 text-[14px]">{muted ? 'The Luna team has paused your posting in the chats. You can still read along.' : 'You can read this chat.'}</p>
      )}
    </div>
  )
}
