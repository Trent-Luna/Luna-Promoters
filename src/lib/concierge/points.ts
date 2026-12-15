/**
 * Luna Concierge points. Pure: no Next, no Supabase, so every rule is tested.
 *
 * The rules (program.md section 3, Trent's licensing flag):
 *   * Points are a COUNT of outcomes times a flat number from the config.
 *     Never a share of dollars spent, never anything to do with liquor: no
 *     amount, price or spend field is even read here.
 *   * Only an attended or completed outcome earns. A cancelled, no-show,
 *     refused (no entry) or refunded one never does.
 *   * Idempotent: one ledger row per (promoter, source type, source id). The
 *     database enforces it too (unique constraint, append-only ledger).
 *   * Nothing is credited while the config is not live.
 */

export type SourceType = 'guest_checkin' | 'dining_booking' | 'booth_booking' | 'ticket' | 'guest_signup'

export interface PointsConfig {
  live: boolean
  pts_guest_checkin: number
  pts_dining_completed: number
  pts_booth_completed: number
  pts_ticket_paid: number
  pts_guest_signup: number
  tier_bronze: number
  tier_silver: number
  tier_gold: number
  tier_elite: number
}

/** Every value 0 and not live: Trent has not set any. */
export const ZERO_CONFIG: PointsConfig = {
  live: false,
  pts_guest_checkin: 0, pts_dining_completed: 0, pts_booth_completed: 0, pts_ticket_paid: 0, pts_guest_signup: 0,
  tier_bronze: 0, tier_silver: 0, tier_gold: 0, tier_elite: 0,
}

const NUM_KEYS = [
  'pts_guest_checkin', 'pts_dining_completed', 'pts_booth_completed', 'pts_ticket_paid', 'pts_guest_signup',
  'tier_bronze', 'tier_silver', 'tier_gold', 'tier_elite',
] as const

/** A whole number of points, 0 or more. Anything else (blank, negative, NaN, text) is 0. */
export function cleanPoints(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(Math.floor(n), 100000)
}

/** A config row from the database (or a form), with every value cleaned. Missing = the zero config. */
export function configFromRow(row: Record<string, unknown> | null | undefined): PointsConfig {
  if (!row) return { ...ZERO_CONFIG }
  const out: PointsConfig = { ...ZERO_CONFIG, live: row.live === true }
  for (const k of NUM_KEYS) out[k] = cleanPoints(row[k])
  return out
}

/** One thing that happened through a concierge's code. */
export interface Outcome {
  promoterId: string
  sourceType: SourceType
  /** The registration, booking or ticket id. With sourceType, the idempotency key. */
  sourceId: string
  /** As the source system records it, e.g. 'checked_in', 'completed', 'paid', 'cancelled'. */
  status: string
  occurredAt?: string | null
}

/**
 * The statuses that earn, per source. Everything else does not.
 * guest_checkin / guest_signup: a guest list registration the door checked in.
 *   A sign-up earns only once the guest actually came (attended), so a list
 *   full of names that never turn up is worth nothing.
 * dining_booking / booth_booking: the booking happened (completed / attended / seated).
 * ticket: a paid ticket (a comp or refunded ticket does not earn).
 */
export const CREDITED_STATUSES: Record<SourceType, readonly string[]> = {
  guest_checkin: ['checked_in'],
  guest_signup: ['checked_in'],
  dining_booking: ['completed', 'attended', 'seated'],
  booth_booking: ['completed', 'attended', 'seated'],
  ticket: ['paid'],
}

export function isCredited(o: Pick<Outcome, 'sourceType' | 'status'>): boolean {
  const ok = CREDITED_STATUSES[o.sourceType]
  return !!ok && ok.includes(String(o.status ?? '').trim().toLowerCase())
}

