import { sendEmail, type SendResult } from './send'
import { RESERVATIONS, themeFor } from '@/lib/venue-theme'
import { expiryLabel, formatDollars } from '@/lib/booth-offer'
import { boothOfferEmailCopy, boothOfferKind } from '@/lib/booth-offer-copy'
import {
  B, GROUP_PHONE, LUNA_FROM, actionCard, clubSkin, esc, footer, header, helpLine, intro, lunaSkin, nightLabel, para, shell,
  sideCard, siteUrl, venueFrom,
} from './blocks'

/** The one-off, price-locked offer minted by Reservations. */
export interface CustomBoothOffer {
  amountCents: number
  /** The one-off link. Goes in the button only; never logged. */
  url: string
  expiresAt: string
  boothName?: string | null
  /** Seats, when Reservations told us. */
  capacityMax?: number | null
  payInFull: boolean
}

export interface BoothOfferInput {
  first: string
  venue: string
  venueSlug?: string | null
  occasion?: string | null
  eventDate?: string | null
  /** The custom-price offer. Without it the email points at the venue's booth page, with no price. */
  offer?: CustomBoothOffer | null
  /** This app's origin, for images. Defaults to NEXT_PUBLIC_SITE_URL. */
  site?: string
}

/**
 * The VIP booth offer, as the venue's own email.
 *
 * Rewritten 3 Dec 2026 for the custom-price offer. The subject, headline and
 * lead are built around "Here's our present to you, {first}", adapted to
 * birthday, hens or bucks. The present is the VIP booth at the stated price
 * ("Your VIP booth price: $200"): never free, no drinks, no was/now price,
 * and nothing about bottles. Queensland liquor-promotion rules apply.
 */
export function boothOfferEmail(o: BoothOfferInput): { subject: string; from: string; html: string } {
  const site = (o.site || siteUrl()).replace(/\/$/, '')
  const theme = themeFor(o.venueSlug)
  const s = theme ? clubSkin(theme, site, o.venue) : lunaSkin(site)
  const short = theme ? theme.short : (o.venue || '').trim() || 'Luna Group'
  const occ = (o.occasion || '').trim()
  const night = o.eventDate ? nightLabel(o.eventDate) : null
  const photo = theme ? `${site}${theme.booth}` : null
  const offer = o.offer ?? null
  const venuePage = theme ? `${RESERVATIONS}/on/${theme.onKey}` : RESERVATIONS

  const kicker = occ ? `${esc(occ)} at ${esc(short)}` : `VIP booth at ${esc(short)}`
  const copy = boothOfferEmailCopy({
    kind: boothOfferKind(o.occasion),
    first: o.first || 'there',
    night,
    price: offer ? formatDollars(offer.amountCents) : null,
  })
  const lead = copy.lead.replace(/'/g, '&rsquo;')

  let offerRows: string[] = []
  if (offer) {
    const price = formatDollars(offer.amountCents)
    const seats = offer.capacityMax && offer.capacityMax > 0 ? `Seats up to ${offer.capacityMax}.` : ''
    const booth = offer.boothName ? `<b style="color:${s.ink}">${esc(offer.boothName)}</b>${seats ? ` &middot; ${seats}` : ''}` : seats
    const pay = offer.payInFull
      ? `You pay the full ${price} when you book.`
      : 'A deposit when you book locks it in.'
    const until = expiryLabel(offer.expiresAt)
    offerRows = [
      actionCard(s, {
        eyebrow: 'Your VIP booth',
        note: `<div style="font-family:${s.num};font-weight:${s.numW};font-size:24px;line-height:1.2;color:${s.ink}">Your VIP booth price: ${price}</div>`
          + (booth ? `<div style="${B(s, 14, null, 'padding-top:8px')}">${booth}</div>` : '')
          + `<div style="${B(s, 14, null, 'padding-top:6px')}">${pay}</div>`,
        button: ['Book my booth', offer.url],
        deadline: `This link is just for you and works once.${until ? ` Valid until ${until}.` : ''}`,
      }),
    ]
  }

  const rows = [
    header(s, 200),
    intro(s, {
      kicker,
      headline: esc(copy.headline),
      lead,
    }),
    ...offerRows,
    sideCard(s, {
      image: photo,
      outlookImage: photo,
      title: esc(theme?.boothT || 'Book a VIP booth'),
      body: esc(theme?.boothP || 'Your own space for the group and the best seats in the house.'),
      link: offer ? ['Book this booth', offer.url] : ['See the booths', venuePage],
    }),
    para(s, '18+ only. Valid photo ID required. Booths are subject to venue conditions, dress code and responsible service.', { top: 16, size: 11.5 }),
    helpLine(s, theme
      ? `Questions about your booth? Call ${esc(short)} on <b style="color:${s.ink}">${GROUP_PHONE}</b>.`
      : `Questions about your booth? Call us on <b style="color:${s.ink}">${GROUP_PHONE}</b>.`),
    footer(s, `You're getting this because you're on the ${esc(short)} guest list${copy.footerReason}.`),
  ]

  const subject = copy.subject
  const preheader = copy.preheader
  return { subject, from: theme ? venueFrom(o.venue) : LUNA_FROM, html: shell(s, subject, preheader, rows) }
}

/** A short plain-text summary of the email, for the manager's preview. No link. */
export function boothOfferEmailSummary(o: BoothOfferInput): string[] {
  const offer = o.offer
  const short = themeFor(o.venueSlug)?.short ?? ((o.venue || '').trim() || 'Luna Group')
  const copy = boothOfferEmailCopy({
    kind: boothOfferKind(o.occasion),
    first: o.first || 'there',
    night: o.eventDate ? nightLabel(o.eventDate) : null,
    price: offer ? formatDollars(offer.amountCents) : null,
  })
  const lines = [copy.headline]
  if (copy.lead) lines.push(copy.lead)
  if (offer) {
    lines.push(`Your VIP booth price: ${formatDollars(offer.amountCents)}`)
    if (offer.boothName) lines.push(`Booth: ${offer.boothName}${offer.capacityMax ? ` (seats up to ${offer.capacityMax})` : ''}`)
    lines.push(offer.payInFull ? `Guest pays the full ${formatDollars(offer.amountCents)} when booking.` : 'Guest pays a deposit when booking.')
    lines.push(`Button: Book my booth (one-off link, valid until ${expiryLabel(offer.expiresAt)})`)
  }
  lines.push(`Questions: ${short} on ${GROUP_PHONE}`)
  return lines
}

/** Send the booth offer email. */
export function sendBoothOfferEmail(o: BoothOfferInput & { to: string }): Promise<SendResult> {
  const m = boothOfferEmail(o)
  return sendEmail(o.to, m.subject, m.html, m.from)
}
