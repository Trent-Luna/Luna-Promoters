/**
 * Luna Concierge: reading what the screens need. Server only.
 *
 * Every function takes the service-role client, so the CALLER decides who is
 * asking: the dashboard passes the signed-in promoter's own id (resolved by
 * src/app/promoter/viewer.ts), the guest page passes only a public code, and
 * the admin page checks the admin role first. Nothing here returns a guest's
 * surname, phone, email or date of birth: guests come back as a first name.
 *
 * Until migration 0068 is applied the tables are not there; every read here
 * treats an error as "nothing" so a screen shows zeros rather than breaking.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  configFromRow, firstNameOnly, pointsBalance, ZERO_CONFIG, type PointsConfig,
} from './points'
import { brisbaneToday } from './signup'

type Db = SupabaseClient<any, any, any>

export interface ConciergePublic {
  promoterId: string
  code: string
  firstName: string
  propertyName: string
}

/** An approved concierge by their code, for the guest page. Null = 404. */
export async function loadConciergeByCode(db: Db, code: string): Promise<ConciergePublic | null> {
  const { data, error } = await db.from('promoters')
    .select('id, full_name, promoter_code, status, category, concierge_profiles(property_name)')
    .eq('promoter_code', code).eq('status', 'approved').eq('category', 'concierge')
    .maybeSingle()
  if (error || !data) return null
  const prof = Array.isArray((data as any).concierge_profiles) ? (data as any).concierge_profiles[0] : (data as any).concierge_profiles
  if (!prof?.property_name) return null
  return {
    promoterId: data.id as string,
    code: data.promoter_code as string,
    firstName: firstNameOnly(data.full_name as string),
    propertyName: String(prof.property_name),
  }
}

/** Is this promoter a concierge? (Only asked while the flag is on.) */
export async function isConcierge(db: Db, promoterId: string): Promise<boolean> {
  const { data } = await db.from('promoters').select('category').eq('id', promoterId).maybeSingle()
  return data?.category === 'concierge'
}

export interface RewardItem { id: string; title: string; description: string | null; points_cost: number }
export interface ActivityItem { name: string; what: string; when: string }

export interface DashboardData {
  firstName: string
  code: string
  propertyName: string
  positionTitle: string
  month: { checkedIn: number; dining: number; booths: number; earnedThisMonth: number }
  balance: number
  config: PointsConfig
  rewards: RewardItem[]
  activity: ActivityItem[]
  /** Reward requests still with Luna, so the concierge knows one is on its way. */
  open: { title: string; status: string }[]
}

/** The first of this month and of next, in Brisbane, as YYYY-MM-DD. */
export function monthBounds(today: string = brisbaneToday()): { start: string; next: string } {
  const [y, m] = today.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  return { start: `${today.slice(0, 7)}-01`, next }
}

const WHEN = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Brisbane', weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
})

/** "Sat, 9:40pm" in Brisbane. */
export function activityWhen(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = WHEN.formatToParts(d)
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return `${get('weekday')}, ${get('hour')}:${get('minute')}${get('dayPeriod').toLowerCase().replace(/\./g, '')}`
}

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null)
}

export async function loadPointsConfig(db: Db): Promise<PointsConfig> {
  const { data, error } = await db.from('concierge_points_config').select('*').eq('id', 1).maybeSingle()
  return error || !data ? { ...ZERO_CONFIG } : configFromRow(data)
}

// ── Admin ───────────────────────────────────────────────────────────────────

export interface AdminApplication {
  id: string; full_name: string; email: string; mobile: string; status: string; created_at: string
  promoter_code: string | null
  property_name: string; property_type: string; position_title: string; suburb: string | null; employer_ok: boolean
}
export interface AdminRedemption {
  id: string; concierge: string; property: string; reward: string; points_cost: number
  status: 'requested' | 'approved' | 'issued' | 'rejected'; reference: string | null; requested_at: string
}
export interface AdminReward { id: string; title: string; description: string | null; points_cost: number; active: boolean }
export interface AdminData {
  /** False until migration 0068 is applied. */
  ready: boolean
  applications: AdminApplication[]
  redemptions: AdminRedemption[]
  config: PointsConfig
  catalogue: AdminReward[]
}

/**
 * Admin > Concierge. Called with the ADMIN'S OWN client (row level security
 * applies) after the page has checked the admin role.
 */