export function pointsFor(sourceType: SourceType, cfg: PointsConfig): number {
  switch (sourceType) {
    case 'guest_checkin': return cfg.pts_guest_checkin
    case 'dining_booking': return cfg.pts_dining_completed
    case 'booth_booking': return cfg.pts_booth_completed
    case 'ticket': return cfg.pts_ticket_paid
    case 'guest_signup': return cfg.pts_guest_signup
  }
}

export interface LedgerRow {
  promoter_id: string
  source_type: SourceType
  source_id: string
  points: number
  occurred_at: string | null
}

export function ledgerKey(r: { promoter_id: string; source_type: string; source_id: string }): string {
  return `${r.promoter_id}|${r.source_type}|${r.source_id}`
}

/**
 * The ledger rows to add for a batch of outcomes.
 *
 * `existing` is the keys already in the ledger (ledgerKey). An outcome that
 * is already there, appears twice in the batch, did not happen (cancelled,
 * no-show, refunded) or has no id is skipped. Nothing at all while the config
 * is not live. A row is still written when the configured value is 0, so the
 * dashboard can count the outcome; it simply carries 0 points.
 */
export function ledgerRowsFor(outcomes: Outcome[], cfg: PointsConfig, existing: Iterable<string> = []): LedgerRow[] {
  if (!cfg.live) return []
  const seen = new Set(existing)
  const out: LedgerRow[] = []
  for (const o of outcomes) {
    if (!o || !o.promoterId || !o.sourceId || !(o.sourceType in CREDITED_STATUSES)) continue
    if (!isCredited(o)) continue
    const row: LedgerRow = {
      promoter_id: o.promoterId,
      source_type: o.sourceType,
      source_id: String(o.sourceId),
      points: pointsFor(o.sourceType, cfg),
      occurred_at: o.occurredAt ?? null,
    }
    const key = ledgerKey(row)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(row)
  }
  return out
}

/** Every guest list registration produces a check-in outcome and a sign-up outcome. */
export function registrationOutcomes(promoterId: string, reg: { id: string; status: string; checked_in_at?: string | null }): Outcome[] {
  return [
    { promoterId, sourceType: 'guest_checkin', sourceId: reg.id, status: reg.status, occurredAt: reg.checked_in_at ?? null },
    { promoterId, sourceType: 'guest_signup', sourceId: reg.id, status: reg.status, occurredAt: reg.checked_in_at ?? null },
  ]
}

const EXTERNAL_TYPES: SourceType[] = ['dining_booking', 'booth_booking', 'ticket']

/**
 * Outcomes sent in from elsewhere (the reservations app's bookings and
 * Lunatix tickets, once they carry ?ref=<code>). Each names the concierge by
 * code; only codes in `codeToId` (approved concierges) are kept. Only the
 * fields used here are read: there is no amount, spend or item field to
 * misuse. Anything malformed is dropped.
 */
export function parseExternalOutcomes(body: unknown, codeToId: Map<string, string>): Outcome[] {
  const list = (body && typeof body === 'object' && Array.isArray((body as any).outcomes)) ? (body as any).outcomes as unknown[] : []
  const out: Outcome[] = []
  for (const x of list.slice(0, 5000)) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const sourceType = String(o.sourceType ?? '') as SourceType
    const sourceId = typeof o.sourceId === 'string' || typeof o.sourceId === 'number' ? String(o.sourceId).trim() : ''
    const promoterId = codeToId.get(String(o.code ?? '').trim())
    if (!EXTERNAL_TYPES.includes(sourceType) || !sourceId || sourceId.length > 200 || !promoterId) continue
    out.push({
      promoterId, sourceType, sourceId,
      status: String(o.status ?? ''),
      occurredAt: typeof o.occurredAt === 'string' && !Number.isNaN(Date.parse(o.occurredAt)) ? o.occurredAt : null,
    })
  }
  return out
}

// ── Balance ─────────────────────────────────────────────────────────────────

export type RedemptionStatus = 'requested' | 'approved' | 'issued' | 'rejected'

/**
 * Points a concierge can spend: everything earned, less what is already
 * asked for, approved or given. A rejected request gives its points back.
 * Never below 0 on screen.
 */
