/**
 * Promoter pay: the rules, pure.
 *
 * Trent, 13 Dec 2026: a live count of each promoter's guests checked in,
 * $1 a head (he then chose: plus night milestones, and a rate that climbs
 * with tier), 5% of prepaid booths once the booth arrives, and the promoter's
 * choice of cash or venue credit worth more.
 *
 * Nothing here reads a database or a clock. What a promoter earned is worked
 * out from the check-ins the door already records, so there is no trigger on
 * the check-in path and a wrong rule can be fixed and re-run.
 *
 * The rules:
 *  - A HEAD counts when the guest signed up with the promoter's link, was
 *    checked in by the door, signed up at least `signupGapMinutes` before the
 *    scan (so nobody signs up the queue), is not the promoter themselves, and
 *    has not already counted that night.
 *  - The RATE for a head is the promoter's tier at that moment: guests
 *    counted over the last `tierWindowDays` days, tonight's so far included.
 *    Passing a tier mid-night lifts the rate for the heads after it.
 *  - MILESTONES are bonuses for reaching a number of heads on one night.
 *  - A BOOTH pays `boothPct` of what it prepaid, once it has arrived.
 */

export type TierName = 'bronze' | 'silver' | 'gold' | 'elite'

export interface Milestone { at: number; cents: number }

export interface PaySettings {
  live: boolean
  rateCents: Record<TierName, number>
  milestones: Milestone[]
  boothPct: number
  creditBonusPct: number
  minCashCents: number
  signupGapMinutes: number
  tierWindowDays: number
  earn: { promoter: boolean; dj: boolean; staff: boolean }
  /** Credit goes to the promoter's Luna VIP app as points. */
  creditAsVipPoints: boolean
  /** Luna Points for each $1 of credit. The VIP app redeems 100 points for $1 at the till. */
  vipPointsPerDollar: number
}

export const DEFAULT_SETTINGS: PaySettings = {
  live: false,
  rateCents: { bronze: 100, silver: 150, gold: 200, elite: 200 },
  milestones: [{ at: 10, cents: 1000 }, { at: 25, cents: 3000 }, { at: 50, cents: 7500 }],
  boothPct: 5,
  creditBonusPct: 50,
  minCashCents: 2000,
  signupGapMinutes: 30,
  tierWindowDays: 30,
  earn: { promoter: true, dj: true, staff: false },
  creditAsVipPoints: true,
  vipPointsPerDollar: 100,
}

const int = (v: unknown, d: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : d
}

/** Milestones as stored (jsonb): junk dropped, sorted, one per threshold. */
export function cleanMilestones(raw: unknown): Milestone[] {
  if (!Array.isArray(raw)) return []
  const seen = new Map<number, number>()
  for (const m of raw) {
    const at = int((m as Milestone)?.at, 0)
    const cents = int((m as Milestone)?.cents, 0)
    if (at > 0 && cents > 0) seen.set(at, cents)
  }
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([at, cents]) => ({ at, cents }))
}

/** A promoter_pay_settings row (or a week's snapshot of one) as settings. Missing fields take the defaults. */
export function settingsFromRow(row: Record<string, unknown> | null | undefined): PaySettings {
  const d = DEFAULT_SETTINGS
  if (!row) return d
  const ms = cleanMilestones(row.milestones)
  return {
    live: row.live === true,
    rateCents: {
      bronze: int(row.rate_bronze_cents, d.rateCents.bronze),
      silver: int(row.rate_silver_cents, d.rateCents.silver),
      gold: int(row.rate_gold_cents, d.rateCents.gold),
      elite: int(row.rate_elite_cents, d.rateCents.elite),
    },
    milestones: row.milestones === undefined ? d.milestones : ms,
    boothPct: Number.isFinite(Number(row.booth_pct)) ? Number(row.booth_pct) : d.boothPct,
    creditBonusPct: int(row.credit_bonus_pct, d.creditBonusPct),
    minCashCents: int(row.min_cash_cents, d.minCashCents),
    signupGapMinutes: int(row.signup_gap_minutes, d.signupGapMinutes),
    tierWindowDays: int(row.tier_window_days, d.tierWindowDays),
    earn: {
      promoter: row.earn_promoters !== false,
      dj: row.earn_djs !== false,
      staff: row.earn_staff === true,
    },
    creditAsVipPoints: row.credit_as_vip_points !== false,
    vipPointsPerDollar: Math.max(1, int(row.vip_points_per_dollar, d.vipPointsPerDollar)),
  }
}

