/**
 * Server-to-server client for Reservations' booth-offer API
 * (luna-bookings-app1, migration 0138 there). Server only: it reads
 * BOOTH_OFFER_API_SECRET, which must never reach the browser or a log.
 *
 * Contract (agreed 3 Dec 2026):
 *   GET  /api/booth-offers/booths?venueSlug=&date=YYYY-MM-DD
 *        → { booths: [{ id, name, area, capacityMax, listedCents, available }] }
 *   POST /api/booth-offers
 *        { venueSlug, eventDate, boothId, amountCents, payInFull?, guest: { name, email?, mobile? },
 *          guestCount?, expiresInHours?, sentBy, sourceRef?, channels? }
 *        → { offerId, url, token, expiresAt, amountCents }
 *        A re-send with the same sourceRef voids the old offer server-side.
 *   Errors: { error: string } with 4xx/5xx. 503 means the feature is off there.
 */

export const RESERVATIONS_TIMEOUT_MS = 10_000

/**
 * Promoters venues.slug → Reservations venue slug. Sonda is Fridays at
 * Eclipse and uses Eclipse's booths. Anything not here (Silk) has no booth
 * offers.
 */
export const VENUE_SLUG_MAP: Readonly<Record<string, string>> = {
  'pump-nightclub': 'pump-nc',
  'mamacita-nightclub': 'mamacita-nc',
  'eclipse': 'eclipse',
  'sonda': 'eclipse',
  'eclipse-afterdark': 'eclipse-afterdark',
  'su-casa-brisbane': 'su-casa',
}

export function reservationsSlug(promotersSlug: string | null | undefined): string | null {
  return (promotersSlug && VENUE_SLUG_MAP[promotersSlug]) || null
}

export const UNMAPPED_VENUE_MESSAGE = "Booth offers aren't available for this venue."

export interface OfferBooth {
  id: string
  name: string
  area: string | null
  capacityMax: number | null
  listedCents: number | null
  available: boolean
}

export interface MintOfferInput {
  venueSlug: string
  eventDate: string
  boothId: string
  amountCents: number
  payInFull?: boolean
  guest: { name: string; email?: string; mobile?: string }
  guestCount?: number
  expiresInHours?: number
  sentBy: string
  sourceRef?: string
  channels?: string[]
}

export interface MintedOffer {
  offerId: string
  url: string
  token: string
  expiresAt: string
  amountCents: number
}

/** Carries a message that is safe to show the manager, and the HTTP status (0 = never reached). */
export class ReservationsError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message)
    this.name = 'ReservationsError'
  }
}

function config(): { base: string; secret: string } | null {
  const base = (process.env.RESERVATIONS_BASE_URL || '').trim().replace(/\/+$/, '')
  const secret = (process.env.BOOTH_OFFER_API_SECRET || '').trim()
  if (!base || !secret) return null
  return { base, secret }
}

/** Never let the secret travel back in a message, even if Reservations echoes it. */
function scrub(msg: string, secret: string): string {
  const clean = String(msg).replace(/\s+/g, ' ').trim().slice(0, 240)
  return secret ? clean.split(secret).join('***') : clean
}