export function pointsBalance(ledger: { points: number }[], redemptions: { points_cost: number; status: string }[]): number {
  const earned = ledger.reduce((s, r) => s + (Number(r.points) || 0), 0)
  const held = redemptions
    .filter(r => r.status === 'requested' || r.status === 'approved' || r.status === 'issued')
    .reduce((s, r) => s + (Number(r.points_cost) || 0), 0)
  return Math.max(0, earned - held)
}

/** Can a reward be asked for now? A 0-point reward (costs not set) cannot. */
export function canRequest(balance: number, cost: number): boolean {
  return cost > 0 && balance >= cost
}

/** The moves an admin can make on a redemption (the database checks the same). */
export function nextStatuses(status: RedemptionStatus): RedemptionStatus[] {
  if (status === 'requested') return ['approved', 'rejected']
  if (status === 'approved') return ['issued', 'rejected']
  return []
}

// ── Tiers ───────────────────────────────────────────────────────────────────

export type ConciergeTier = 'bronze' | 'silver' | 'gold' | 'elite'
export const TIER_ORDER: ConciergeTier[] = ['bronze', 'silver', 'gold', 'elite']

export interface TierProgress {
  /** False until Trent sets thresholds: show no bar, no "N more to reach". */
  configured: boolean
  current: ConciergeTier | null
  next: ConciergeTier | null
  /** Points still needed for `next`. */
  toNext: number
  /** 0–100, how far along the whole ladder (for the bar). */
  pct: number
  /** The thresholds that are set, in order, for the markers under the bar. */
  marks: { tier: ConciergeTier; at: number }[]
}

/**
 * Where `earned` (points earned this month) sits on Bronze → Elite.
 *
 * A threshold of 0 above Bronze means "not set" and that tier is left off the
 * ladder; Bronze at 0 means everyone starts there. With nothing set above
 * Bronze the ladder is not configured: no bar, no current tier, no promise.
 * A threshold that is not higher than the one before it is ignored, so a
 * half-filled form cannot make the bar go backwards.
 */
export function tierProgress(earned: number, cfg: PointsConfig): TierProgress {
  const pts = Math.max(0, Number(earned) || 0)
  const raw: Record<ConciergeTier, number> = {
    bronze: cfg.tier_bronze, silver: cfg.tier_silver, gold: cfg.tier_gold, elite: cfg.tier_elite,
  }
  const marks: { tier: ConciergeTier; at: number }[] = [{ tier: 'bronze', at: raw.bronze }]
  for (const t of TIER_ORDER.slice(1)) {
    const at = raw[t]
    if (at > 0 && at > marks[marks.length - 1].at) marks.push({ tier: t, at })
  }
  if (marks.length < 2) {
    return { configured: false, current: null, next: null, toNext: 0, pct: 0, marks: [] }
  }
  let current: ConciergeTier | null = null
  let next: ConciergeTier | null = null
  let toNext = 0
  for (const m of marks) {
    if (pts >= m.at) current = m.tier
    else { next = m.tier; toNext = m.at - pts; break }
  }
  const top = marks[marks.length - 1].at
  const pct = Math.max(0, Math.min(100, Math.round((pts / top) * 100)))
  return { configured: true, current, next, toNext, pct, marks }
}

// ── Privacy ─────────────────────────────────────────────────────────────────

/**
 * A guest as a concierge sees them: the first name and nothing else. Guests
 * sometimes type their full name into "first name", so only the first word
 * is kept, and anything that looks like an email or a phone number is
 * dropped entirely.
 */
export function firstNameOnly(raw: string | null | undefined): string {
  const word = String(raw ?? '').trim().split(/\s+/)[0] ?? ''
  if (!word || word.includes('@') || /\d/.test(word)) return 'A guest'
  const clean = word.replace(/[^\p{L}'-]/gu, '').slice(0, 24)
  if (!clean) return 'A guest'
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase()
}
