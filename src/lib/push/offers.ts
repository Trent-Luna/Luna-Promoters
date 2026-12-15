/**
 * Offers from Luna: reading and sending. Server only.
 *
 * Every function takes the service-role client, so the caller is responsible
 * for WHO is asking: the Notifications page and its actions are an admin's
 * (src/app/admin/notifications), and a promoter only ever reaches their own
 * rows through the id their session settles (src/app/promoter/viewer.ts,
 * src/app/promoter/offers-actions.ts).
 *
 * Written so the app is unharmed when this is not set up: until migration
 * 0067 is applied every read answers "nothing", and until Apple's key is in
 * Vercel a send puts the message on the Tonight tab and notifies no phone.
 * Nothing throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { classifyNight, tierFor, tonightBrisbane, type FeedRow, type PaySettings, type TierName } from '@/lib/pay/logic'
import { feedFrom, loadFeed, loadPromoters, loadSteps } from '@/lib/pay/data'
import { apnsConfigured, sendApns } from './apns'
import {
  audienceLabel, chunk, offerReach, pickOfferPeople,
  type Audience, type OfferPerson,
} from './offers-logic'

type Db = SupabaseClient<any, any, any>

/** A day: an offer is news for longer than "Sam is in", and stale by the next night. */
const OFFER_TTL_SECONDS = 60 * 60 * 24
/** Apple is sent a couple of hundred phones at a time on one connection. */
const PHONES_AT_A_TIME = 200

/** False until migration 0067 is applied. */
export async function offersReady(db: Db): Promise<boolean> {
  try {
    const { error } = await db.from('promoter_messages').select('id').limit(1)
    return !error
  } catch {
    return false
  }
}

// ── A promoter's own switch ─────────────────────────────────────────────────

export interface OfferPref {
  /** They have been asked and answered, either way. */
  answered: boolean
  on: boolean
}

/** Null until migration 0067 is applied: there is nothing to ask about yet. */
export async function loadOfferPref(db: Db, promoterId: string): Promise<OfferPref | null> {
  try {
    const { data, error } = await db.from('promoter_offer_prefs').select('offers_on').eq('promoter_id', promoterId).maybeSingle()
    if (error) return null
    if (!data) return { answered: false, on: false }
    return { answered: true, on: (data as any).offers_on === true }
  } catch {
    return null
  }
}

export async function saveOfferPref(db: Db, promoterId: string, on: boolean): Promise<boolean> {
  try {
    const { error } = await db.from('promoter_offer_prefs')
      .upsert({ promoter_id: promoterId, offers_on: on, answered_at: new Date().toISOString() }, { onConflict: 'promoter_id' })
    return !error
  } catch {
    return false
  }
}

// ── What a promoter sees on the Tonight tab ─────────────────────────────────

export interface OfferMessage { id: string; title: string; body: string; sentAt: string }

/** Messages addressed to this promoter that are still showing, newest first. */
export async function loadOffersFor(db: Db, promoterId: string, now: Date = new Date()): Promise<OfferMessage[]> {
  try {
    const { data, error } = await db.from('promoter_message_recipients')
      .select('promoter_messages!inner(id, title, body, sent_at, show_until)')
      .eq('promoter_id', promoterId)
      .gt('promoter_messages.show_until', now.toISOString())
      .limit(20)
    if (error) return []
    return ((data ?? []) as any[])
      .map(r => (Array.isArray(r.promoter_messages) ? r.promoter_messages[0] : r.promoter_messages))
      .filter(Boolean)
      .map(m => ({ id: m.id as string, title: m.title as string, body: m.body as string, sentAt: m.sent_at as string }))
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
      .slice(0, 3)
  } catch {
    return []
  }
}

// ── The Notifications page ──────────────────────────────────────────────────

/**
 * Every approved promoter as the page needs them: their tier, the clubs they
 * have had guests at, whether they have a login, whether offers are on, and
 * how many phones they have. House links are left out: nobody is behind one.
 */
