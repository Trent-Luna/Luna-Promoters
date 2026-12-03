/**
 * The custom-price VIP booth offer, server side (Trent, 3 Dec 2026).
 *
 * Called only through the three server actions in ./actions.ts
 * (listBoothOfferBooths, previewBoothOffer, sendBoothOffer). Not a
 * 'use server' file itself, so nothing here is callable from a browser
 * except through those wrappers.
 *
 * sendBoothOffer, in order:
 *   auth → switch on → input valid → registration (service client) →
 *   canSendBoothOffer for ITS venue → channel checks (email on file; text
 *   needs consent, no opt-out, the SMS switch and Twilio) → booth is listed
 *   and the price is not above its listed price → mint in Reservations →
 *   email → text → stamp the registration if anything went → audit log
 *   (never the link or the token) → revalidate.
 *
 * If minting fails nothing is sent or stamped. If one channel fails and the
 * other goes, both are reported and the row is stamped. The browser gets the
 * per-channel results, never the link.
 */
import { createServiceClient } from '@/lib/supabase/server'
import { getSession, hasRole } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import {
  boothOfferDenial, boothOfferSmsEnabled, boothOffersEnabled, canSendBoothOffer,
} from '@/lib/booth-offer-access'
import { BOOTH_OFFER_OCCASION_MESSAGE, isBoothOfferOccasion } from '@/lib/booth-offer-copy'
import {
  channelsLabel, firstName, formatDollars, parseOfferInput, smsEligibility,
  type ChannelResult, type OfferChannel,
} from '@/lib/booth-offer'
import {
  ReservationsError, UNMAPPED_VENUE_MESSAGE, listOfferBooths, mintBoothOffer, reservationsSlug, type OfferBooth,
} from '@/lib/reservations-offers'
import { boothOfferSmsText, sendBoothOfferSms, smsSegments } from '@/lib/booth-offer-sms'
import { boothOfferEmail, boothOfferEmailSummary, sendBoothOfferEmail } from '@/lib/email/guests'
import { smsConfigured, toE164 } from '@/lib/sms'

export const FEATURE_OFF_MESSAGE = "Booth offers aren't switched on yet."
/** Same length as a real link should be (56 characters), so the segment count is honest. */
const PREVIEW_URL = 'https://reservations.lunagroup.com.au/o/PREVIEW000000000'

export type Fail = { ok: false; error: string }

export interface OfferGuestContext {
  registrationId: string
  guestName: string
  first: string
  venueName: string
  night: string | null
  partySize: number | null
  hasEmail: boolean
  hasMobile: boolean
  sms: { allowed: boolean; reason: string | null }
  smsReady: { ok: boolean; reason: string | null }
  alreadySent: { at: string; amountCents: number | null } | null
}

export interface SendOfferResult {
  ok: boolean
  error?: string
  amountCents?: number
  results?: ChannelResult[]
}

// ── loading the registration ────────────────────────────────────────────────

interface LoadedReg {
  id: string
  venue_id: string
  special_occasion: string | null
  plus_ones: number | null
  marketing_consent: boolean | null
  booth_offer_sent_at: string | null
  booth_offer_amount_cents?: number | null
  guests: { first_name: string | null; last_name: string | null; email: string | null; mobile: string | null; marketing_optout?: boolean | null } | null
  venues: { name: string | null; slug: string | null } | null
  events: { event_date: string | null } | null
}

const BASE_COLS = 'id,venue_id,special_occasion,plus_ones,marketing_consent,booth_offer_sent_at,venues(name,slug),events(event_date)'

/**
 * Migration 0062 adds guests.marketing_optout and the booth_offer_* columns.
 * Deploy order is not guaranteed, so if the new columns are not there yet the
 * load falls back to the old ones and says the opt-out is unknown (which
 * blocks texts, never email).
 */
