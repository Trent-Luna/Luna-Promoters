/**
 * Promoter pay: reading what the rules in logic.ts need. Server only.
 *
 * Every function here takes the service-role client, because a promoter's
 * check-in times live in check_ins, which only admins and venue managers may
 * read under RLS. That makes the caller responsible for WHO is asking: each
 * page and route resolves the viewer first (src/app/promoter/viewer.ts: the
 * signed-in promoter, or an admin looking at one promoter) and passes that
 * promoter's id. Nothing here is reachable with an id the viewer may not see.
 *
 * Until migration 0063 is applied the pay tables do not exist: loadSettings
 * answers "not ready" and the rest of the app carries on as before.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkInRows } from '@/lib/check-ins'
import { listPromoterBooths } from '@/lib/reservations-offers'
import type { PayDetailsRow } from './bank'
import {
  DEFAULT_SETTINGS, addDays, ladder, rowFromSettings, samePerson, settingsFromRow, shortName, weekStartOf,
  type BoothRow, type FeedRow, type PayAs, type PaySettings, type PromoterInfo, type TierDef, type TierName,
} from './logic'

type Db = SupabaseClient<any, any, any>

export interface PromoterRow extends PromoterInfo {
  email: string | null
  mobile: string | null
  status: string
}

const PROMOTER_COLS = 'id, full_name, promoter_code, category, is_staff, is_house, elite_override, email, mobile, status'

function toPromoter(r: any): PromoterRow {
  return {
    id: r.id,
    name: r.full_name ?? '',
    code: r.promoter_code ?? '',
    category: r.category ?? null,
    isStaff: r.is_staff === true,
    isHouse: r.is_house === true,
    eliteOverride: r.elite_override === true,
    email: r.email ?? null,
    mobile: r.mobile ?? null,
    status: r.status ?? '',
    bonusCheckIns: 0,
  }
}

// ── Settings ────────────────────────────────────────────────────────────────

export interface PayState {
  settings: PaySettings
  /** False until migration 0063 is applied: the pay tables are not there. */
  ready: boolean
}

export async function loadSettings(db: Db): Promise<PayState> {
  try {
    const { data, error } = await db.from('promoter_pay_settings').select('*').eq('id', 1).maybeSingle()
    if (error || !data) return { settings: DEFAULT_SETTINGS, ready: false }
    return { settings: settingsFromRow(data), ready: true }
  } catch {
    return { settings: DEFAULT_SETTINGS, ready: false }
  }
}

/**
 * The rates a week is paid on. The first look at the running week while pay
 * is live freezes that week's rates, so a change made on a Wednesday starts
 * the following Monday and never reprices heads already through the door.
 */
export async function weekSettings(db: Db, weekStart: string, current: PaySettings, today: string): Promise<PaySettings> {
  try {
    const { data } = await db.from('promoter_pay_weeks').select('rates').eq('week_start', weekStart).maybeSingle()
    if (data?.rates) return { ...settingsFromRow(data.rates as Record<string, unknown>), live: current.live }
    if (current.live && weekStart === weekStartOf(today)) {
      await db.from('promoter_pay_weeks')
        .upsert({ week_start: weekStart, rates: rowFromSettings(current) }, { onConflict: 'week_start', ignoreDuplicates: true })
    }
  } catch { /* the week is priced on today's rates */ }
  return current
}

export interface PayWeekRow { week_start: string; status: string; rates: Record<string, unknown> | null }

/**
 * Every pay week on record. Throws when it can't be read: an empty answer
 * would hide weeks people are owed for.
 */
export async function loadPayWeeks(db: Db): Promise<PayWeekRow[]> {
  const { data, error } = await db.from('promoter_pay_weeks').select('week_start, status, rates').order('week_start')
  if (error) throw new Error(error.message)
  return (data ?? []) as PayWeekRow[]
}

export async function loadSteps(db: Db): Promise<{ steps: { name: TierName; min: number }[]; tiers: (TierDef & { perks: string | null })[] }> {
  const { data } = await db.from('tiers').select('name, min_guests, max_guests, invite_only, perks').order('sort_order')
  const tiers = (data ?? []) as (TierDef & { perks: string | null })[]
  return { steps: ladder(tiers), tiers }
}

// ── Promoters ───────────────────────────────────────────────────────────────

/** Bonus check-ins (referrals) for the month a night falls in, by promoter. */
async function bonusFor(db: Db, night: string, promoterId?: string): Promise<Map<string, number>> {
  const month = `${night.slice(0, 7)}-01`
  let q = db.from('promoter_performance').select('promoter_id, bonus_checked_in').eq('period_month', month).gt('bonus_checked_in', 0)
  if (promoterId) q = q.eq('promoter_id', promoterId)
  const { data } = await q
  return new Map((data ?? []).map((r: any) => [r.promoter_id as string, Number(r.bonus_checked_in) || 0]))
}

