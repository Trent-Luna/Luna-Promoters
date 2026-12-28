/**
 * Venue chats: reading and writing. Server only.
 *
 * Every function takes the service-role client, so the caller settles WHO is
 * asking first: resolveChatter() reads the session's own user, never an id
 * from the request (src/app/api/chat/route.ts, the chat pages).
 *
 * Written so the app is unharmed while this is not set up: until migration
 * 0068 is applied every read answers "nothing" and the Chat tab says the chats
 * aren't on yet. Nothing throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { hasRole, type SessionInfo } from '@/lib/auth'
import { apnsConfigured, sendApns } from '@/lib/push/apns'
import {
  PAGE, PER_MINUTE, canBlock, chatAlert, chatName, notifyByDefault, orderRooms, shouldNotify, teamName,
  type Chatter, type ReportReason,
} from './logic'

type Db = SupabaseClient<any, any, any>

/** False until migration 0068 is applied. */
export async function chatReady(db: Db): Promise<boolean> {
  try {
    const { error } = await db.from('venue_chat_messages').select('id').limit(1)
    return !error
  } catch {
    return false
  }
}

export interface Me {
  userId: string
  chatter: Chatter
  /** The name their messages carry. */
  name: string
  kind: 'promoter' | 'team'
  promoterId: string | null
  preferredVenueId: string | null
  otherVenueIds: string[]
}

/**
 * Who is asking, from their session. The Luna team is an admin; a promoter is
 * an approved one. Anybody else is neither, and canRead() says no.
 */
export async function resolveChatter(db: Db, s: SessionInfo): Promise<Me> {
  const team = hasRole(s, 'admin')
  let promoter: { id: string; full_name: string | null; status: string; preferred_venue_id: string | null; other_venue_ids: string[] | null } | null = null
  if (s.promoterId) {
    const { data } = await db.from('promoters')
      .select('id, full_name, status, preferred_venue_id, other_venue_ids').eq('id', s.promoterId).maybeSingle()
    promoter = (data as any) ?? null
  }
  const isPromoter = hasRole(s, 'promoter') && promoter?.status === 'approved'
  let muted = false
  if (isPromoter && promoter) {
    try {
      const { data } = await db.from('venue_chat_mutes').select('promoter_id').eq('promoter_id', promoter.id).maybeSingle()
      muted = !!data
    } catch { /* no table yet: nobody is muted */ }
  }
  let name: string
  if (team) {
    const { data } = await db.from('users').select('full_name, email').eq('id', s.userId).maybeSingle()
    name = teamName((data as any)?.full_name, (data as any)?.email)
  } else {
    name = chatName(promoter?.full_name)
  }
  return {
    userId: s.userId,
    chatter: { team, promoter: isPromoter, muted },
    name,
    kind: team ? 'team' : 'promoter',
    promoterId: promoter?.id ?? null,
    preferredVenueId: promoter?.preferred_venue_id ?? null,
    otherVenueIds: promoter?.other_venue_ids ?? [],
  }
}

export interface Venue { id: string; name: string; slug: string }

export async function loadVenues(db: Db): Promise<Venue[]> {
  const { data } = await db.from('venues').select('id, name, slug').eq('active', true).order('name')
  return (data ?? []) as Venue[]
}

export async function venueBySlug(db: Db, slug: string): Promise<Venue | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null
  const { data } = await db.from('venues').select('id, name, slug').eq('slug', slug).eq('active', true).maybeSingle()
  return (data as Venue) ?? null
}

export interface ChatMessage {
  id: string
  name: string
  kind: 'promoter' | 'team'
  body: string
  at: string
  pinned: boolean
  /** Written by whoever is looking. */
  mine: boolean
  /** Set for the team only: so a promoter can be muted from their message. */
  promoterId?: string | null
}

function toMessage(r: any, me: Me): ChatMessage {
  return {
    id: r.id,
    name: r.author_name,
    kind: r.author_kind,
    body: r.body,
    at: r.created_at,
    pinned: !!r.pinned_at,
    mine: r.author_user_id === me.userId,
    ...(me.chatter.team ? { promoterId: r.author_promoter_id } : {}),
  }
}