async function loadRegistration(svc: any, id: string): Promise<{ reg: LoadedReg | null; optoutKnown: boolean }> {
  const full = await svc.from('guest_registrations')
    .select(`${BASE_COLS},booth_offer_amount_cents,guests(first_name,last_name,email,mobile,marketing_optout)`)
    .eq('id', id).maybeSingle()
  if (!full.error) return { reg: full.data ?? null, optoutKnown: true }
  const old = await svc.from('guest_registrations')
    .select(`${BASE_COLS},guests(first_name,last_name,email,mobile)`)
    .eq('id', id).maybeSingle()
  return { reg: old.data ?? null, optoutKnown: false }
}

function smsReady(): { ok: boolean; reason: string | null } {
  if (!boothOfferSmsEnabled()) return { ok: false, reason: 'Text is switched off for booth offers (BOOTH_OFFER_SMS_ENABLED).' }
  if (!smsConfigured()) return { ok: false, reason: 'SMS is not configured on this deployment.' }
  return { ok: true, reason: null }
}

/**
 * The shared front half of every action: who, switch, registration, venue.
 * Throws for someone who is not a manager or admin at all (like the other
 * admin actions); returns a message for everything a manager can fix.
 */
async function authorise(registrationId: string): Promise<
  Fail | { ok: true; session: { userId: string; email: string }; reg: LoadedReg; optoutKnown: boolean; venueSlug: string; svc: any }
> {
  const s = await getSession()
  if (!hasRole(s, 'admin', 'venue_manager')) throw new Error('Not authorised')
  if (!boothOffersEnabled()) return { ok: false, error: FEATURE_OFF_MESSAGE }
  if (typeof registrationId !== 'string' || !registrationId) return { ok: false, error: 'Guest not found.' }

  const svc = createServiceClient()
  const { reg, optoutKnown } = await loadRegistration(svc, registrationId)
  if (!reg) return { ok: false, error: 'Guest not found.' }

  const denied = boothOfferDenial(s, reg.venue_id)
  if (denied || !canSendBoothOffer(s, reg.venue_id)) return { ok: false, error: denied ?? 'Not authorised.' }

  const venueSlug = reservationsSlug(reg.venues?.slug)
  if (!venueSlug) return { ok: false, error: UNMAPPED_VENUE_MESSAGE }
  if (!reg.events?.event_date) return { ok: false, error: 'This guest has no night set.' }
  if (!isBoothOfferOccasion(reg.special_occasion)) return { ok: false, error: BOOTH_OFFER_OCCASION_MESSAGE }

  return { ok: true, session: { userId: s!.userId, email: s!.email }, reg, optoutKnown, venueSlug, svc }
}

function context(reg: LoadedReg, optoutKnown: boolean): OfferGuestContext {
  const g = reg.guests
  const plus = Math.max(0, Number(reg.plus_ones) || 0)
  return {
    registrationId: reg.id,
    guestName: `${g?.first_name ?? ''} ${g?.last_name ?? ''}`.trim() || 'Guest',
    first: firstName(g?.first_name),
    venueName: reg.venues?.name ?? 'Luna Group',
    night: reg.events?.event_date ?? null,
    partySize: plus > 0 ? 1 + plus : null,
    hasEmail: !!g?.email,
    hasMobile: !!String(g?.mobile ?? '').trim(),
    sms: smsEligibility({
      mobile: g?.mobile, marketingConsent: reg.marketing_consent, marketingOptout: g?.marketing_optout, optoutKnown,
    }),
    smsReady: smsReady(),
    alreadySent: reg.booth_offer_sent_at
      ? { at: reg.booth_offer_sent_at, amountCents: reg.booth_offer_amount_cents ?? null }
      : null,
  }
}

function reservationsMessage(e: unknown): string {
  if (e instanceof ReservationsError) return e.message
  return 'Something went wrong talking to Reservations.'
}

async function bookableBooth(venueSlug: string, date: string, boothId: string, amountCents: number): Promise<Fail | { ok: true; booth: OfferBooth }> {
  let booths: OfferBooth[]
  try { booths = await listOfferBooths(venueSlug, date) } catch (e) { return { ok: false, error: reservationsMessage(e) } }
  const booth = booths.find((b) => b.id === boothId)
  if (!booth) return { ok: false, error: 'That booth is not listed for this night any more. Pick another.' }
  if (!booth.available) return { ok: false, error: `${booth.name} is already taken for this night. Pick another.` }
  if (booth.listedCents && amountCents > booth.listedCents) {
    return { ok: false, error: `The price can't be more than the listed ${formatDollars(booth.listedCents)} for ${booth.name}.` }
  }
  return { ok: true, booth }
}