/** Settings as a promoter_pay_settings row (and as a week's snapshot). */
export function rowFromSettings(s: PaySettings): Record<string, unknown> {
  return {
    live: s.live,
    rate_bronze_cents: s.rateCents.bronze,
    rate_silver_cents: s.rateCents.silver,
    rate_gold_cents: s.rateCents.gold,
    rate_elite_cents: s.rateCents.elite,
    milestones: s.milestones,
    booth_pct: s.boothPct,
    credit_bonus_pct: s.creditBonusPct,
    min_cash_cents: s.minCashCents,
    signup_gap_minutes: s.signupGapMinutes,
    tier_window_days: s.tierWindowDays,
    earn_promoters: s.earn.promoter,
    earn_djs: s.earn.dj,
    earn_staff: s.earn.staff,
    credit_as_vip_points: s.creditAsVipPoints,
    vip_points_per_dollar: s.vipPointsPerDollar,
  }
}

// ── Dates ───────────────────────────────────────────────────────────────────

const DAY = 86_400_000
const toUtc = (d: string) => Date.parse(`${d}T00:00:00Z`)
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10)

export function addDays(d: string, n: number): string { return fromUtc(toUtc(d) + n * DAY) }

/** The Monday of the week a night falls in. */
export function weekStartOf(d: string): string {
  const dow = new Date(toUtc(d)).getUTCDay() // 0 Sun … 6 Sat
  return addDays(d, dow === 0 ? -6 : 1 - dow)
}

export function weekNights(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

/**
 * The night in progress, Brisbane (UTC+10 all year). A club night runs past
 * midnight, so until 6am it is still last night: at 1am Sunday the door is
 * scanning Saturday's list.
 */
export function tonightBrisbane(now: Date): string {
  return new Date(now.getTime() + (10 - 6) * 3_600_000).toISOString().slice(0, 10)
}

/** "Sat 12 Dec" */
export function nightLabel(d: string): string {
  const t = new Date(toUtc(d))
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getUTCDay()]
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getUTCMonth()]
  return `${dow} ${t.getUTCDate()} ${mon}`
}

/** "10:42pm", Brisbane. */
export function clockLabel(iso: string): string {
  const t = new Date(Date.parse(iso) + 10 * 3_600_000)
  const h = t.getUTCHours(); const m = t.getUTCMinutes()
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}

export function money(cents: number): string {
  const neg = cents < 0
  const v = Math.abs(Math.round(cents))
  return `${neg ? '-' : ''}$${Math.floor(v / 100).toLocaleString('en-AU')}.${String(v % 100).padStart(2, '0')}`
}

// ── Who earns ───────────────────────────────────────────────────────────────

export interface PromoterInfo {
  id: string
  name: string
  code: string
  category: string | null
  isStaff: boolean
  isHouse: boolean
  eliteOverride: boolean
  /** Bonus check-ins this month (referrals): they count toward the tier, never toward pay. */
  bonusCheckIns?: number
}

export type EarnRole = 'promoter' | 'dj' | 'staff' | 'house'

export function roleOf(p: Pick<PromoterInfo, 'category' | 'isStaff' | 'isHouse'>): EarnRole {
  if (p.isHouse) return 'house'
  if (p.isStaff || p.category === 'staff') return 'staff'
  if (p.category === 'dj') return 'dj'
  return 'promoter'
}

/** The house link never earns; the rest follow the "who earns" switches. */
export function canEarn(p: Pick<PromoterInfo, 'category' | 'isStaff' | 'isHouse'>, s: PaySettings): boolean {
  // A Luna Concierge earns points only (migration 0068), never cash or credit per head.
  if (p.category === 'concierge') return false
  const r = roleOf(p)
  return r === 'house' ? false : s.earn[r]
}

