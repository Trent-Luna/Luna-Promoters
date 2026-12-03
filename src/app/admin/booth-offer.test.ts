import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The custom-price VIP booth offer server actions. Reservations, Resend and
// Twilio are all reached through fetch, which is mocked: nothing leaves.

const h = vi.hoisted(() => ({
  session: null as null | { userId: string; email: string; roles: string[]; venueIds: string[] },
  reg: null as null | Record<string, any>,
  /** Simulate migration 0062 not applied yet. */
  noNewCols: false,
  updates: [] as Array<Record<string, unknown>>,
  logged: [] as Array<Record<string, unknown>>,
  revalidated: [] as string[],
}))

vi.mock('next/cache', () => ({ revalidatePath: (p: string) => { h.revalidated.push(p) } }))
vi.mock('@/lib/auth', () => ({
  getSession: async () => h.session,
  hasRole: (s: { roles: string[] } | null, ...roles: string[]) => !!s && roles.some((r) => s.roles.includes(r)),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({}),
  createServiceClient: () => ({
    from: () => {
      let cols = ''
      let payload: Record<string, unknown> | null = null
      const chain: any = {
        select: (c: string) => { cols = c; return chain },
        update: (p: Record<string, unknown>) => { payload = p; return chain },
        eq: () => {
          if (payload) {
            const bad = h.noNewCols && 'booth_offer_id' in payload
            if (!bad) h.updates.push(payload)
            return Promise.resolve({ error: bad ? { code: '42703', message: 'column "booth_offer_id" does not exist' } : null })
          }
          return chain
        },
        maybeSingle: async () => {
          if (h.noNewCols && /marketing_optout|booth_offer_amount_cents/.test(cols)) {
            return { data: null, error: { code: '42703', message: 'column guests.marketing_optout does not exist' } }
          }
          return { data: h.reg, error: null }
        },
      }
      return chain
    },
    rpc: async (_name: string, args: Record<string, unknown>) => { h.logged.push(args); return { error: null } },
  }),
}))

import { listBoothOfferBooths, previewBoothOffer, sendBoothOffer } from './actions'

const PUMP = 'venue-pump'
const BOOTH = '3f1c2b9a-1d2e-4f50-8a6b-0c9d8e7f6a5b'
const OFFER_URL = 'https://reservations.example.com/o/SECRET-TOKEN-abc'
const API_SECRET = 'res_secret_value'

type Call = { url: string; init: any }
let calls: Call[] = []
let routes: {
  booths: () => Response
  mint: () => Response
  resend: () => Response
  twilio: () => Response
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const boothList = (over: Record<string, unknown> = {}) => json(200, { booths: [
  { id: BOOTH, name: 'Booth 4', area: 'Main floor', capacityMax: 10, listedCents: 35000, available: true, ...over },
  { id: '00000000-0000-4000-8000-000000000000', name: 'Booth 9', area: 'Mezz', capacityMax: 8, listedCents: 30000, available: false },
] })

const input = { amountCents: 20000, boothId: BOOTH, payInFull: false, expiresInHours: 72 as const, channels: ['email', 'sms'] as ('email' | 'sms')[] }

beforeEach(() => {
  h.session = { userId: 'u1', email: 'mgr@pump.com', roles: ['venue_manager'], venueIds: [PUMP] }
  h.reg = {
    id: 'reg-1', venue_id: PUMP, special_occasion: 'Birthday', plus_ones: 5, marketing_consent: true, booth_offer_sent_at: null,
    booth_offer_amount_cents: null,
    guests: { first_name: 'Mia', last_name: 'Lee', email: 'mia@example.com', mobile: '0412 345 678', marketing_optout: false },
    venues: { name: 'Pump Nightclub', slug: 'pump-nightclub' }, events: { event_date: '2026-12-12' },
  }
  h.noNewCols = false
  h.updates = []; h.logged = []; h.revalidated = []
  calls = []
  routes = {
    booths: () => boothList(),
    mint: () => json(200, { offerId: 'offer-1', url: OFFER_URL, token: 'SECRET-TOKEN-abc', expiresAt: '2026-12-10T08:00:00Z', amountCents: 20000 }),
    resend: () => json(200, { id: 'em_1' }),
    twilio: () => json(201, { sid: 'SM1' }),
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    calls.push({ url, init })
    if (url.includes('/api/booth-offers/booths')) return routes.booths()
    if (url.endsWith('/api/booth-offers')) return routes.mint()
    if (url.includes('api.resend.com')) return routes.resend()
    if (url.includes('api.twilio.com')) return routes.twilio()
    throw new Error(`unexpected fetch ${url}`)
  }))
  Object.assign(process.env, {
    BOOTH_OFFERS_ENABLED: '1', BOOTH_OFFER_SMS_ENABLED: '1',
    RESERVATIONS_BASE_URL: 'https://reservations.example.com', BOOTH_OFFER_API_SECRET: API_SECRET,
    RESEND_API_KEY: 're_test', TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), TWILIO_AUTH_TOKEN: 'tw', TWILIO_FROM_NUMBER: '+61400000000',
    NEXT_PUBLIC_SITE_URL: 'https://promoter.lunagroup.com.au',
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const k of ['BOOTH_OFFERS_ENABLED', 'BOOTH_OFFER_SMS_ENABLED', 'RESERVATIONS_BASE_URL', 'BOOTH_OFFER_API_SECRET', 'BOOTH_OFFER_OWNER_EMAILS',
    'RESEND_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER', 'NEXT_PUBLIC_SITE_URL']) delete process.env[k]
})