// ── the three actions ───────────────────────────────────────────────────────

/** The booths for the guest's night (available ones only), and what the pop-up needs to know about the guest. */
export async function listBoothOfferBoothsFlow(registrationId: string): Promise<Fail | { ok: true; booths: OfferBooth[]; guest: OfferGuestContext }> {
  const a = await authorise(registrationId)
  if (!a.ok) return a
  try {
    const booths = await listOfferBooths(a.venueSlug, a.reg.events!.event_date!)
    return { ok: true, booths: booths.filter((b) => b.available), guest: context(a.reg, a.optoutKnown) }
  } catch (e) {
    return { ok: false, error: reservationsMessage(e) }
  }
}

/** The email subject and summary and the exact text, with a placeholder link. Mints nothing. */
export async function previewBoothOfferFlow(registrationId: string, input: unknown): Promise<Fail | {
  ok: true
  email: { subject: string; summary: string[] }
  sms: { text: string; chars: number; segments: number; encoding: string }
}> {
  const a = await authorise(registrationId)
  if (!a.ok) return a
  const p = parseOfferInput(input)
  if (!p.ok) return p
  const v = p.value
  const b = await bookableBooth(a.venueSlug, a.reg.events!.event_date!, v.boothId, v.amountCents)
  if (!b.ok) return b

  const expiresAt = new Date(Date.now() + v.expiresInHours * 3600_000).toISOString()
  const emailInput = {
    first: a.reg.guests?.first_name || 'there', venue: a.reg.venues?.name || 'Luna Group', venueSlug: a.reg.venues?.slug,
    occasion: a.reg.special_occasion, eventDate: a.reg.events!.event_date,
    offer: { amountCents: v.amountCents, url: PREVIEW_URL, expiresAt, boothName: b.booth.name, capacityMax: b.booth.capacityMax, payInFull: v.payInFull },
  }
  const text = boothOfferSmsText({
    first: a.reg.guests?.first_name, venueName: a.reg.venues?.name, venueSlug: a.reg.venues?.slug,
    eventDate: a.reg.events!.event_date!, amountCents: v.amountCents, url: PREVIEW_URL,
    occasion: a.reg.special_occasion,
  })
  return {
    ok: true,
    email: { subject: boothOfferEmail(emailInput).subject, summary: boothOfferEmailSummary(emailInput) },
    sms: { text, ...smsSegments(text) },
  }
}

