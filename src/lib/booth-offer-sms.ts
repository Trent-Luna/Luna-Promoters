/**
 * The booth-offer text (Trent, 3 Dec 2026). Marketing, so it carries the
 * sender name and an opt-out, and only goes to a guest who agreed to
 * marketing and has not opted out (smsEligibility in booth-offer.ts).
 *
 *   Luna Group: Mia, your VIP booth at Eclipse on Sat 12 Dec is $200. Book here: <url> Reply STOP to opt out.
 *
 * Plain GSM-7 (no emoji, no curly quotes) so it costs one segment where the
 * link allows. No alcohol, free or discount wording.
 *
 * "Reply STOP" only works from a number or a Twilio Messaging Service. From an
 * alphanumeric sender ID the guest cannot reply (docs/booth-offers.md).
 */
import { shortNight } from '@/lib/party'
import { sendSms, type SmsOutcome } from '@/lib/sms'
import { themeFor } from '@/lib/venue-theme'
import { firstName, formatDollars } from '@/lib/booth-offer'

export interface BoothOfferSmsInput {
  first: string | null | undefined
  venueName: string | null | undefined
  venueSlug: string | null | undefined
  eventDate: string
  amountCents: number
  url: string
}

// GSM 03.38 basic set, and the extension table (each costs two characters).
const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
const GSM_EXT = '^{}\\[~]|€'

/** Straight quotes and plain letters, and nothing outside GSM-7, so a name never forces UCS-2. */
export function gsmSafe(s: string): string {
  return String(s ?? '')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, '-')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .split('').filter((c) => GSM_BASIC.includes(c) || GSM_EXT.includes(c)).join('')
}

/** "Pump", "After Dark", or the venue's name when it has no theme. */
export function venueShort(name: string | null | undefined, slug: string | null | undefined): string {
  return themeFor(slug)?.short ?? (gsmSafe(String(name ?? '')).trim() || 'Luna Group')
}

export function boothOfferSmsText(i: BoothOfferSmsInput): string {
  const first = gsmSafe(firstName(i.first)).trim() || 'there'
  const venue = gsmSafe(venueShort(i.venueName, i.venueSlug))
  return `Luna Group: ${first}, your VIP booth at ${venue} on ${shortNight(i.eventDate)} is ${formatDollars(i.amountCents)}. Book here: ${i.url} Reply STOP to opt out.`
}

/** Characters and segments as Twilio bills them. */
export function smsSegments(text: string): { chars: number; segments: number; encoding: 'GSM-7' | 'UCS-2' } {
  const chars = [...text]
  const gsm = chars.every((c) => GSM_BASIC.includes(c) || GSM_EXT.includes(c))
  if (gsm) {
    const units = chars.reduce((n, c) => n + (GSM_EXT.includes(c) ? 2 : 1), 0)
    return { chars: units, segments: units <= 160 ? 1 : Math.ceil(units / 153), encoding: 'GSM-7' }
  }
  const units = text.length // UTF-16 code units
  return { chars: units, segments: units <= 70 ? 1 : Math.ceil(units / 67), encoding: 'UCS-2' }
}

/** Build and send. The caller has already checked consent, opt-out and the SMS switch. */
export function sendBoothOfferSms(mobile: string | null | undefined, i: BoothOfferSmsInput): Promise<SmsOutcome> {
  return sendSms(mobile, boothOfferSmsText(i))
}