// ── Tiers ───────────────────────────────────────────────────────────────────

export interface TierDef { name: string; min_guests: number | null; max_guests: number | null; invite_only: boolean }

/** The automatic tiers, lowest first. Falls back to the thresholds the app shipped with. */
export function ladder(tiers: TierDef[] | null | undefined): { name: TierName; min: number }[] {
  const auto = (tiers ?? [])
    .filter(t => !t.invite_only && (t.name === 'bronze' || t.name === 'silver' || t.name === 'gold'))
    .map(t => ({ name: t.name as TierName, min: t.min_guests ?? 0 }))
    .sort((a, b) => a.min - b.min)
  return auto.length ? auto : [{ name: 'bronze', min: 0 }, { name: 'silver', min: 20 }, { name: 'gold', min: 50 }]
}

export function tierFor(count: number, steps: { name: TierName; min: number }[], elite: boolean): TierName {
  if (elite) return 'elite'
  let cur: TierName = steps[0]?.name ?? 'bronze'
  for (const s of steps) if (count >= s.min) cur = s.name
  return cur
}

/** What it takes to reach the next tier, or null at the top (and for Elite). */
export function nextTier(count: number, steps: { name: TierName; min: number }[], elite: boolean): { name: TierName; toGo: number; min: number } | null {
  if (elite) return null
  const n = steps.find(s => s.min > count)
  return n ? { name: n.name, toGo: n.min - count, min: n.min } : null
}

// ── Heads ───────────────────────────────────────────────────────────────────

export interface FeedRow {
  registrationId: string
  promoterId: string
  guestId: string
  guestName: string
  venueName: string
  /** The night the guest is on the list for: the event's date. */
  night: string
  registeredAt: string
  status: string
  /** The first scan that let them in; null when not in. */
  checkedInAt: string | null
  /** The guest is the promoter (same mobile or email). */
  self: boolean
  /**
   * People the door let in on this pass. 1 on an ordinary night; on a party
   * night a guest brings plus-ones on one pass and the door records how many
   * came through.
   */
  people: number
}

export type HeldReason = 'gap' | 'duplicate' | 'self'

export const HELD_WORD: Record<HeldReason, string> = {
  gap: 'signed up too close to being scanned in',
  duplicate: 'already counted that night',
  self: "the promoter's own entry",
}

export interface Head {
  row: FeedRow
  counted: boolean
  reason?: HeldReason
  /** Set on counted heads by priceNight. */
  cents?: number
  tier?: TierName
}

/** A night's checked-in rows for one promoter, in scan order, each counted or held back with the reason. */
export function classifyNight(rows: FeedRow[], settings: PaySettings): Head[] {
  const inn = rows
    .filter(r => r.status === 'checked_in' && r.checkedInAt)
    .sort((a, b) => Date.parse(a.checkedInAt!) - Date.parse(b.checkedInAt!) || a.registrationId.localeCompare(b.registrationId))
  const seen = new Set<string>()
  const gapMs = settings.signupGapMinutes * 60_000
  return inn.map((row): Head => {
    if (row.self) return { row, counted: false, reason: 'self' }
    if (seen.has(row.guestId)) return { row, counted: false, reason: 'duplicate' }
    if (Date.parse(row.checkedInAt!) - Date.parse(row.registeredAt) < gapMs) return { row, counted: false, reason: 'gap' }
    seen.add(row.guestId)
    return { row, counted: true }
  })
}

export interface NightResult {
  night: string
  /** People on the list for the night, plus-ones included. */
  onList: number
  heads: Head[]
  /** People counted. */
  inCount: number
  held: Head[]
  headsCents: number
  milestonesHit: Milestone[]
  milestonesCents: number
  next: (Milestone & { toGo: number }) | null
  totalCents: number
  /** Tier and rate for the NEXT head. */
  tier: TierName
  rateCents: number
  /** Guests counted over the tier window, tonight's included (plus bonus check-ins). */
  tierCount: number
  nextTier: { name: TierName; toGo: number; min: number; rateCents: number } | null
  /** True when every counted head tonight was paid at one rate. */
  oneRate: boolean
}