export async function sendBoothOfferFlow(registrationId: string, input: unknown): Promise<SendOfferResult> {
  const a = await authorise(registrationId)
  if (!a.ok) return a
  const p = parseOfferInput(input)
  if (!p.ok) return p
  const v = p.value
  const { reg, svc, session, venueSlug } = a
  const g = reg.guests
  const eventDate = reg.events!.event_date!

  // Channel checks happen BEFORE minting, so a refusal leaves nothing behind.
  const wantsEmail = v.channels.includes('email')
  const wantsSms = v.channels.includes('sms')
  if (wantsEmail && !g?.email) return { ok: false, error: 'No email on file for this guest. Untick Email or add one first.' }
  if (wantsSms) {
    const elig = smsEligibility({ mobile: g?.mobile, marketingConsent: reg.marketing_consent, marketingOptout: g?.marketing_optout, optoutKnown: a.optoutKnown })
    if (!elig.allowed) return { ok: false, error: `Can't text this guest: ${elig.reason}` }
  }
  const ready = smsReady()
  if (wantsSms && !wantsEmail && !ready.ok) return { ok: false, error: `${ready.reason} Nothing was sent.` }

  const b = await bookableBooth(venueSlug, eventDate, v.boothId, v.amountCents)
  if (!b.ok) return b

  const mobile = toE164(g?.mobile)
  let minted
  try {
    minted = await mintBoothOffer({
      venueSlug, eventDate, boothId: v.boothId, amountCents: v.amountCents, payInFull: v.payInFull,
      guest: {
        name: `${g?.first_name ?? ''} ${g?.last_name ?? ''}`.trim() || 'Guest',
        ...(g?.email ? { email: g.email } : {}),
        ...(mobile ? { mobile } : {}),
      },
      guestCount: 1 + Math.max(0, Number(reg.plus_ones) || 0),
      expiresInHours: v.expiresInHours,
      sentBy: session.email,
      sourceRef: reg.id,
      channels: v.channels,
    })
  } catch (e) {
    return { ok: false, error: `${reservationsMessage(e)} Nothing was sent.` }
  }
  if (minted.amountCents !== v.amountCents) {
    return { ok: false, error: 'Reservations recorded a different price from the one typed. Nothing was sent; please try again.' }
  }

  const results: ChannelResult[] = []
  if (wantsEmail) {
    const sent = await sendBoothOfferEmail({
      to: g!.email!, first: g?.first_name || 'there', venue: reg.venues?.name || 'Luna Group', venueSlug: reg.venues?.slug,
      occasion: reg.special_occasion, eventDate,
      offer: { amountCents: v.amountCents, url: minted.url, expiresAt: minted.expiresAt, boothName: b.booth.name, capacityMax: b.booth.capacityMax, payInFull: v.payInFull },
    }).catch(() => ({ ok: false as const, reason: 'send_failed' }))
    results.push(sent.ok
      ? { channel: 'email', sent: true, message: `Email sent to ${g!.email}.` }
      : { channel: 'email', sent: false, message: sent.reason === 'email_not_configured' ? 'Email not sent: email is not configured on this deployment.' : 'Email not sent: the email provider refused it.' })
  }
  if (wantsSms) {
    if (!ready.ok) {
      results.push({ channel: 'sms', sent: false, message: 'Text not sent: SMS not configured.' })
    } else {
      const outcome = await sendBoothOfferSms(g?.mobile, {
        first: g?.first_name, venueName: reg.venues?.name, venueSlug: reg.venues?.slug, eventDate, amountCents: v.amountCents, url: minted.url, occasion: reg.special_occasion,
      }).catch(() => 'failed' as const)
      results.push(outcome === 'sent'
        ? { channel: 'sms', sent: true, message: 'Text sent.' }
        : { channel: 'sms', sent: false, message: outcome === 'skipped' ? 'Text not sent: SMS not configured.' : 'Text not sent: Twilio refused it.' })
    }
  }

  const went: OfferChannel[] = results.filter((r) => r.sent).map((r) => r.channel)
  const safeNotes = JSON.stringify({ amountCents: v.amountCents, boothId: v.boothId, channels: went, offerId: minted.offerId })

  if (went.length > 0) {
    const now = new Date().toISOString()
    const stamped = await svc.from('guest_registrations').update({
      booth_offer_sent_at: now,
      booth_offer_id: minted.offerId,
      booth_offer_amount_cents: v.amountCents,
      booth_offer_booth_id: v.boothId,
      booth_offer_channels: went,
      booth_offer_expires_at: minted.expiresAt,
      booth_offer_sent_by: session.email,
    }).eq('id', reg.id)
    // Migration 0062 not applied yet: keep the one column that has always been there.
    if (stamped?.error) await svc.from('guest_registrations').update({ booth_offer_sent_at: now }).eq('id', reg.id)
    await svc.rpc('log_action', { p_action: 'booth_offer_sent', p_user: session.userId, p_venue: reg.venue_id, p_notes: safeNotes })
  } else {
    // Minted but undelivered: Reservations holds an offer nobody received. Recorded so it can be found.
    await svc.rpc('log_action', { p_action: 'booth_offer_undelivered', p_user: session.userId, p_venue: reg.venue_id, p_notes: safeNotes })
  }
  revalidatePath('/admin/guestlists')

  return went.length > 0
    ? { ok: true, amountCents: v.amountCents, results }
    : { ok: false, error: `Nothing reached the guest by ${channelsLabel(v.channels)}.`, results }
}

