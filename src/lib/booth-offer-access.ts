/**
 * Who may send a custom-price VIP booth offer (Trent, 3 Dec 2026:
 * "Only me and venue managers can send booth offers").
 *
 *   Trent            → yes, any venue. Matched by login email. The only
 *                      Promoters login that is clearly his is
 *                      trent@lunagroup.com.au (case-insensitive). Extra
 *                      owner logins can be listed in BOOTH_OFFER_OWNER_EMAILS.
 *                      Being an admin is not enough: reception@, marketing@,
 *                      the lawyer and the hotmail admin cannot send.
 *   venue_manager    → yes, for a venue they manage.
 *   other admins, reception, promoter, signed out → no.
 *
 * Enforced on the server in every booth-offer action; the hidden button on
 * the Guest lists screen is a courtesy, not the control.
 *
 * Pure (no server imports) so the tests cover every role.
 */
import type { Role } from '@/lib/auth'

export interface OfferSession {
  email: string
  roles: Role[] | string[]
  venueIds: string[]
}

/** Promoters logins that are clearly Trent's. Only this one exists today. */
export const TRENT_EMAILS = ['trent@lunagroup.com.au'] as const

/** BOOTH_OFFERS_ENABLED === '1'. Off: the button is disabled and every action refuses. */
export function boothOffersEnabled(): boolean {
  return process.env.BOOTH_OFFERS_ENABLED === '1'
}

/** BOOTH_OFFER_SMS_ENABLED === '1'. Off: the email still goes, the text is reported as not sent. */
export function boothOfferSmsEnabled(): boolean {
  return process.env.BOOTH_OFFER_SMS_ENABLED === '1'
}

function ownerExtras(): string[] {
  const raw = process.env.BOOTH_OFFER_OWNER_EMAILS
  if (!raw) return []
  return raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
}

/** Is this login Trent (or an extra owner email)? Case-insensitive. */
export function isBoothOfferOwner(email: string | null | undefined): boolean {
  const e = String(email ?? '').trim().toLowerCase()
  if (!e) return false
  return (TRENT_EMAILS as readonly string[]).includes(e) || ownerExtras().includes(e)
}

function managerMay(s: OfferSession, venueId: string | null | undefined): boolean {
  return (s.roles as string[]).includes('venue_manager') && !!venueId && s.venueIds.includes(venueId)
}

/** May this session send a booth offer for a registration at `venueId`? */
export function canSendBoothOffer(s: OfferSession | null | undefined, venueId: string | null | undefined): boolean {
  if (!s) return false
  return isBoothOfferOwner(s.email) || managerMay(s, venueId)
}

/**
 * For the page: may this session send an offer at ANY venue? A manager's
 * venue picker only lists their own venues, and the server checks the exact
 * venue on every send.
 */
export function canSendBoothOfferSomewhere(s: OfferSession | null | undefined): boolean {
  if (!s) return false
  return isBoothOfferOwner(s.email) || ((s.roles as string[]).includes('venue_manager') && s.venueIds.length > 0)
}

/** Why not, in words for the pop-up, or null when allowed. */
export function boothOfferDenial(s: OfferSession | null | undefined, venueId: string | null | undefined): string | null {
  if (canSendBoothOffer(s, venueId)) return null
  if (!s) return 'Sign in to send booth offers.'
  const roles = s.roles as string[]
  if (roles.includes('venue_manager')) return 'You can only send booth offers for venues you manage.'
  return 'Only Trent and venue managers can send booth offers.'
}