export async function loadPromoter(db: Db, id: string, night: string): Promise<PromoterRow | null> {
  const { data } = await db.from('promoters').select(PROMOTER_COLS).eq('id', id).maybeSingle()
  if (!data) return null
  const p = toPromoter(data)
  p.bonusCheckIns = (await bonusFor(db, night, id)).get(id) ?? 0
  return p
}

/** One promoter's bonus check-ins by month ("2026-12"), for weeks in different months. */
export async function loadBonusByMonth(db: Db, promoterId: string, from: string): Promise<Map<string, number>> {
  const { data } = await db.from('promoter_performance').select('period_month, bonus_checked_in')
    .eq('promoter_id', promoterId).gte('period_month', `${from.slice(0, 7)}-01`)
  return new Map((data ?? []).map((r: any) => [String(r.period_month).slice(0, 7), Number(r.bonus_checked_in) || 0]))
}

/** Every promoter but the house links, for the admin's week. */
export async function loadPromoters(db: Db, night: string): Promise<PromoterRow[]> {
  const out: PromoterRow[] = []
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db.from('promoters').select(PROMOTER_COLS)
      .eq('is_house', false).order('id').range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []).map(toPromoter))
    if ((data ?? []).length < 1000) break
  }
  const bonus = await bonusFor(db, night)
  for (const p of out) p.bonusCheckIns = bonus.get(p.id) ?? 0
  return out
}

// ── The feed: who is on the list and who is in ──────────────────────────────

const FEED_COLS =
  'id, promoter_id, guest_id, status, created_at, plus_ones, guests(first_name,last_name,mobile,email), venues(name), ' +
  'events!inner(event_date, party), check_ins(checked_in_at,no_entry,admitted)'

/**
 * Registrations for nights from..to, with the scan that let each guest in.
 * `people` maps a promoter id to their own mobile and email, to spot a
 * promoter on their own list.
 */
export async function loadFeed(
  db: Db, o: { from: string; to: string; promoterId?: string; people: Map<string, { mobile: string | null; email: string | null }> },
): Promise<FeedRow[]> {
  const out: FeedRow[] = []
  // PostgREST hands back at most 1,000 rows a call.
  for (let page = 0; page < 60; page++) {
    let q = db.from('guest_registrations')
      .select(o.promoterId ? FEED_COLS : `${FEED_COLS}, promoters!inner(is_house)`)
      .gte('events.event_date', o.from).lte('events.event_date', o.to)
    q = o.promoterId ? q.eq('promoter_id', o.promoterId) : q.eq('promoters.is_house', false)
    const { data, error } = await q.order('id').range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as any[]) {
      // One object per registration from the database, never a list: see check-ins.ts.
      const scans = checkInRows(r.check_ins).filter(c => !c.no_entry && c.checked_in_at)
        .sort((a, b) => Date.parse(a.checked_in_at) - Date.parse(b.checked_in_at))
      const scan = scans[0] ?? null
      const g = r.guests ?? {}
      const me = o.people.get(r.promoter_id)
      // Plus-ones ride on one pass on party nights only (migration 0052).
      const party = r.events?.party ? 1 + Math.max(0, Number(r.plus_ones) || 0) : 1
      const admitted = scan && Number.isFinite(Number(scan.admitted)) && scan.admitted !== null ? Number(scan.admitted) : party
      out.push({
        registrationId: r.id,
        promoterId: r.promoter_id,
        guestId: r.guest_id,
        guestName: shortName(g.first_name, g.last_name),
        venueName: r.venues?.name ?? '',
        night: r.events?.event_date,
        registeredAt: r.created_at,
        status: r.status,
        checkedInAt: scan?.checked_in_at ?? null,
        self: !!me && samePerson(me, { mobile: g.mobile, email: g.email }),
        people: Math.max(1, Math.min(party, admitted)),
      })
    }
    if ((data ?? []).length < 1000) break
  }
  return out
}

/** The window a night's tier looks back over, as loadFeed dates. */
export function feedFrom(firstNight: string, settings: PaySettings): string {
  return addDays(firstNight, -(settings.tierWindowDays - 1))
}

// ── Booths ──────────────────────────────────────────────────────────────────

export interface BoothsRead {
  /** False when Reservations couldn't be read: say so, never "no booths". */
  available: boolean
  rows: BoothRow[]
}

export async function loadBooths(codes: string[] | null, from: string, to: string): Promise<BoothsRead> {
  try {
    const rows = await listPromoterBooths(codes, from, to)
    return {
      available: true,
      rows: rows.map(b => ({
        reference: b.reference, code: b.code, venueName: b.venueName, night: b.eventDate, boothName: b.boothName,
        guestName: b.guestName, guestCount: b.guestCount, prepaidCents: b.prepaidCents, arrivedAt: b.arrivedAt, dead: b.cancelled,
      })),
    }
  } catch {
    return { available: false, rows: [] }
  }
}