/** What one person never sees: people they have blocked, and messages they have reported. */
interface Hidden { users: string[]; messages: string[] }

/** The Luna team sees everything, or it could not moderate. */
async function loadHidden(db: Db, me: Me): Promise<Hidden> {
  if (me.chatter.team) return { users: [], messages: [] }
  try {
    const [b, r] = await Promise.all([
      db.from('venue_chat_blocks').select('blocked_user_id').eq('blocker_user_id', me.userId),
      db.from('venue_chat_reports').select('message_id').eq('reporter_user_id', me.userId).order('created_at', { ascending: false }).limit(200),
    ])
    return {
      users: ((b.data ?? []) as any[]).map(x => x.blocked_user_id),
      messages: ((r.data ?? []) as any[]).map(x => x.message_id),
    }
  } catch {
    return { users: [], messages: [] }
  }
}

/** Leaves the hidden rows out in the query itself, so a page is still a full page. */
function withoutHidden(q: any, h: Hidden): any {
  if (h.users.length) q = q.not('author_user_id', 'in', `(${h.users.join(',')})`)
  if (h.messages.length) q = q.not('id', 'in', `(${h.messages.join(',')})`)
  return q
}

const COLS = 'id, author_user_id, author_promoter_id, author_name, author_kind, body, created_at, pinned_at'

/**
 * A venue's messages, oldest first: the latest PAGE, or those after a time
 * (the 4-second check), or the PAGE before a time (scrolling up). Removed
 * messages never leave the server. Pinned messages come separately.
 */
export async function loadMessages(db: Db, me: Me, venueId: string, opts: { after?: string; before?: string } = {}): Promise<{ messages: ChatMessage[]; pinned: ChatMessage[]; more: boolean }> {
  try {
    const hidden = await loadHidden(db, me)
    let q = withoutHidden(db.from('venue_chat_messages').select(COLS).eq('venue_id', venueId).is('deleted_at', null), hidden)
    if (opts.after) q = q.gt('created_at', opts.after).order('created_at', { ascending: true }).limit(200)
    else {
      if (opts.before) q = q.lt('created_at', opts.before)
      q = q.order('created_at', { ascending: false }).limit(PAGE + 1)
    }
    const [{ data, error }, pins] = await Promise.all([
      q,
      withoutHidden(db.from('venue_chat_messages').select(COLS).eq('venue_id', venueId).is('deleted_at', null), hidden)
        .not('pinned_at', 'is', null).order('pinned_at', { ascending: false }).limit(3),
    ])
    if (error) return { messages: [], pinned: [], more: false }
    let rows = (data ?? []) as any[]
    let more = false
    if (!opts.after) {
      more = rows.length > PAGE
      rows = rows.slice(0, PAGE).reverse()
    }
    return { messages: rows.map(r => toMessage(r, me)), pinned: ((pins.data ?? []) as any[]).map(r => toMessage(r, me)), more }
  } catch {
    return { messages: [], pinned: [], more: false }
  }
}

/** Ids of messages removed since a time, so an open chat drops them too. */
export async function removedSince(db: Db, venueId: string, since: string): Promise<string[]> {
  try {
    const { data } = await db.from('venue_chat_messages').select('id').eq('venue_id', venueId).gt('deleted_at', since)
    return ((data ?? []) as any[]).map(r => r.id)
  } catch {
    return []
  }
}

export async function markRead(db: Db, userId: string, venueId: string): Promise<void> {
  try {
    await db.from('venue_chat_reads').upsert({ user_id: userId, venue_id: venueId, last_read_at: new Date().toISOString() }, { onConflict: 'user_id,venue_id' })
  } catch { /* the dot stays until next time */ }
}

export interface Room extends Venue {
  last: { name: string; body: string; at: string } | null
  unread: number
  notify: boolean
}

