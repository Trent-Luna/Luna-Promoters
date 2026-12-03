/**
 * Occasion gate and guest-facing wording for the custom-price VIP booth offer
 * (Trent, 3 Dec 2026: birthday, hens or bucks only; "Here's our present to you").
 *
 * The present is the VIP booth at the stated price. Nothing here implies it
 * is free, or that drinks are included. Queensland liquor-promotion rules:
 * no free / complimentary / on us / discount / deal / special, no bottle or
 * bar-access wording, no was/now or "from $".
 *
 * Pure, so the email, the text, the server gate and the tests share one set
 * of strings.
 */
export type BoothOfferKind = 'birthday' | 'hens' | 'bucks'

export const BOOTH_OFFER_OCCASION_MESSAGE =
  'Booth offers are only for birthday, hens and bucks parties.'

/**
 * Birthday, hens or bucks, case-insensitive, including common variants
 * ("hens", "hen's night", "bucks", "buck's party"). Engagement, anniversary
 * and graduation are not offers.
 */
export function boothOfferKind(raw: string | null | undefined): BoothOfferKind | null {
  const s = String(raw ?? '').trim().toLowerCase().replace(/[‘’′`]/g, "'")
  if (!s) return null
  if (/\bbirthdays?\b/.test(s)) return 'birthday'
  if (/\bhen(?:'s|s)?(?:\s+(?:party|night|do))?\b/.test(s)) return 'hens'
  if (/\bbuck(?:'s|s)?(?:\s+(?:party|night|do))?\b/.test(s)) return 'bucks'
  return null
}

export function isBoothOfferOccasion(raw: string | null | undefined): boolean {
  return boothOfferKind(raw) !== null
}

export interface BoothOfferEmailCopy {
  subject: string
  headline: string
  /** Plain-text lead, including the night when one is given. */
  lead: string
  preheader: string
  footerReason: string
}

/**
 * Subject, headline, lead and preheader for one guest. `first` is the raw
 * first name (the email builder escapes it for HTML). `night` is already
 * formatted, e.g. "Saturday 12 December". `price` is "$200" when an offer
 * is attached, otherwise omitted from the preheader.
 */
export function boothOfferEmailCopy(opts: {
  kind: BoothOfferKind | null
  first: string
  night?: string | null
  price?: string | null
}): BoothOfferEmailCopy {
  const first = (opts.first || '').trim() || 'there'
  const night = opts.night || null
  const price = opts.price || null
  const onList = night ? `You're on the list for ${night}. ` : ''

  if (opts.kind === 'birthday') {
    return {
      subject: `Happy birthday, ${first}: here's our present to you`,
      headline: `Happy birthday, ${first}! Here's our present to you`,
      lead: `${onList}Here's our present to you: a VIP booth for your birthday, for you and the group.`,
      preheader: price
        ? `Happy birthday, ${first}! Here's our present to you: your VIP booth price is ${price}.`
        : `Happy birthday, ${first}! Here's our present to you.`,
      footerReason: ' for your birthday',
    }
  }
  if (opts.kind === 'hens') {
    return {
      subject: `Here's our present to you, ${first}: a VIP booth for the hens`,
      headline: `Here's our present to you, ${first}`,
      lead: `${onList}Celebrate the hen and the group in a VIP booth of your own.`,
      preheader: price
        ? `Here's our present to you, ${first}: your VIP booth price is ${price}.`
        : `Here's our present to you, ${first}.`,
      footerReason: ' for your hens party',
    }
  }
  if (opts.kind === 'bucks') {
    return {
      subject: `Here's our present to you, ${first}: a VIP booth for the bucks`,
      headline: `Here's our present to you, ${first}`,
      lead: `${onList}Celebrate the buck and the group in a VIP booth of your own.`,
      preheader: price
        ? `Here's our present to you, ${first}: your VIP booth price is ${price}.`
        : `Here's our present to you, ${first}.`,
      footerReason: ' for your bucks party',
    }
  }
  return {
    subject: `Here's our present to you, ${first}`,
    headline: `Here's our present to you, ${first}`,
    lead: `${onList}Here's our present to you: a VIP booth of your own, for you and the group.`,
    preheader: price
      ? `Here's our present to you, ${first}: your VIP booth price is ${price}.`
      : `Here's our present to you, ${first}.`,
    footerReason: '',
  }
}