/** Most nights Reservations answers for in one call. */
const BOOTH_NIGHTS = 190

/** loadBooths over any stretch. One part missing makes the whole answer "not available". */
export async function loadBoothsLong(codes: string[], from: string, to: string): Promise<BoothsRead> {
  const parts: Promise<BoothsRead>[] = []
  for (let a = from; a <= to; a = addDays(a, BOOTH_NIGHTS)) {
    const end = addDays(a, BOOTH_NIGHTS - 1)
    parts.push(loadBooths(codes, a, end < to ? end : to))
  }
  const read = await Promise.all(parts)
  return { available: read.every(r => r.available), rows: read.flatMap(r => r.rows) }
}

// ── Choices and payouts ─────────────────────────────────────────────────────

/**
 * Cash or credit for a week, by promoter. A promoter who hasn't chosen for
 * this week keeps what they chose last; one who has never chosen is cash.
 */
export async function loadChoices(db: Db, weekStart: string, promoterId?: string): Promise<Map<string, PayAs>> {
  const out = new Map<string, PayAs>()
  try {
    let q = db.from('promoter_pay_choices').select('promoter_id, pay_as, week_start').lte('week_start', weekStart)
    if (promoterId) q = q.eq('promoter_id', promoterId)
    const { data } = await q.order('week_start', { ascending: false }).limit(promoterId ? 1 : 5000)
    for (const r of (data ?? []) as any[]) if (!out.has(r.promoter_id)) out.set(r.promoter_id, r.pay_as as PayAs)
  } catch { /* cash */ }
  return out
}

/** Every choice one promoter has made, for weeks still open. */
export async function loadChoiceHistory(db: Db, promoterId: string): Promise<{ week_start: string; pay_as: PayAs }[]> {
  try {
    const { data } = await db.from('promoter_pay_choices').select('week_start, pay_as').eq('promoter_id', promoterId)
    return (data ?? []) as { week_start: string; pay_as: PayAs }[]
  } catch {
    return []
  }
}

export interface PayoutRow {
  id: string
  promoter_id: string
  week_start: string
  heads: number
  heads_cents: number
  milestones_cents: number
  booths_cents: number
  total_cents: number
  carried_in_cents: number
  pay_as: PayAs
  pay_cents: number
  status: 'approved' | 'rolled' | 'carried' | 'paid'
  vip_points: number | null
  vip_status: 'sent' | 'no_member' | 'not_verified' | 'failed' | null
  vip_ref: string | null
  vip_sent_at: string | null
  approved_at: string
  paid_at: string | null
}

export async function loadPayouts(db: Db, o: { weekStart?: string; promoterId?: string; limit?: number }): Promise<PayoutRow[]> {
  try {
    let q = db.from('promoter_payouts').select('*').order('week_start', { ascending: false })
    if (o.weekStart) q = q.eq('week_start', o.weekStart)
    if (o.promoterId) q = q.eq('promoter_id', o.promoterId)
    const { data } = await q.limit(o.limit ?? 2000)
    return (data ?? []) as PayoutRow[]
  } catch {
    return []
  }
}

/** Cash from earlier weeks that was under the smallest payout and is still waiting, by promoter. */
export async function loadCarried(db: Db, beforeWeek: string, promoterId?: string): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  try {
    let q = db.from('promoter_payouts').select('promoter_id, total_cents, carried_in_cents').eq('status', 'rolled').lt('week_start', beforeWeek)
    if (promoterId) q = q.eq('promoter_id', promoterId)
    const { data } = await q
    // A rolled week already holds what it carried in, so only the newest one
    // per promoter is live; older ones are marked 'carried' when it is made.
    for (const r of (data ?? []) as any[]) out.set(r.promoter_id, (out.get(r.promoter_id) ?? 0) + r.total_cents + r.carried_in_cents)
  } catch { /* nothing carried */ }
  return out
}

// ── Bank details and ABN ────────────────────────────────────────────────────

/**
 * Promoters' pay details, by promoter. `ready` is false until migration 0064
 * is applied. Rows hold the sealed bank text: only src/lib/pay/bank.ts and the
 * admin's bank run open it.
 */
export async function loadPayDetails(db: Db, promoterId?: string): Promise<{ ready: boolean; rows: Map<string, PayDetailsRow> }> {
  try {
    let q = db.from('promoter_pay_details').select('promoter_id, account_name, bank_sealed, account_tail, abn, abn_status, updated_at')
    if (promoterId) q = q.eq('promoter_id', promoterId)
    const { data, error } = await q.limit(5000)
    if (error) return { ready: false, rows: new Map() }
    return { ready: true, rows: new Map(((data ?? []) as PayDetailsRow[]).map(r => [r.promoter_id, r])) }
  } catch {
    return { ready: false, rows: new Map() }
  }
}