const sentTo = (host: string) => calls.filter((c) => c.url.includes(host))
const mintCalls = () => calls.filter((c) => c.url.endsWith('/api/booth-offers'))

describe('sendBoothOffer: the happy path', () => {
  it('mints, emails, texts, stamps, logs and revalidates', async () => {
    const res = await sendBoothOffer('reg-1', input)
    expect(res).toEqual({
      ok: true, amountCents: 20000,
      results: [
        { channel: 'email', sent: true, message: 'Email sent to mia@example.com.' },
        { channel: 'sms', sent: true, message: 'Text sent.' },
      ],
    })

    const mint = mintCalls()[0]
    expect(mint.init.headers.Authorization).toBe(`Bearer ${API_SECRET}`)
    expect(JSON.parse(mint.init.body)).toEqual({
      venueSlug: 'pump-nc', eventDate: '2026-12-12', boothId: BOOTH, amountCents: 20000, payInFull: false,
      guest: { name: 'Mia Lee', email: 'mia@example.com', mobile: '+61412345678' },
      guestCount: 6, expiresInHours: 72, sentBy: 'mgr@pump.com', sourceRef: 'reg-1', channels: ['email', 'sms'],
    })

    const email = JSON.parse(sentTo('api.resend.com')[0].init.body)
    expect(email.to).toEqual(['mia@example.com'])
    expect(email.subject).toBe("Happy birthday, Mia: here's our present to you")
    expect(email.html).toContain('Your VIP booth price: $200')
    expect(email.html).toContain(OFFER_URL)

    const sms = sentTo('api.twilio.com')[0].init.body as URLSearchParams
    expect(sms.get('To')).toBe('+61412345678')
    expect(sms.get('Body')).toBe(`Luna Group: Happy birthday, Mia! Here's our present to you. $200, Pump. ${OFFER_URL} Reply STOP to opt out.`)

    expect(h.updates).toHaveLength(1)
    expect(h.updates[0]).toMatchObject({
      booth_offer_id: 'offer-1', booth_offer_amount_cents: 20000, booth_offer_booth_id: BOOTH,
      booth_offer_channels: ['email', 'sms'], booth_offer_expires_at: '2026-12-10T08:00:00Z', booth_offer_sent_by: 'mgr@pump.com',
    })
    expect(typeof h.updates[0].booth_offer_sent_at).toBe('string')

    expect(h.logged).toHaveLength(1)
    expect(h.logged[0]).toMatchObject({ p_action: 'booth_offer_sent', p_user: 'u1', p_venue: PUMP })
    expect(JSON.parse(String(h.logged[0].p_notes))).toEqual({ amountCents: 20000, boothId: BOOTH, channels: ['email', 'sms'], offerId: 'offer-1' })
    expect(h.revalidated).toContain('/admin/guestlists')
  })

  it('never logs, stamps or returns the link or the token', async () => {
    const res = await sendBoothOffer('reg-1', input)
    const leaks = JSON.stringify([res, h.logged, h.updates])
    expect(leaks).not.toContain('SECRET-TOKEN')
    expect(leaks).not.toContain(OFFER_URL)
    expect(leaks).not.toContain(API_SECRET)
  })

  it('Trent may send for any venue', async () => {
    h.session = { userId: 'u2', email: 'trent@lunagroup.com.au', roles: ['admin'], venueIds: [] }
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(true)
  })
})

