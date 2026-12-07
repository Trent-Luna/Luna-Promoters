/**
 * Pure WhatsApp link helpers: no server imports, so the emails, the pass page
 * and the tests can all use them. src/lib/whatsapp.ts re-exports
 * isWhatsappInvite for its existing callers.
 *
 * The follow bar (Trent, 7 Dec 2026): a slim "New nights and artists first."
 * row with a green Follow on WhatsApp button, under the guest list email's
 * buttons and the pass page's Save QR / Add to calendar. Shown only when the
 * venue has a real channel link (venues.whatsapp_channel_url, migration 0044).
 */

/**
 * Only real WhatsApp links — a channel follow link or a group invite link.
 * Guards against a half-pasted URL going live, which is worse than no link at
 * all: every promoter who taps it hits a dead end and none of them tell us.
 */
export function isWhatsappInvite(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const u = new URL(url.trim())
    if (u.protocol !== 'https:') return false
    const host = u.hostname.replace(/^www\./, '')
    // Channel: whatsapp.com/channel/<id>
    if (host === 'whatsapp.com') return /^\/channel\/[^/]+/.test(u.pathname)
    // Group: chat.whatsapp.com/<id>
    if (host === 'chat.whatsapp.com') return u.pathname.length > 1
    return false
  } catch {
    return false
  }
}

/** Where the bar sits, sent as utm_source. */
export type FollowPlacement = 'guestlist_email' | 'guest_pass'

export const FOLLOW_TEXT = 'New nights and artists first.'
export const FOLLOW_BUTTON = 'Follow on WhatsApp'
export const WHATSAPP_GREEN = '#25D366'

/** The WhatsApp glyph (24x24 viewBox), drawn at 18px in WHATSAPP_GREEN. */
export const WHATSAPP_GLYPH =
  'M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 2.1.55 4.06 1.6 5.8L2 22l4.44-1.68c1.67.91 3.56 1.4 5.6 1.4 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.72 13.48c-.24.67-1.4 1.24-1.94 1.32-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.26-4.79-4.2-4.94-4.39-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.15.12.32.02.52-.1.2-.15.32-.29.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.03 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.93-1.14.2-.29.4-.24.66-.14.27.1 1.7.8 1.99.95.29.15.49.22.56.34.07.12.07.7-.17 1.37z'

/**
 * The venue's channel link tagged for this placement, or null when there is
 * no real WhatsApp link (then the bar renders nothing at all). Existing query
 * parameters are kept; URLSearchParams does the encoding once.
 */
export function followBarHref(url: string | null | undefined, placement: FollowPlacement): string | null {
  if (!isWhatsappInvite(url)) return null
  const u = new URL((url as string).trim())
  u.searchParams.set('utm_source', placement)
  u.searchParams.set('utm_medium', 'whatsapp_bar')
  return u.toString()
}