async function call<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<T> {
  const cfg = config()
  if (!cfg) throw new ReservationsError('Booth offers are not connected to Reservations on this deployment.', 0)

  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), RESERVATIONS_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${cfg.base}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${cfg.secret}`,
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
    })
  } catch (e: unknown) {
    const aborted = (e as { name?: string } | null)?.name === 'AbortError'
    throw new ReservationsError(
      aborted ? 'Reservations did not answer within 10 seconds.' : 'Could not reach Reservations.',
      0,
    )
  } finally {
    clearTimeout(timer)
  }

  let json: unknown = null
  try { json = await res.json() } catch { json = null }

  if (!res.ok) {
    if (res.status === 503) throw new ReservationsError('Booth offers are switched off in Reservations right now.', 503)
    if (res.status === 401 || res.status === 403) {
      throw new ReservationsError('Reservations refused this app (check BOOTH_OFFER_API_SECRET on both apps).', res.status)
    }
    const err = (json as { error?: unknown } | null)?.error
    const msg = typeof err === 'string' && err.trim() ? err : `Reservations returned an error (${res.status}).`
    throw new ReservationsError(scrub(msg, cfg.secret), res.status)
  }
  return json as T
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** The bookable booths for a venue and night. Shape-checked; junk rows are dropped. */
export async function listOfferBooths(venueSlug: string, date: string): Promise<OfferBooth[]> {
  const q = new URLSearchParams({ venueSlug, date })
  const data = await call<{ booths?: unknown }>(`/api/booth-offers/booths?${q}`, { method: 'GET' })
  const rows = Array.isArray(data?.booths) ? data.booths : null
  if (!rows) throw new ReservationsError('Reservations sent an unexpected booth list.', 502)
  return rows
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object' && typeof (b as any).id === 'string')
    .map((b) => ({
      id: String(b.id),
      name: typeof b.name === 'string' && b.name.trim() ? b.name : 'Booth',
      area: typeof b.area === 'string' && b.area.trim() ? b.area : null,
      capacityMax: num(b.capacityMax),
      listedCents: num(b.listedCents),
      available: b.available === true,
    }))
}

/** Mint a one-off offer. The returned url/token are for the send only: never log them or return them to the browser. */
export async function mintBoothOffer(input: MintOfferInput): Promise<MintedOffer> {
  const data = await call<Partial<MintedOffer>>('/api/booth-offers', { method: 'POST', body: input })
  if (!data || typeof data.offerId !== 'string' || typeof data.url !== 'string' || typeof data.expiresAt !== 'string') {
    throw new ReservationsError('Reservations sent an unexpected reply to the offer.', 502)
  }
  return {
    offerId: data.offerId,
    url: data.url,
    token: typeof data.token === 'string' ? data.token : '',
    expiresAt: data.expiresAt,
    amountCents: typeof data.amountCents === 'number' ? data.amountCents : input.amountCents,
  }
}

/** A booth booking made with a promoter's code, as Reservations reports it. */
export interface PromoterBooth {
  reference: string
  code: string
  venueName: string
  eventDate: string
  boothName: string | null
  guestName: string
  guestCount: number | null
  prepaidCents: number
  arrivedAt: string | null
  cancelled: boolean
}

/**
 * Booth bookings that carry one of these promoter codes, for nights from..to.
 *   GET /api/booth-offers/promoter-bookings?from=YYYY-MM-DD&to=YYYY-MM-DD[&codes=A,B]
 *        → { bookings: [{ reference, code, venueName, eventDate, boothName, guestName,
 *                         guestCount, prepaidCents, arrivedAt, cancelled }] }
 * Guest names arrive already shortened ("Jess M."). Junk rows are dropped.
 * Throws ReservationsError like the calls above; the caller shows "can't read
 * booths just now" rather than "no booths".
 */
export async function listPromoterBooths(codes: string[] | null, from: string, to: string): Promise<PromoterBooth[]> {
  // null asks for every booking that carries a promoter code (the admin's week).
  const clean = codes === null ? [''] : [...new Set(codes.map(c => c.trim().toUpperCase()).filter(c => /^[A-Z0-9_-]{2,40}$/.test(c)))]
  if (clean.length === 0) return []
  const out: PromoterBooth[] = []
  // Codes travel in the address: a hundred at a time keeps it short.
  for (let i = 0; i < clean.length; i += 100) {
    const q = new URLSearchParams({ from, to })
    if (codes !== null) q.set('codes', clean.slice(i, i + 100).join(','))
    const data = await call<{ bookings?: unknown }>(`/api/booth-offers/promoter-bookings?${q}`, { method: 'GET' })
    const rows = Array.isArray(data?.bookings) ? data.bookings : null
    if (!rows) throw new ReservationsError('Reservations sent an unexpected booth list.', 502)
    for (const b of rows as Record<string, unknown>[]) {
      if (!b || typeof b !== 'object' || typeof b.reference !== 'string' || typeof b.code !== 'string') continue
      if (typeof b.eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.eventDate)) continue
      const cents = num(b.prepaidCents)
      out.push({
        reference: b.reference,
        code: b.code.toUpperCase(),
        venueName: typeof b.venueName === 'string' ? b.venueName : '',
        eventDate: b.eventDate,
        boothName: typeof b.boothName === 'string' && b.boothName.trim() ? b.boothName : null,
        guestName: typeof b.guestName === 'string' && b.guestName.trim() ? b.guestName : 'Guest',
        guestCount: num(b.guestCount),
        prepaidCents: cents !== null && cents > 0 ? Math.round(cents) : 0,
        arrivedAt: typeof b.arrivedAt === 'string' ? b.arrivedAt : null,
        cancelled: b.cancelled === true,
      })
    }
  }
  return out
}
