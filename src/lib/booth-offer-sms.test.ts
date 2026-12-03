import { afterEach, describe, expect, it, vi } from 'vitest'
import { boothOfferSmsText, gsmSafe, sendBoothOfferSms, smsSegments, venueShort } from './booth-offer-sms'
import {
  dollarsToCents, expiryLabel, firstName, formatDollars, parseOfferInput, priceProblem, smsEligibility,
} from './booth-offer'
import { THEMES } from './venue-theme'

const BOOTH = '3f1c2b9a-1d2e-4f50-8a6b-0c9d8e7f6a5b'
// A one-off link of 56 characters (the 41-character base and a 16-character
// token). The agreed wording leaves room for about this much in one segment.
const URL = 'https://reservations.lunagroup.com.au/o/Ab3dE6gH9jK2mN5p'

describe('booth offer text', () => {
  const base = { first: 'mia', venueName: 'Eclipse', venueSlug: 'eclipse', eventDate: '2026-12-12', amountCents: 20000, url: URL, occasion: 'Birthday' }

  it('is the agreed wording for each occasion', () => {
    expect(boothOfferSmsText(base)).toBe(
      `Luna Group: Happy birthday, Mia! Here's our present to you. $200, Eclipse. ${URL} Reply STOP to opt out.`,
    )
    expect(boothOfferSmsText({ ...base, occasion: 'Hens party' })).toBe(
      `Luna Group: Mia, here's our present to you and the hens. $200, Eclipse. ${URL} Reply STOP to opt out.`,
    )
    expect(boothOfferSmsText({ ...base, occasion: "buck's party" })).toBe(
      `Luna Group: Mia, here's our present to you and the bucks. $200, Eclipse. ${URL} Reply STOP to opt out.`,
    )
  })

  it('fits one GSM-7 segment at every club with a 56-character link, for every occasion', () => {
    expect(URL).toHaveLength(56)
    for (const occasion of ['Birthday', 'Hens party', 'Bucks party']) {
      for (const [slug, t] of Object.entries(THEMES)) {
        const text = boothOfferSmsText({ ...base, first: 'Mia', venueName: t.short, venueSlug: slug, amountCents: 20000, occasion })
        const seg = smsSegments(text)
        expect(seg.encoding, `${slug} ${occasion}`).toBe('GSM-7')
        expect(seg.chars, `${slug} ${occasion}: ${text}`).toBeLessThanOrEqual(160)
        expect(seg.segments, `${slug} ${occasion}: ${seg.chars} ${text}`).toBe(1)
      }
    }
  })

  it('a long name with a big price spills to two segments, and says so', () => {
    const text = boothOfferSmsText({ ...base, first: 'Alexandria-Rose', venueName: 'After Dark', venueSlug: 'eclipse-afterdark', amountCents: 125000 })
    expect(smsSegments(text)).toMatchObject({ encoding: 'GSM-7', segments: 2 })
  })

  it('never carries alcohol, free or discount wording, emoji or curly quotes', () => {
    const text = boothOfferSmsText({ ...base, first: 'Zoë’s 🎉' })
    expect(text).not.toMatch(/free|complimentary|discount|deal|special|bottle|drink|alcohol|bar|was \$|from \$/i)
    expect(text).not.toMatch(/[‘-‟]/)
    expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
    expect(text).toContain("Zoe's!")
    expect(text).toContain('Reply STOP to opt out.')
    expect(text.startsWith('Luna Group: ')).toBe(true)
  })

  it('uses the short venue name, or the plain name for a venue with no theme', () => {
    expect(venueShort('Eclipse After Dark', 'eclipse-afterdark')).toBe('After Dark')
    expect(venueShort('Silk', 'silk')).toBe('Silk')
    expect(venueShort(null, null)).toBe('Luna Group')
  })

  it('counts segments the way Twilio bills', () => {
    expect(smsSegments('a'.repeat(160))).toEqual({ chars: 160, segments: 1, encoding: 'GSM-7' })
    expect(smsSegments('a'.repeat(161))).toEqual({ chars: 161, segments: 2, encoding: 'GSM-7' })
    expect(smsSegments('€'.repeat(80)).chars).toBe(160)
    expect(smsSegments('🎉')).toMatchObject({ encoding: 'UCS-2', segments: 1 })
    expect(smsSegments('é'.repeat(10)).encoding).toBe('GSM-7')
    expect(gsmSafe('“Hi” – ok')).toBe('"Hi" - ok')
  })

  it('sends through the shared Twilio sender', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    process.env.TWILIO_ACCOUNT_SID = 'AC' + '0'.repeat(32)
    process.env.TWILIO_AUTH_TOKEN = 'tok'
    process.env.TWILIO_FROM_NUMBER = 'MG123'
    expect(await sendBoothOfferSms('0412 345 678', base)).toBe('sent')
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams
    expect(body.get('To')).toBe('+61412345678')
    expect(body.get('MessagingServiceSid')).toBe('MG123')
    expect(body.get('Body')).toBe(boothOfferSmsText(base))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.TWILIO_ACCOUNT_SID; delete process.env.TWILIO_AUTH_TOKEN; delete process.env.TWILIO_FROM_NUMBER
  })
})