/**
 * Everything about one promoter's one night.
 * `rows` may hold more nights than this one (the tier looks back over the
 * window); only rows for this promoter should be passed.
 */
export function computeNight(
  promoter: PromoterInfo, rows: FeedRow[], night: string, settings: PaySettings, steps: { name: TierName; min: number }[],
): NightResult {
  const earns = canEarn(promoter, settings)
  const byNight = new Map<string, FeedRow[]>()
  for (const r of rows) {
    if (r.promoterId !== promoter.id) continue
    const list = byNight.get(r.night)
    if (list) list.push(r); else byNight.set(r.night, [r])
  }
  // Guests counted on the nights before this one, inside the window.
  const from = addDays(night, -(settings.tierWindowDays - 1))
  let before = promoter.bonusCheckIns ?? 0
  for (const [n, list] of byNight) {
    if (n >= from && n < night) {
      for (const h of classifyNight(list, settings)) if (h.counted) before += Math.max(1, Math.round(h.row.people || 1))
    }
  }

  const mine = byNight.get(night) ?? []
  const heads = classifyNight(mine, settings)
  let k = 0
  let headsCents = 0
  const rates = new Set<number>()
  for (const h of heads) {
    if (!h.counted) continue
    // Person by person: a pass that carries the promoter over a tier pays the
    // people after the line at the new rate.
    let cents = 0
    const people = Math.max(1, Math.round(h.row.people || 1))
    for (let i = 0; i < people; i++) {
      const tier = tierFor(before + k, steps, promoter.eliteOverride)
      const each = earns ? settings.rateCents[tier] : 0
      h.tier = tier; cents += each; rates.add(each); k++
    }
    h.cents = cents
    headsCents += cents
  }
  const hit = earns ? settings.milestones.filter(m => k >= m.at) : []
  const nextM = settings.milestones.find(m => m.at > k) ?? null
  const milestonesCents = hit.reduce((a, m) => a + m.cents, 0)
  const tierCount = before + k
  const tier = tierFor(tierCount, steps, promoter.eliteOverride)
  const nt = nextTier(tierCount, steps, promoter.eliteOverride)
  return {
    night,
    onList: mine.reduce((a, r) => a + Math.max(1, Math.round(r.people || 1)), 0),
    heads,
    inCount: k,
    held: heads.filter(h => !h.counted),
    headsCents,
    milestonesHit: hit,
    milestonesCents,
    next: earns && nextM ? { ...nextM, toGo: nextM.at - k } : null,
    totalCents: headsCents + milestonesCents,
    tier,
    rateCents: earns ? settings.rateCents[tier] : 0,
    tierCount,
    nextTier: nt ? { ...nt, rateCents: settings.rateCents[nt.name] } : null,
    oneRate: rates.size <= 1,
  }
}

// ── Booths ──────────────────────────────────────────────────────────────────

export interface BoothRow {
  reference: string
  code: string
  venueName: string
  night: string
  boothName: string | null
  guestName: string
  guestCount: number | null
  prepaidCents: number
  arrivedAt: string | null
  /** Cancelled or refunded: earns nothing. */
  dead: boolean
}

export interface BoothLine extends BoothRow { cents: number; earned: boolean }

export function boothLine(b: BoothRow, settings: PaySettings): BoothLine {
  const cents = b.dead ? 0 : Math.round((b.prepaidCents * settings.boothPct) / 100)
  return { ...b, cents, earned: !b.dead && !!b.arrivedAt && cents > 0 }
}

// ── A week ──────────────────────────────────────────────────────────────────

export interface WeekResult {
  weekStart: string
  nights: NightResult[]
  heads: number
  headsCents: number
  milestonesCents: number
  milestonesCount: number
  booths: BoothLine[]
  boothsCents: number
  boothsPendingCents: number
  totalCents: number
  held: Head[]
  /** Tier as it stands at the end of the week's last night with data. */
  tier: TierName
}

