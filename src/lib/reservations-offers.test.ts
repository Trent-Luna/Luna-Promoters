import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RESERVATIONS_TIMEOUT_MS, ReservationsError, VENUE_SLUG_MAP, listOfferBooths, mintBoothOffer, reservationsSlug,
} from './reservations-offers'

const SECRET = 'sk_test_SUPERSECRET_123'
const fetchMock = vi.fn()

function reply(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

beforeEach(() => {
  process.env.RESERVATIONS_BASE_URL = 'https://reservations.example.com/'
  process.env.BOOTH_OFFER_API_SECRET = SECRET
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  delete process.env.RESERVATIONS_BASE_URL
  delete process.env.BOOTH_OFFER_API_SECRET
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('venue slug map', () => {
  it('maps every Promoters club to its Reservations slug', () => {
    expect(reservationsSlug('pump-nightclub')).toBe('pump-nc')
    expect(reservationsSlug('mamacita-nightclub')).toBe('mamacita-nc')
    expect(reservationsSlug('eclipse')).toBe('eclipse')
    expect(reservationsSlug('sonda')).toBe('eclipse')
    expect(reservationsSlug('eclipse-afterdark')).toBe('eclipse-afterdark')
    expect(reservationsSlug('su-casa-brisbane')).toBe('su-casa')
    expect(Object.keys(VENUE_SLUG_MAP)).toHaveLength(6)
  })
  it('an unmapped venue has no offers', () => {
    expect(reservationsSlug('silk')).toBeNull()
    expect(reservationsSlug(null)).toBeNull()
    expect(reservationsSlug('')).toBeNull()
  })
})

describe('listOfferBooths', () => {
  it('sends the bearer secret to the booths endpoint and shape-checks the reply', async () => {
    fetchMock.mockReturnValue(reply(200, { booths: [
      { id: 'b1', name: 'Booth 1', area: 'Main floor', capacityMax: 10, listedCents: 35000, available: true },
      { id: 'b2', name: '', area: null, capacityMax: 'x', listedCents: null, available: 'yes' },
      { nope: true },
    ] }))
    const booths = await listOfferBooths('pump-nc', '2026-12-12')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://reservations.example.com/api/booth-offers/booths?venueSlug=pump-nc&date=2026-12-12')
    expect(init.method).toBe('GET')
    expect(init.headers.Authorization).toBe(`Bearer ${SECRET}`)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(booths).toEqual([
      { id: 'b1', name: 'Booth 1', area: 'Main floor', capacityMax: 10, listedCents: 35000, available: true },
      { id: 'b2', name: 'Booth', area: null, capacityMax: null, listedCents: null, available: false },
    ])
  })
  it('refuses to run without the URL or the secret, without calling out', async () => {
    delete process.env.BOOTH_OFFER_API_SECRET
    await expect(listOfferBooths('pump-nc', '2026-12-12')).rejects.toThrow(/not connected/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('rejects a reply with no booth list', async () => {
    fetchMock.mockReturnValue(reply(200, { nope: 1 }))
    await expect(listOfferBooths('pump-nc', '2026-12-12')).rejects.toThrow(/unexpected booth list/)
  })
})

describe('mintBoothOffer', () => {
  const input = {
    venueSlug: 'pump-nc', eventDate: '2026-12-12', boothId: 'b1', amountCents: 20000, payInFull: false,
    guest: { name: 'Mia Lee', email: 'mia@example.com' }, guestCount: 6, expiresInHours: 72,
    sentBy: 'mgr@pump.com', sourceRef: 'reg-1', channels: ['email'],
  }
  it('POSTs the exact contract body', async () => {
    fetchMock.mockReturnValue(reply(200, { offerId: 'o1', url: 'https://r/x/tok', token: 'tok', expiresAt: '2026-12-10T08:00:00Z', amountCents: 20000 }))
    const out = await mintBoothOffer(input)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://reservations.example.com/api/booth-offers')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual(input)
    expect(out).toEqual({ offerId: 'o1', url: 'https://r/x/tok', token: 'tok', expiresAt: '2026-12-10T08:00:00Z', amountCents: 20000 })
  })
  it("surfaces Reservations' own error message", async () => {
    fetchMock.mockReturnValue(reply(409, { error: 'Booth already booked for that night' }))
    const e = await mintBoothOffer(input).catch((x) => x)
    expect(e).toBeInstanceOf(ReservationsError)
    expect(e.message).toBe('Booth already booked for that night')
    expect(e.status).toBe(409)
  })
  it('503 means the feature is off there', async () => {
    fetchMock.mockReturnValue(reply(503, { error: 'disabled' }))
    await expect(mintBoothOffer(input)).rejects.toThrow(/switched off in Reservations/)
  })
  it('401 points at the shared secret without showing it', async () => {
    fetchMock.mockReturnValue(reply(401, { error: `bad token ${SECRET}` }))
    const e = await mintBoothOffer(input).catch((x) => x)
    expect(e.message).toMatch(/BOOTH_OFFER_API_SECRET/)
    expect(e.message).not.toContain(SECRET)
  })
  it('never echoes the secret back in an error', async () => {
    fetchMock.mockReturnValue(reply(400, { error: `Auth header was Bearer ${SECRET}` }))
    const e = await mintBoothOffer(input).catch((x) => x)
    expect(e.message).not.toContain(SECRET)
    expect(e.message).toContain('***')
  })
  it('a 500 without a JSON body still says something useful', async () => {
    fetchMock.mockReturnValue(Promise.resolve(new Response('oops', { status: 500 })))
    await expect(mintBoothOffer(input)).rejects.toThrow('Reservations returned an error (500).')
  })
  it('a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    await expect(mintBoothOffer(input)).rejects.toThrow('Could not reach Reservations.')
  })
  it('gives up after 10 seconds', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_u: string, init: RequestInit) => new Promise((_res, rej) => {
      init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    const p = mintBoothOffer(input).catch((x) => x)
    await vi.advanceTimersByTimeAsync(RESERVATIONS_TIMEOUT_MS + 1)
    const e = await p
    expect(RESERVATIONS_TIMEOUT_MS).toBe(10_000)
    expect(e.message).toMatch(/10 seconds/)
  })
  it('rejects a reply missing the link', async () => {
    fetchMock.mockReturnValue(reply(200, { offerId: 'o1' }))
    await expect(mintBoothOffer(input)).rejects.toThrow(/unexpected reply/)
  })
})