/** Every venue's chat for the Chat tab: the last message, how many unread, and the switch. */
export async function loadRooms(db: Db, me: Me): Promise<Room[]> {
  const venues = orderRooms(await loadVenues(db), me.preferredVenueId, me.otherVenueIds)
  const ids = venues.map(v => v.id)
  if (!ids.length) return []
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const hidden = await loadHidden(db, me)
  const [msgs, reads, prefs] = await Promise.all([
    withoutHidden(db.from('venue_chat_messages').select('venue_id, author_user_id, author_name, body, created_at')
      .in('venue_id', ids).is('deleted_at', null).gt('created_at', since), hidden).order('created_at', { ascending: false }).limit(2000),
    db.from('venue_chat_reads').select('venue_id, last_read_at').eq('user_id', me.userId),
    db.from('venue_chat_prefs').select('venue_id, notify').eq('user_id', me.userId),
  ])
  const readAt = new Map(((reads.data ?? []) as any[]).map(r => [r.venue_id, Date.parse(r.last_read_at)]))
  const pref = new Map(((prefs.data ?? []) as any[]).map(r => [r.venue_id, r.notify === true]))
  return venues.map(v => {
    const mine = ((msgs.data ?? []) as any[]).filter(m => m.venue_id === v.id)
    const seen = readAt.get(v.id) ?? 0
    const lastRow = mine[0]
    return {
      ...v,
      last: lastRow ? { name: lastRow.author_name, body: lastRow.body, at: lastRow.created_at } : null,
      unread: mine.filter(m => m.author_user_id !== me.userId && Date.parse(m.created_at) > seen).length,
      notify: pref.has(v.id) ? pref.get(v.id)! : (me.kind === 'promoter' && notifyByDefault(v.id, me.preferredVenueId, me.otherVenueIds)),
    }
  })
}

/** How many chats have something unread, for the dot on the Chat tab. */
export async function unreadRooms(db: Db, me: Me): Promise<number> {
  try {
    return (await loadRooms(db, me)).filter(r => r.unread > 0).length
  } catch {
    return 0
  }
}

export async function setNotify(db: Db, userId: string, venueId: string, on: boolean): Promise<boolean> {
  try {
    const { error } = await db.from('venue_chat_prefs').upsert({ user_id: userId, venue_id: venueId, notify: on }, { onConflict: 'user_id,venue_id' })
    return !error
  } catch {
    return false
  }
}

export type PostResult = { ok: true; message: ChatMessage } | { ok: false; error: 'too_fast' | 'failed' }

/**
 * Store a message. The id comes from the phone, so the same message sent
 * twice is stored once. Then the phones of those who follow the venue are
 * told (notifyRoom), without holding up the sender if that is slow or fails.
 */