export function computeWeek(
  promoter: PromoterInfo, rows: FeedRow[], booths: BoothRow[], weekStart: string, settings: PaySettings, steps: { name: TierName; min: number }[],
): WeekResult {
  const nights = weekNights(weekStart).map(n => computeNight(promoter, rows, n, settings, steps))
  const end = addDays(weekStart, 6)
  const earns = canEarn(promoter, settings)
  const lines = booths
    .filter(b => b.code.toUpperCase() === promoter.code.toUpperCase() && b.night >= weekStart && b.night <= end)
    .map(b => boothLine(b, settings))
  const boothsCents = earns ? lines.filter(l => l.earned).reduce((a, l) => a + l.cents, 0) : 0
  const headsCents = nights.reduce((a, n) => a + n.headsCents, 0)
  const milestonesCents = nights.reduce((a, n) => a + n.milestonesCents, 0)
  return {
    weekStart,
    nights,
    heads: nights.reduce((a, n) => a + n.inCount, 0),
    headsCents,
    milestonesCents,
    milestonesCount: nights.reduce((a, n) => a + n.milestonesHit.length, 0),
    booths: lines,
    boothsCents,
    boothsPendingCents: earns ? lines.filter(l => !l.earned && !l.dead).reduce((a, l) => a + l.cents, 0) : 0,
    totalCents: headsCents + milestonesCents + boothsCents,
    held: nights.flatMap(n => n.held),
    tier: nights[nights.length - 1].tier,
  }
}

// ── Getting paid ────────────────────────────────────────────────────────────

export type PayAs = 'cash' | 'credit'

export interface Payout {
  payAs: PayAs
  /** Earned this week plus anything rolled over. */
  baseCents: number
  /** Cash to pay, or the credit's value. 0 when it rolls over. */
  payCents: number
  /** Cash under the smallest payout: carried to next week. */
  rolls: boolean
}

export function creditValue(cents: number, settings: PaySettings): number {
  return Math.round((cents * (100 + settings.creditBonusPct)) / 100)
}

export function payoutFor(totalCents: number, carriedInCents: number, payAs: PayAs, settings: PaySettings): Payout {
  const base = Math.max(0, totalCents + carriedInCents)
  if (base === 0) return { payAs, baseCents: 0, payCents: 0, rolls: false }
  if (payAs === 'credit') return { payAs, baseCents: base, payCents: creditValue(base, settings), rolls: false }
  if (base < settings.minCashCents) return { payAs, baseCents: base, payCents: 0, rolls: true }
  return { payAs, baseCents: base, payCents: base, rolls: false }
}

/** Luna Points for a credit of this value. Whole points, rounded down: never more than the credit is worth. */
export function creditPoints(creditCents: number, settings: PaySettings): number {
  return Math.max(0, Math.floor((creditCents * settings.vipPointsPerDollar) / 100))
}

/** "3,000" */
export function pointsLabel(points: number): string { return Math.round(points).toLocaleString('en-AU') }

/** The Monday a week is paid: the day after its Sunday. */
export function payDay(weekStart: string): string { return addDays(weekStart, 7) }

/** "Jess M." from a first and last name; never the full surname. */
export function shortName(first: string | null | undefined, last: string | null | undefined): string {
  const f = (first ?? '').trim()
  const l = (last ?? '').trim()
  if (!f && !l) return 'Guest'
  return l ? `${f || 'Guest'} ${l[0].toUpperCase()}.` : f
}

const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').slice(-9)

/** Same person: the same mobile (last nine digits) or the same email. */
export function samePerson(a: { mobile?: string | null; email?: string | null }, b: { mobile?: string | null; email?: string | null }): boolean {
  const ma = digits(a.mobile), mb = digits(b.mobile)
  if (ma.length === 9 && ma === mb) return true
  const ea = (a.email ?? '').trim().toLowerCase(), eb = (b.email ?? '').trim().toLowerCase()
  return !!ea && ea === eb
}