export async function loadOfferPeople(db: Db, settings: PaySettings, now: Date = new Date()): Promise<OfferPerson[]> {
  const today = tonightBrisbane(now)
  const [promoters, { steps }, logins, prefs, phones] = await Promise.all([
    loadPromoters(db, today),
    loadSteps(db),
    readAll(db, 'promoters', 'id, user_id'),
    readAll(db, 'promoter_offer_prefs', 'promoter_id, offers_on'),
    readAll(db, 'promoter_push_devices', 'promoter_id, platform, failed_at'),
  ])
  const hasLogin = new Set(logins.filter(r => r.user_id).map(r => r.id as string))
  const offersOn = new Set(prefs.filter(r => r.offers_on === true).map(r => r.promoter_id as string))
  const phoneCount = new Map<string, number>()
  for (const d of phones) {
    if (d.failed_at || d.platform !== 'ios') continue
    phoneCount.set(d.promoter_id, (phoneCount.get(d.promoter_id) ?? 0) + 1)
  }

  const approved = promoters.filter(p => p.status === 'approved' && !p.isHouse)
  const people = new Map(approved.map(p => [p.id, { mobile: p.mobile, email: p.email }]))
  let rows: FeedRow[] = []
  try { rows = await loadFeed(db, { from: feedFrom(today, settings), to: today, people }) } catch { /* everybody reads as Bronze with no clubs */ }
  const nights = new Map<string, FeedRow[]>()
  const venues = new Map<string, Set<string>>()
  for (const r of rows) {
    const k = `${r.promoterId}|${r.night}`
    const list = nights.get(k); if (list) list.push(r); else nights.set(k, [r])
    if (r.venueName) { const v = venues.get(r.promoterId); if (v) v.add(r.venueName); else venues.set(r.promoterId, new Set([r.venueName])) }
  }
  const counted = new Map<string, number>()
  for (const [k, list] of nights) {
    const id = k.split('|')[0]
    const n = classifyNight(list, settings).filter(h => h.counted).reduce((a, h) => a + h.row.people, 0)
    if (n) counted.set(id, (counted.get(id) ?? 0) + n)
  }

  return approved
    .map((p): OfferPerson => ({
      id: p.id,
      name: p.name || p.code || 'Promoter',
      code: p.code,
      tier: tierFor((counted.get(p.id) ?? 0) + (p.bonusCheckIns ?? 0), steps, p.eliteOverride) as TierName,
      staff: p.isStaff || p.category === 'staff',
      venues: [...(venues.get(p.id) ?? [])].sort(),
      login: hasLogin.has(p.id),
      offersOn: offersOn.has(p.id),
      phones: phoneCount.get(p.id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** A whole small table, a thousand rows a call. Empty when the table is not there. */
async function readAll(db: Db, table: string, cols: string): Promise<any[]> {
  const out: any[] = []
  try {
    for (let page = 0; page < 20; page++) {
      const { data, error } = await db.from(table).select(cols).range(page * 1000, page * 1000 + 999)
      if (error) return out
      out.push(...(data ?? []))
      if ((data ?? []).length < 1000) break
    }
  } catch { /* what was read so far */ }
  return out
}

export interface SentMessage {
  id: string
  title: string
  body: string
  audienceLabel: string
  sentAt: string
  showUntil: string
  promoters: number
  phonesSent: number
  phonesFailed: number
}

/** What has gone out, newest first. Tests are left out. */
export async function loadSentOffers(db: Db, limit = 30): Promise<SentMessage[]> {
  try {
    const { data, error } = await db.from('promoter_messages')
      .select('id, title, body, audience_label, sent_at, show_until, promoters, phones_sent, phones_failed')
      .eq('test', false).order('sent_at', { ascending: false }).limit(limit)
    if (error) return []
    return ((data ?? []) as any[]).map(m => ({
      id: m.id, title: m.title, body: m.body, audienceLabel: m.audience_label ?? '', sentAt: m.sent_at, showUntil: m.show_until,
      promoters: m.promoters ?? 0, phonesSent: m.phones_sent ?? 0, phonesFailed: m.phones_failed ?? 0,
    }))
  } catch {
    return []
  }
}

// ── Sending ─────────────────────────────────────────────────────────────────

export interface OfferToSend {
  /** Made by the page, so a second press of Send is the same message. */
  id: string
  title: string
  body: string
  url: string
  showUntil: string
  sentBy: string
}

export type OfferSendResult =
  | { ok: true; promoters: number; phonesSent: number; phonesFailed: number; keys: boolean }
  | { ok: false; reason: 'nobody' | 'already' | 'failed' }

/**
 * Put a message on the Tonight tab of everybody in `picked`, and notify the
 * phones of those who have Offers from Luna on. `picked` is settled by the
 * caller on the server from the audience, never taken from the page.
 */
export async function sendOffer(db: Db, m: OfferToSend, audience: Audience, picked: OfferPerson[], test = false): Promise<OfferSendResult> {
  if (picked.length === 0) return { ok: false, reason: 'nobody' }
  const reach = offerReach(picked)

  const { error } = await db.from('promoter_messages').insert({
    id: m.id, title: m.title, body: m.body, url: m.url, audience, audience_label: test ? 'Test' : audienceLabel(audience), test,
    sent_by: m.sentBy, show_until: m.showUntil, promoters: reach.promoters,
  })
  // The same id twice is a second press of Send: it has already gone.
  if (error) return { ok: false, reason: (error as any).code === '23505' ? 'already' : 'failed' }

  for (const part of chunk(picked, 500)) {
    const { error: e } = await db.from('promoter_message_recipients')
      .insert(part.map(p => ({ message_id: m.id, promoter_id: p.id, notified: p.offersOn && p.phones > 0 })))
    if (e) {
      // Nobody has been notified yet: take the message back rather than leave it half addressed.
      await db.from('promoter_messages').delete().eq('id', m.id)
      return { ok: false, reason: 'failed' }
    }
  }

  const keys = apnsConfigured()
  let phonesSent = 0
  let phonesFailed = 0
  const opted = picked.filter(p => p.offersOn).map(p => p.id)
  if (keys && opted.length > 0) {
    const devices: { id: string; endpoint: string }[] = []
    for (const ids of chunk(opted, 200)) {
      try {
        const { data } = await db.from('promoter_push_devices')
          .select('id, endpoint').in('promoter_id', ids).eq('platform', 'ios').is('failed_at', null)
        devices.push(...((data ?? []) as { id: string; endpoint: string }[]))
      } catch { /* those phones are missed this time */ }
    }
    for (const part of chunk(devices, PHONES_AT_A_TIME)) {
      let res: { sent: number; failed: number; dead: string[] }
      try {
        res = await sendApns({ title: m.title, body: m.body, url: m.url, threadId: 'offers', ttlSeconds: OFFER_TTL_SECONDS }, part.map(d => d.endpoint))
      } catch {
        // Apple could not be reached for this lot: counted, and the rest still go.
        res = { sent: 0, failed: part.length, dead: [] }
      }
      phonesSent += res.sent
      phonesFailed += res.failed
      const dead = part.filter(d => res.dead.includes(d.endpoint)).map(d => d.id)
      if (dead.length) {
        try { await db.from('promoter_push_devices').update({ failed_at: new Date().toISOString() }).in('id', dead) } catch { /* found dead again next time */ }
      }
    }
  }
  try { await db.from('promoter_messages').update({ phones_sent: phonesSent, phones_failed: phonesFailed }).eq('id', m.id) } catch { /* the counts are for the history only */ }
  return { ok: true, promoters: reach.promoters, phonesSent, phonesFailed, keys }
}

export { pickOfferPeople }