describe('sendBoothOffer: who may send', () => {
  it("refuses a manager for another venue's guest, before anything is minted", async () => {
    h.reg!.venue_id = 'venue-other'
    expect(await sendBoothOffer('reg-1', input)).toEqual({ ok: false, error: 'You can only send booth offers for venues you manage.' })
    expect(calls).toHaveLength(0)
  })
  it('throws for reception and promoters, and for no session', async () => {
    for (const roles of [['reception'], ['promoter']]) {
      h.session = { userId: 'u3', email: 'x@x.com', roles, venueIds: [PUMP] }
      await expect(sendBoothOffer('reg-1', input)).rejects.toThrow('Not authorised')
    }
    h.session = null
    await expect(sendBoothOffer('reg-1', input)).rejects.toThrow('Not authorised')
    expect(calls).toHaveLength(0)
  })
  it('other admins cannot send; Trent and venue managers can', async () => {
    for (const email of ['ops@lunagroup.com.au', 'marketing@lunagroup.com.au', 'reception@lunagroup.com.au', 'cody@becklaw.com.au', 'asolito@hotmail.com']) {
      h.session = { userId: 'u4', email, roles: ['admin'], venueIds: [] }
      expect(await sendBoothOffer('reg-1', input), email).toEqual({ ok: false, error: 'Only Trent and venue managers can send booth offers.' })
    }
    expect(mintCalls()).toHaveLength(0)
    h.session = { userId: 'u5', email: 'TRENT@lunagroup.com.au', roles: ['admin'], venueIds: [] }
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(true)
    h.session = { userId: 'u1', email: 'mgr@pump.com', roles: ['venue_manager'], venueIds: [PUMP] }
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(true)
  })
  it('refuses engagement, anniversary and graduation, and accepts hens/bucks variants, before minting', async () => {
    for (const occasion of ['engagement', 'Engagement party', 'anniversary', 'graduation', '', null]) {
      h.reg!.special_occasion = occasion
      expect(await sendBoothOffer('reg-1', input), String(occasion)).toEqual({
        ok: false, error: 'Booth offers are only for birthday, hens and bucks parties.',
      })
    }
    expect(mintCalls()).toHaveLength(0)
    h.reg!.special_occasion = "hen's night"
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(true)
    h.reg!.special_occasion = "buck's party"
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(true)
  })
  it('refuses everything while the switch is off', async () => {
    process.env.BOOTH_OFFERS_ENABLED = '0'
    expect(await sendBoothOffer('reg-1', input)).toEqual({ ok: false, error: "Booth offers aren't switched on yet." })
    expect(await listBoothOfferBooths('reg-1')).toEqual({ ok: false, error: "Booth offers aren't switched on yet." })
    expect(await previewBoothOffer('reg-1', input)).toEqual({ ok: false, error: "Booth offers aren't switched on yet." })
    expect(calls).toHaveLength(0)
  })
  it('a venue Reservations does not know has no offers', async () => {
    h.reg!.venues = { name: 'Silk', slug: 'silk' }
    expect(await sendBoothOffer('reg-1', input)).toEqual({ ok: false, error: "Booth offers aren't available for this venue." })
  })
  it('an unknown registration', async () => {
    h.reg = null
    expect(await sendBoothOffer('reg-x', input)).toEqual({ ok: false, error: 'Guest not found.' })
  })
})

