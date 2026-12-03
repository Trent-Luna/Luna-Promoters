/**
 * Who may send a custom-price VIP booth offer (Trent, 3 Dec 2026: "only
 * managers or me").
 *
 *   admin          → yes, any venue. If BOOTH_OFFER_ADMIN_EMAILS is set
 *                    (comma-separated, any case), only the admins on it.
 *   venue_manager  → yes, for a venue they manage. The allow-list does not
 *                    apply to managers.
 *   reception, promoter, signed out → no.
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

/** BOOTH_OFFERS_ENABLED === '1'. Off: the button is disabled and every action refuses. */
export function boothOffersEnabled(): boolean {
  return process.env.BOOTH_OFFERS_ENABLED === '1'
}

/** BOOTH_OFFER_SMS_ENABLED === '1'. Off: the email still goes, the text is reported as not sent. */
export function boothOfferSmsEnabled(): boolean {
  return process.env.BOOTH_OFFER_SMS_ENABLED === '1'
}

/** The admin allow-list, lower-cased, or null when it is not set (every admin allowed). */
export function adminAllowList(): string[] | null {
  const raw = process.env.BOOTH_OFFER_ADMIN_EMAILS
  if (!raw || !raw.trim()) return null
  const list = raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return list.length ? list : null
}

function adminMay(s: OfferSession): boolean {
  if (!(s.roles as string[]).includes('admin')) return false
  const list = adminAllowList()
  return !list || list.includes(String(s.email ?? '').trim().toLowerCase())
}

function managerMay(s: OfferSession, venueId: string | null | undefined): boolean {
  return (s.roles as string[]).includes('venue_manager') && !!venueId && s.venueIds.includes(venueId)
}

/** May this session send a booth offer for a registration at `venueId`? */
export function canSendBoothOffer(s: OfferSession | null | undefined, venueId: string | null | undefined): boolean {
  if (!s) return false
  return adminMay(s) || managerMay(s, venueId)
}

/**
 * For the page: may this session send an offer at ANY venue? A manager's
 * venue picker only lists their own venues, and the server checks the exact
 * venue on every send.
 */
export function canSendBoothOfferSomewhere(s: OfferSession | null | undefined): boolean {
  if (!s) return false
  return adminMay(s) || ((s.roles as string[]).includes('venue_manager') && s.venueIds.length > 0)
}

/** Why not, in words for the pop-up, or null when allowed. */
export function boothOfferDenial(s: OfferSession | null | undefined, venueId: string | null | undefined): string | null {
  if (canSendBoothOffer(s, venueId)) return null
  if (!s) return 'Sign in to send booth offers.'
  const roles = s.roles as string[]
  if (roles.includes('admin')) return 'Booth offers are limited to named admins on this deployment.'
  if (roles.includes('venue_manager')) return 'You can only send booth offers for venues you manage.'
  return 'Only venue managers can send booth offers.'
}