describe('offer input rules', () => {
  const good = { amountCents: 20000, boothId: BOOTH, payInFull: false, expiresInHours: 48, channels: ['email', 'sms'] }
  it('accepts a good offer and fills defaults', () => {
    expect(parseOfferInput(good)).toEqual({ ok: true, value: good })
    expect(parseOfferInput({ amountCents: 15000, boothId: BOOTH, channels: ['email', 'email'] }))
      .toEqual({ ok: true, value: { amountCents: 15000, boothId: BOOTH, payInFull: false, expiresInHours: 72, channels: ['email'] } })
  })
  it.each([
    [{ ...good, amountCents: 14900 }, /at least \$150/],
    [{ ...good, amountCents: 200.5 }, /whole number/],
    [{ ...good, amountCents: '20000' }, /whole number/],
    [{ ...good, amountCents: 5_000_000 }, /more than/],
    [{ ...good, boothId: 'booth-1' }, /Pick a booth/],
    [{ ...good, boothId: "1' or 1=1" }, /Pick a booth/],
    [{ ...good, expiresInHours: 12 }, /24, 48 or 72/],
    [{ ...good, channels: [] }, /email, text or both/],
    [{ ...good, channels: ['whatsapp'] }, /Unknown send channel/],
    [{ ...good, payInFull: 'yes' }, /yes or no/],
    [null, /Missing/],
  ])('refuses %j', (input, msg) => {
    const r = parseOfferInput(input)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(msg)
  })
  it('the price box', () => {
    expect(dollarsToCents('200')).toBe(20000)
    expect(dollarsToCents('$1,200')).toBe(120000)
    expect(dollarsToCents('200.50')).toBeNull()
    expect(priceProblem('', 35000)).toMatch(/Type/)
    expect(priceProblem('149', 35000)).toMatch(/At least \$150/)
    expect(priceProblem('400', 35000)).toMatch(/listed \$350/)
    expect(priceProblem('350', 35000)).toBeNull()
    expect(priceProblem('abc', null)).toMatch(/Whole dollars/)
  })
  it('formats money and names', () => {
    expect(formatDollars(20000)).toBe('$200')
    expect(formatDollars(20050)).toBe('$200.50')
    expect(formatDollars(125000)).toBe('$1,250')
    expect(firstName('  mia jane ')).toBe('Mia')
    expect(firstName('')).toBe('there')
  })
  it('the link expiry, in Brisbane time', () => {
    expect(expiryLabel('2026-12-10T08:00:00Z')).toBe('Thu 10 Dec, 6pm')
    expect(expiryLabel('2026-12-10T08:30:00Z')).toBe('Thu 10 Dec, 6:30pm')
  })
  it('who may be texted', () => {
    const ok = { mobile: '0412345678', marketingConsent: true, marketingOptout: false }
    expect(smsEligibility(ok)).toEqual({ allowed: true, reason: null })
    expect(smsEligibility({ ...ok, marketingOptout: null })).toEqual({ allowed: true, reason: null })
    expect(smsEligibility({ ...ok, mobile: '' }).reason).toMatch(/No mobile/)
    expect(smsEligibility({ ...ok, marketingConsent: false })).toEqual({ allowed: true, reason: null })
    expect(smsEligibility({ ...ok, marketingOptout: true }).reason).toMatch(/opted out/)
    expect(smsEligibility({ ...ok, optoutKnown: false }).allowed).toBe(false)
  })
})
