import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import {
  blockAuthor, chatReady, loadMessages, markRead, moderate, postMessage, removedSince, reportMessage, resolveChatter,
  resolveReports, setNotify, unblock, venueBySlug,
  type ModAction,
} from '@/lib/chat/data'
import { canModerate, canPost, canRead, cleanBody, hasSlur, isReportReason, isUuid } from '@/lib/chat/logic'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

/**
 * Venue chats (src/lib/chat). Who is asking always comes from the session,
 * never from the request: a promoter is themselves, the Luna team is an
 * admin. Nobody else reads or writes a chat.
 */
async function who() {
  const s = await getSession()
  if (!s) return { error: json({ error: 'signed_out' }, 401) } as const
  const db = createServiceClient()
  if (!(await chatReady(db))) return { error: json({ error: 'not_on' }, 404) } as const
  const me = await resolveChatter(db, s)
  if (!canRead(me.chatter)) return { error: json({ error: 'forbidden' }, 403) } as const
  return { db, me } as const
}

const isoOrNull = (s: string | null) => (s && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null)

/**
 * GET ?venue=<slug>            the latest messages, and marks the chat read
 * GET ?venue=<slug>&after=<t>  anything newer, asked every few seconds
 * GET ?venue=<slug>&before=<t> the page before, when scrolling up
 */
export async function GET(req: Request) {
  const w = await who()
  if ('error' in w) return w.error
  const sp = new URL(req.url).searchParams
  const venue = await venueBySlug(w.db, sp.get('venue') ?? '')
  if (!venue) return json({ error: 'not_found' }, 404)
  const after = isoOrNull(sp.get('after'))
  const before = isoOrNull(sp.get('before'))
  const [page, removed] = await Promise.all([
    loadMessages(w.db, w.me, venue.id, { after: after ?? undefined, before: before ?? undefined }),
    after ? removedSince(w.db, venue.id, new Date(Date.parse(after) - 5 * 60_000).toISOString()) : Promise.resolve([]),
  ])
  if (!before) await markRead(w.db, w.me.userId, venue.id)
  return json({ ...page, removed })
}

/**
 * POST { venue, id, body }      send a message (id made by the phone)
 * POST { venue, notify }        this chat's notifications on or off
 * POST { id, report: <reason> } report a message to the Luna team
 * POST { id, block: true }      hide everything from whoever wrote a message
 * POST { unblock: <person> }    undo that, from the caller's own list
 * POST { id, action }           the Luna team: remove, keep, pin, unpin, mute, unmute
 */
export async function POST(req: Request) {
  const w = await who()
  if ('error' in w) return w.error
  let b: any
  try { b = await req.json() } catch { return json({ error: 'bad_request' }, 400) }

  if (typeof b?.action === 'string') {
    if (!canModerate(w.me.chatter)) return json({ error: 'forbidden' }, 403)
    if (b.action === 'keep' && isUuid(b.id)) {
      return (await resolveReports(w.db, w.me, b.id)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
    }
    const actions: ModAction[] = ['remove', 'pin', 'unpin', 'mute', 'unmute']
    if (!isUuid(b.id) || !actions.includes(b.action)) return json({ error: 'bad_request' }, 400)
    return (await moderate(w.db, w.me, b.id, b.action)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
  }

  // A muted promoter can still report and block: being paused from posting
  // doesn't take away protection from other people.
  if (b?.report !== undefined || b?.block === true) {
    if (!isUuid(b.id)) return json({ error: 'bad_request' }, 400)
    if (b.block === true) return (await blockAuthor(w.db, w.me, b.id)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
    if (!isReportReason(b.report)) return json({ error: 'bad_request' }, 400)
    return (await reportMessage(w.db, w.me, b.id, b.report)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
  }
  if (b?.unblock !== undefined) {
    if (!isUuid(b.unblock)) return json({ error: 'bad_request' }, 400)
    return (await unblock(w.db, w.me, b.unblock)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
  }

  const venue = await venueBySlug(w.db, typeof b?.venue === 'string' ? b.venue : '')
  if (!venue) return json({ error: 'not_found' }, 404)

  if (typeof b?.notify === 'boolean') {
    return (await setNotify(w.db, w.me.userId, venue.id, b.notify)) ? json({ ok: true }) : json({ error: 'failed' }, 500)
  }

  if (!canPost(w.me.chatter)) return json({ error: w.me.chatter.muted ? 'muted' : 'forbidden' }, 403)
  const body = cleanBody(b?.body)
  if (!isUuid(b?.id) || !body) return json({ error: 'bad_request' }, 400)
  if (hasSlur(body)) return json({ error: 'not_allowed' }, 422)
  const res = await postMessage(w.db, w.me, venue, b.id, body)
  if (!res.ok) return json({ error: res.error }, res.error === 'too_fast' ? 429 : 500)
  return json({ message: res.message })
}