export async function loadAdmin(db: Db): Promise<AdminData> {
  const [people, reds, cat, config] = await Promise.all([
    db.from('promoters')
      .select('id, full_name, email, mobile, status, created_at, promoter_code, concierge_profiles(property_name, property_type, position_title, suburb, employer_ok)')
      .eq('category', 'concierge').order('created_at', { ascending: false }).limit(500),
    db.from('reward_redemptions')
      .select('id, points_cost, status, reference, requested_at, promoters(full_name, concierge_profiles(property_name)), reward_catalogue(title)')
      .order('requested_at', { ascending: false }).limit(200),
    db.from('reward_catalogue').select('id, title, description, points_cost, active')
      .order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
    db.from('concierge_points_config').select('*').eq('id', 1).maybeSingle(),
  ])
  const ready = !cat.error && !config.error && !!config.data
  const applications: AdminApplication[] = ((people.error ? [] : people.data) ?? []).map((p: any) => {
    const prof = one(p.concierge_profiles) as any
    return {
      id: p.id, full_name: p.full_name, email: p.email, mobile: p.mobile, status: p.status, created_at: p.created_at,
      promoter_code: p.promoter_code ?? null,
      property_name: prof?.property_name ?? '', property_type: prof?.property_type ?? '',
      position_title: prof?.position_title ?? '', suburb: prof?.suburb ?? null, employer_ok: prof?.employer_ok === true,
    }
  })
  const redemptions: AdminRedemption[] = ((reds.error ? [] : reds.data) ?? []).map((r: any) => {
    const p = one(r.promoters) as any
    return {
      id: r.id, concierge: p?.full_name ?? '', property: one(p?.concierge_profiles as any)?.property_name ?? '',
      reward: one(r.reward_catalogue as any)?.title ?? '', points_cost: r.points_cost, status: r.status,
      reference: r.reference ?? null, requested_at: r.requested_at,
    }
  })
  return {
    ready,
    applications,
    redemptions,
    config: config.error || !config.data ? { ...ZERO_CONFIG } : configFromRow(config.data),
    catalogue: ((cat.error ? [] : cat.data) ?? []) as AdminReward[],
  }
}

/** Everything on a concierge's dashboard, for their own promoter id. */
export async function loadDashboard(db: Db, promoterId: string): Promise<DashboardData | null> {
  const { data: p } = await db.from('promoters')
    .select('id, full_name, promoter_code, category, concierge_profiles(property_name, position_title)')
    .eq('id', promoterId).maybeSingle()
  if (!p || p.category !== 'concierge') return null
  const prof = one((p as any).concierge_profiles) as { property_name?: string; position_title?: string } | null
  const { start, next } = monthBounds()
  const monthStartTs = `${start}T00:00:00+10:00`

  const [checked, ledger, redemptions, catalogue, recent, config] = await Promise.all([
    db.from('guest_registrations').select('id, events!inner(event_date)', { count: 'exact', head: true })
      .eq('promoter_id', promoterId).eq('status', 'checked_in')
      .gte('events.event_date', start).lt('events.event_date', next),
    db.from('concierge_points_ledger').select('points, source_type, created_at').eq('promoter_id', promoterId),
    db.from('reward_redemptions').select('points_cost, status, reward_catalogue(title)').eq('promoter_id', promoterId),
    db.from('reward_catalogue').select('id, title, description, points_cost').eq('active', true)
      .order('sort_order', { ascending: true }).order('points_cost', { ascending: true }),
    db.from('guest_registrations')
      .select('status, created_at, guests(first_name), venues(name), check_ins(checked_in_at)')
      .eq('promoter_id', promoterId).in('status', ['registered', 'checked_in'])
      .order('created_at', { ascending: false }).limit(6),
    loadPointsConfig(db),
  ])

  const ledgerRows = (ledger.error ? [] : ledger.data ?? []) as { points: number; source_type: string; created_at: string }[]
  const monthStartMs = Date.parse(monthStartTs)
  const thisMonth = ledgerRows.filter(r => Date.parse(r.created_at) >= monthStartMs)
  const redRows = (redemptions.error ? [] : redemptions.data ?? []) as any[]

  const activity: ActivityItem[] = ((recent.error ? [] : recent.data) ?? []).map((r: any) => {
    const venue = one(r.venues)?.name ?? 'Luna'
    const checkedAt = one(r.check_ins)?.checked_in_at ?? null
    const name = firstNameOnly(one(r.guests)?.first_name)
    return r.status === 'checked_in'
      ? { name, what: `checked in at ${venue}`, when: activityWhen(checkedAt ?? r.created_at) }
      : { name, what: `joined the guest list for ${venue}`, when: activityWhen(r.created_at) }
  })

  return {
    firstName: firstNameOnly(p.full_name as string),
    code: (p.promoter_code as string) ?? '',
    propertyName: prof?.property_name ?? '',
    positionTitle: prof?.position_title ?? '',
    month: {
      checkedIn: checked.error ? 0 : checked.count ?? 0,
      dining: thisMonth.filter(r => r.source_type === 'dining_booking').length,
      booths: thisMonth.filter(r => r.source_type === 'booth_booking').length,
      earnedThisMonth: thisMonth.reduce((s, r) => s + (Number(r.points) || 0), 0),
    },
    balance: pointsBalance(ledgerRows, redRows),
    config,
    rewards: ((catalogue.error ? [] : catalogue.data) ?? []) as RewardItem[],
    activity,
    open: redRows.filter(r => r.status === 'requested' || r.status === 'approved')
      .map(r => ({ title: one(r.reward_catalogue)?.title ?? 'Reward', status: r.status })),
  }
}