export async function postMessage(db: Db, me: Me, venue: Venue, id: string, body: string): Promise<PostResult> {
  try {
    const minuteAgo = new Date(Date.now() - 60_000).toISOString()
    const { count } = await db.from('venue_chat_messages').select('id', { count: 'exact', head: true })
      .eq('author_user_id', me.userId).gt('created_at', minuteAgo)
    if ((count ?? 0) >= PER_MINUTE) return { ok: false, error: 'too_fast' }
    const row = {
      id, venue_id: venue.id, author_user_id: me.userId, author_promoter_id: me.promoterId,
      author_name: me.name, author_kind: me.kind, body,
    }
    const { data, error } = await db.from('venue_chat_messages').upsert(row, { onConflict: 'id', ignoreDuplicates: true }).select(COLS).maybeSingle()
    if (error) return { ok: false, error: 'failed' }
    // ignoreDuplicates returns nothing for a repeat: read the stored one.
    const stored = data ?? (await db.from('venue_chat_messages').select(COLS).eq('id', id).maybeSingle()).data
    if (!stored) return { ok: false, error: 'failed' }
    await markRead(db, me.userId, venue.id)
    if (data) await notifyRoom(db, venue, me, body, (stored as any).created_at).catch(() => {})
    return { ok: true, message: toMessage(stored, me) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/**
 * Tell the phones of approved promoters who follow this venue's chat. Each
 * phone at most once every ten minutes per chat, and never if they have
 * already read past the message (logic.ts, shouldNotify).
 */
async function notifyRoom(db: Db, venue: Venue, me: Me, body: string, at: string): Promise<void> {
  if (!apnsConfigured()) return
  const [proms, prefs, reads, blocks] = await Promise.all([
    db.from('promoters').select('id, user_id, preferred_venue_id, other_venue_ids').eq('status', 'approved').not('user_id', 'is', null),
    db.from('venue_chat_prefs').select('user_id, notify').eq('venue_id', venue.id),
    db.from('venue_chat_reads').select('user_id, last_read_at, last_notified_at').eq('venue_id', venue.id),
    db.from('venue_chat_blocks').select('blocker_user_id').eq('blocked_user_id', me.userId),
  ])
  const blockers = new Set(((blocks.data ?? []) as any[]).map(b => b.blocker_user_id))
  const pref = new Map(((prefs.data ?? []) as any[]).map(r => [r.user_id, r.notify === true]))
  const read = new Map(((reads.data ?? []) as any[]).map(r => [r.user_id, r]))
  const atMs = Date.parse(at)
  const chosen = ((proms.data ?? []) as any[]).filter(p => {
    const r = read.get(p.user_id)
    return shouldNotify({
      isAuthor: p.user_id === me.userId,
      blocked: blockers.has(p.user_id),
      notify: pref.has(p.user_id) ? pref.get(p.user_id)! : notifyByDefault(venue.id, p.preferred_venue_id, p.other_venue_ids),
      lastReadAt: r?.last_read_at ? Date.parse(r.last_read_at) : null,
      lastNotifiedAt: r?.last_notified_at ? Date.parse(r.last_notified_at) : null,
      messageAt: atMs,
    })
  })
  if (!chosen.length) return
  const { data: devices } = await db.from('promoter_push_devices').select('id, endpoint, promoter_id')
    .in('promoter_id', chosen.map(p => p.id)).eq('platform', 'ios').is('failed_at', null)
  const list = (devices ?? []) as any[]
  if (!list.length) return
  const res = await sendApns(chatAlert(venue.name, venue.slug, me.name, body), list.map(d => d.endpoint))
  const dead = list.filter(d => res.dead.includes(d.endpoint)).map(d => d.id)
  if (dead.length) await db.from('promoter_push_devices').update({ failed_at: new Date().toISOString() }).in('id', dead)
  const told = new Set(list.map(d => d.promoter_id))
  const now = new Date().toISOString()
  const rows = chosen.filter(p => told.has(p.id)).map(p => ({
    user_id: p.user_id, venue_id: venue.id,
    last_read_at: read.get(p.user_id)?.last_read_at ?? new Date(0).toISOString(),
    last_notified_at: now,
  }))
  if (rows.length) await db.from('venue_chat_reads').upsert(rows, { onConflict: 'user_id,venue_id' })
}

export type ModAction = 'remove' | 'pin' | 'unpin' | 'mute' | 'unmute'

/** The Luna team only: the caller has checked canModerate(). */
export async function moderate(db: Db, me: Me, messageId: string, action: ModAction): Promise<boolean> {
  try {
    const now = new Date().toISOString()
    if (action === 'remove') {
      const { error } = await db.from('venue_chat_messages').update({ deleted_at: now, deleted_by: me.userId, pinned_at: null }).eq('id', messageId)
      if (!error) await resolveReports(db, me, messageId)
      return !error
    }
    if (action === 'pin' || action === 'unpin') {
      const { error } = await db.from('venue_chat_messages')
        .update(action === 'pin' ? { pinned_at: now, pinned_by: me.userId } : { pinned_at: null, pinned_by: null }).eq('id', messageId)
      return !error
    }
    const { data } = await db.from('venue_chat_messages').select('author_promoter_id').eq('id', messageId).maybeSingle()
    const promoterId = (data as any)?.author_promoter_id
    if (!promoterId) return false
    const { error } = action === 'mute'
      ? await db.from('venue_chat_mutes').upsert({ promoter_id: promoterId, muted_by: me.userId }, { onConflict: 'promoter_id' })
      : await db.from('venue_chat_mutes').delete().eq('promoter_id', promoterId)
    return !error
  } catch {
    return false
  }
}

/** Marks every open report on a message as dealt with. False if that did not save. */
export async function resolveReports(db: Db, me: Me, messageId: string): Promise<boolean> {
  try {
    const { error } = await db.from('venue_chat_reports')
      .update({ resolved_at: new Date().toISOString(), resolved_by: me.userId }).eq('message_id', messageId).is('resolved_at', null)
    return !error
  } catch {
    return false
  }
}

/** Report somebody else's message. Reporting it twice keeps the first report. */
export async function reportMessage(db: Db, me: Me, messageId: string, reason: ReportReason): Promise<boolean> {
  try {
    const { data } = await db.from('venue_chat_messages').select('author_user_id').eq('id', messageId).is('deleted_at', null).maybeSingle()
    if (!data || (data as any).author_user_id === me.userId) return false
    const { error } = await db.from('venue_chat_reports')
      .upsert({ message_id: messageId, reporter_user_id: me.userId, reason }, { onConflict: 'message_id,reporter_user_id', ignoreDuplicates: true })
    return !error
  } catch {
    return false
  }
}

/** Block whoever wrote a message. The phone never learns or sends their id. */
export async function blockAuthor(db: Db, me: Me, messageId: string): Promise<boolean> {
  try {
    const { data } = await db.from('venue_chat_messages').select('author_user_id, author_name, author_kind').eq('id', messageId).maybeSingle()
    const m = data as any
    if (!m || !canBlock(me.chatter, { kind: m.author_kind, mine: m.author_user_id === me.userId })) return false
    const { error } = await db.from('venue_chat_blocks')
      .upsert({ blocker_user_id: me.userId, blocked_user_id: m.author_user_id, blocked_name: m.author_name }, { onConflict: 'blocker_user_id,blocked_user_id', ignoreDuplicates: true })
    return !error
  } catch {
    return false
  }
}

export interface Blocked { id: string; name: string }

/** Who somebody has blocked, for the list on their Chat tab. */
export async function loadBlocked(db: Db, me: Me): Promise<Blocked[]> {
  try {
    const { data } = await db.from('venue_chat_blocks').select('blocked_user_id, blocked_name').eq('blocker_user_id', me.userId).order('created_at', { ascending: false })
    return ((data ?? []) as any[]).map(b => ({ id: b.blocked_user_id, name: b.blocked_name }))
  } catch {
    return []
  }
}

export async function unblock(db: Db, me: Me, userId: string): Promise<boolean> {
  try {
    const { error } = await db.from('venue_chat_blocks').delete().eq('blocker_user_id', me.userId).eq('blocked_user_id', userId)
    return !error
  } catch {
    return false
  }
}

export interface Report { messageId: string; venue: string; name: string; body: string; at: string; reasons: ReportReason[]; count: number }

/**
 * Reported messages waiting on the Luna team, one per message. Null when they
 * could not be read, so the page says so instead of looking clear.
 */
export async function loadReports(db: Db): Promise<Report[] | null> {
  try {
    const { data, error } = await db.from('venue_chat_reports')
      .select('message_id, reason, created_at, message:venue_chat_messages!inner(author_name, body, created_at, deleted_at, venue:venues(name))')
      .is('resolved_at', null).order('created_at', { ascending: false }).limit(200)
    if (error) return null
    const out = new Map<string, Report>()
    for (const r of (data ?? []) as any[]) {
      if (r.message.deleted_at) continue
      const seen = out.get(r.message_id)
      if (seen) {
        seen.count += 1
        if (!seen.reasons.includes(r.reason)) seen.reasons.push(r.reason)
      } else {
        out.set(r.message_id, {
          messageId: r.message_id, venue: r.message.venue?.name ?? '', name: r.message.author_name,
          body: r.message.body, at: r.message.created_at, reasons: [r.reason], count: 1,
        })
      }
    }
    return [...out.values()]
  } catch {
    return null
  }
}
