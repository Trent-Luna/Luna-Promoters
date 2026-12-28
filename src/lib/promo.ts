/**
 * Promo kits: an event's poster, the promoter's own link and a caption,
 * ready to post (Trent, 21 Dec 2026: "share artwork and links for events for
 * promo"). Pure, so it is tested (promo.test.ts).
 *
 * The posters are the ones on each club's What's On (the Reservations feed,
 * src/lib/whats-on.ts). The caption never mentions drinks, prices or
 * specials, so it is safe to post as written under Queensland's rules; the
 * promoter can add their own words.
 */
import type { Week } from './whats-on'

/** "Summer Sessions at Eclipse, Sat 27 Dec. Get on my guest list: <link>" */
export function promoCaption(p: { title: string; club: string; when: string; link: string }): string {
  const when = p.when.trim()
  return `${p.title} at ${p.club}${when ? `, ${when}` : ''}. Get on my guest list: ${p.link}`
}

/**
 * Whether the app will fetch this image for a promoter to share: only a
 * poster that is in this week's feed right now. Nothing else, so the poster
 * route can't be used to fetch any other address.
 */
export function posterAllowed(src: string, week: Week | null): boolean {
  if (!week || !/^https:\/\//i.test(src)) return false
  return week.featured.some(f => f.image === src)
}

/** "summer-sessions-eclipse.jpg" from a title, a club and an image type. */
export function posterFileName(title: string, club: string, contentType: string): string {
  const ext = /png/i.test(contentType) ? 'png' : /webp/i.test(contentType) ? 'webp' : 'jpg'
  const base = `${title} ${club}`.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return `${base || 'poster'}.${ext}`
}

/** Largest poster the app passes on, in bytes. */
export const MAX_POSTER_BYTES = 8 * 1024 * 1024

/** An iPhone or iPad. An iPad calls itself a Mac; a real Mac has no touch screen. */
export function isIos(userAgent: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
}