describe('sendBoothOffer: input and consent', () => {
  it.each([
    [{ ...input, amountCents: 14900 }, /at least \$150/],
    [{ ...input, amountCents: 199.99 }, /whole number/],
    [{ ...input, boothId: 'not-a-uuid' }, /Pick a booth/],
    [{ ...input, channels: [] }, /email, text or both/],
    [{ ...input, expiresInHours: 5 }, /24, 48 or 72/],
  ])('refuses a bad offer %#', async (bad, msg) => {
    const res = await sendBoothOffer('reg-1', bad as any)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(msg)
    expect(mintCalls()).toHaveLength(0)
  })
  it('refuses a price above the listed price, or a booth that is taken or gone', async () => {
    expect((await sendBoothOffer('reg-1', { ...input, amountCents: 40000 })).error).toBe("The price can't be more than the listed $350 for Booth 4.")
    routes.booths = () => boothList({ available: false })
    expect((await sendBoothOffer('reg-1', input)).error).toMatch(/already taken/)
    routes.booths = () => json(200, { booths: [] })
    expect((await sendBoothOffer('reg-1', input)).error).toMatch(/not listed/)
    expect(mintCalls()).toHaveLength(0)
  })
  it('no email on file: refuses an email send', async () => {
    h.reg!.guests.email = null
    const res = await sendBoothOffer('reg-1', input)
    expect(res.error).toMatch(/No email on file/)
    expect(mintCalls()).toHaveLength(0)
    expect((await sendBoothOffer('reg-1', { ...input, channels: ['sms'] })).ok).toBe(true)
  })
  it('no marketing consent: still texts, because the offer is a gift', async () => {
    h.reg!.marketing_consent = false
    const res = await sendBoothOffer('reg-1', input)
    expect(res.ok).toBe(true)
    expect(sentTo('api.twilio.com')).toHaveLength(1)
  })
  it('opted out: never texted', async () => {
    h.reg!.guests.marketing_optout = true
    expect((await sendBoothOffer('reg-1', { ...input, channels: ['sms'] })).error).toBe("Can't text this guest: Guest has opted out of texts.")
    expect(sentTo('api.twilio.com')).toHaveLength(0)
  })
})

describe('sendBoothOffer: failures', () => {
  it('a mint failure sends nothing and stamps nothing', async () => {
    routes.mint = () => json(409, { error: 'Booth already held for another offer' })
    expect(await sendBoothOffer('reg-1', input)).toEqual({ ok: false, error: 'Booth already held for another offer Nothing was sent.' })
    expect(sentTo('api.resend.com')).toHaveLength(0)
    expect(sentTo('api.twilio.com')).toHaveLength(0)
    expect(h.updates).toHaveLength(0)
    expect(h.logged).toHaveLength(0)
  })
  it('Reservations switched off (503) sends nothing', async () => {
    routes.mint = () => json(503, { error: 'off' })
    expect((await sendBoothOffer('reg-1', input)).error).toBe('Booth offers are switched off in Reservations right now. Nothing was sent.')
    expect(sentTo('api.resend.com')).toHaveLength(0)
  })
  it('a minted price that differs from the typed one sends nothing', async () => {
    routes.mint = () => json(200, { offerId: 'o', url: OFFER_URL, token: 't', expiresAt: '2026-12-10T08:00:00Z', amountCents: 35000 })
    expect((await sendBoothOffer('reg-1', input)).ok).toBe(false)
    expect(sentTo('api.resend.com')).toHaveLength(0)
  })
  it('email fails, text works: both reported, still stamped', async () => {
    routes.resend = () => json(500, {})
    const res = await sendBoothOffer('reg-1', input)
    expect(res).toMatchObject({ ok: true, results: [
      { channel: 'email', sent: false, message: 'Email not sent: the email provider refused it.' },
      { channel: 'sms', sent: true, message: 'Text sent.' },
    ] })
    expect(h.updates[0]).toMatchObject({ booth_offer_channels: ['sms'] })
    expect(JSON.parse(String(h.logged[0].p_notes)).channels).toEqual(['sms'])
  })
  it('text fails, email works: both reported, still stamped', async () => {
    routes.twilio = () => json(400, { message: 'blocked' })
    const res = await sendBoothOffer('reg-1', input)
    expect(res.ok).toBe(true)
    expect(res.results?.[1]).toEqual({ channel: 'sms', sent: false, message: 'Text not sent: Twilio refused it.' })
    expect(h.updates[0]).toMatchObject({ booth_offer_channels: ['email'] })
  })
  it('SMS not configured: the email goes and the text is reported as not sent', async () => {
    delete process.env.TWILIO_AUTH_TOKEN
    const res = await sendBoothOffer('reg-1', input)
    expect(res.ok).toBe(true)
    expect(res.results?.[1]).toEqual({ channel: 'sms', sent: false, message: 'Text not sent: SMS not configured.' })
    expect(sentTo('api.twilio.com')).toHaveLength(0)
  })
  it('SMS switched off: same, and a text-only send refuses before minting', async () => {
    process.env.BOOTH_OFFER_SMS_ENABLED = '0'
    const res = await sendBoothOffer('reg-1', input)
    expect(res.results?.[1]).toEqual({ channel: 'sms', sent: false, message: 'Text not sent: SMS not configured.' })
    calls = []
    const only = await sendBoothOffer('reg-1', { ...input, channels: ['sms'] })
    expect(only.ok).toBe(false)
    expect(only.error).toMatch(/Nothing was sent/)
    expect(mintCalls()).toHaveLength(0)
  })
  it('nothing delivered: not stamped, logged as undelivered without the link', async () => {
    routes.resend = () => json(500, {})
    routes.twilio = () => json(500, {})
    const res = await sendBoothOffer('reg-1', input)
    expect(res.ok).toBe(false)
    expect(res.error).toBe('Nothing reached the guest by email + text.')
    expect(h.updates).toHaveLength(0)
    expect(h.logged[0]).toMatchObject({ p_action: 'booth_offer_undelivered' })
    expect(JSON.stringify(h.logged)).not.toContain(OFFER_URL)
  })
})

describe('before migration 0062', () => {
  it('emails still work and the stamp falls back to booth_offer_sent_at; texts are held back', async () => {
    h.noNewCols = true
    const blocked = await sendBoothOffer('reg-1', input)
    expect(blocked.error).toMatch(/Opt-out status not available yet/)
    const res = await sendBoothOffer('reg-1', { ...input, channels: ['email'] })
    expect(res.ok).toBe(true)
    expect(h.updates).toHaveLength(1)
    expect(Object.keys(h.updates[0])).toEqual(['booth_offer_sent_at'])
  })
})

describe('listBoothOfferBooths and previewBoothOffer', () => {
  it('lists only available booths, with the guest context', async () => {
    const res = await listBoothOfferBooths('reg-1')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.booths.map((b) => b.name)).toEqual(['Booth 4'])
    expect(res.guest).toMatchObject({
      guestName: 'Mia Lee', first: 'Mia', venueName: 'Pump Nightclub', night: '2026-12-12', partySize: 6,
      hasEmail: true, hasMobile: true, sms: { allowed: true, reason: null }, smsReady: { ok: true, reason: null }, alreadySent: null,
    })
  })
  it('reports why a guest cannot be texted', async () => {
    h.reg!.guests.marketing_optout = true
    const res = await listBoothOfferBooths('reg-1')
    expect(res.ok && res.guest.sms).toEqual({ allowed: false, reason: 'Guest has opted out of texts.' })
  })
  it('is closed to the wrong venue and to reception', async () => {
    h.reg!.venue_id = 'venue-other'
    expect((await listBoothOfferBooths('reg-1')).ok).toBe(false)
    expect((await previewBoothOffer('reg-1', input)).ok).toBe(false)
    h.session = { userId: 'u3', email: 'x', roles: ['reception'], venueIds: [PUMP] }
    await expect(listBoothOfferBooths('reg-1')).rejects.toThrow('Not authorised')
    await expect(previewBoothOffer('reg-1', input)).rejects.toThrow('Not authorised')
  })
  it('previews the email and the exact text without minting or sending', async () => {
    const res = await previewBoothOffer('reg-1', input)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.email.subject).toBe("Happy birthday, Mia: here's our present to you")
    expect(res.email.summary).toContain('Your VIP booth price: $200')
    expect(res.sms.text).toMatch(/^Luna Group: Happy birthday, Mia! Here's our present to you\. \$200, Pump\. \S+ Reply STOP to opt out\.$/)
    expect(res.sms.encoding).toBe('GSM-7')
    expect(res.sms.segments).toBe(1)
    expect(mintCalls()).toHaveLength(0)
    expect(sentTo('api.resend.com')).toHaveLength(0)
    expect(sentTo('api.twilio.com')).toHaveLength(0)
  })
  it('preview validates the price too', async () => {
    expect((await previewBoothOffer('reg-1', { ...input, amountCents: 1000 })).ok).toBe(false)
    expect((await previewBoothOffer('reg-1', { ...input, amountCents: 50000 })).ok).toBe(false)
  })
})
