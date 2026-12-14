import { describe, expect, it, afterEach } from 'vitest'
import { DEFAULT_SETTINGS, type FeedRow } from '@/lib/pay/logic'
import { checkedInAlert, PROMOTER_PUSH_REASON } from './copy'
import { doorNews, FRESH_MS } from './door'
import { devicesFor, looksLikeDeviceToken, pushConfigured, sendToDevices } from './send'

const NOW = Date.parse('2026-12-19T12:30:00Z') // 10:30pm Brisbane, Saturday

function row(over: Partial<FeedRow> = {}): FeedRow {
  return {
    registrationId: 'r1', promoterId: 'p1', guestId: 'g1', guestName: 'Jess M.', venueName: 'Eclipse',
    night: '2026-12-19', registeredAt: '2026-12-18T02:00:00Z', status: 'checked_in',
    checkedInAt: new Date(NOW - 60_000).toISOString(), self: false, people: 1, ...over,
  }
}

describe('what a door notification says', () => {
  it('names the guest by short name and the venue', () => {
    const a = checkedInAlert({ guestName: 'Jess M.', venueName: 'Eclipse', night: '2026-12-19', people: 1, inTonight: 1 })
    expect(a.title).toBe('Jess M. is in at Eclipse')
    expect(a.body).toBe('Your first guest through the door tonight.')
    expect(a.url).toBe('/promoter')
    expect(a.threadId).toBe('door-2026-12-19')
  })
  it('counts the night so far', () => {
    const a = checkedInAlert({ guestName: 'Sam T.', venueName: 'Pump', night: '2026-12-19', people: 1, inTonight: 12 })
    expect(a.body).toBe('12 of your guests are through the door tonight.')
  })
  it('says how many came in on one pass on a party night', () => {
    const a = checkedInAlert({ guestName: 'Mia K.', venueName: 'Eclipse', night: '2026-12-19', people: 4, inTonight: 9 })
    expect(a.title).toBe('Mia K. +3 are in at Eclipse')
  })
  it('copes with no venue name', () => {
    expect(checkedInAlert({ guestName: 'Jess M.', venueName: '', night: '2026-12-19', people: 1, inTonight: 2 }).title).toBe('Jess M. is in')
  })
  it('while pay is live, gives the counted figure, or why a pass is not counted', () => {
    const base = { guestName: 'Jess M.', venueName: 'Eclipse', night: '2026-12-19', people: 1, inTonight: 5 }
    expect(checkedInAlert({ ...base, pay: { counted: true, countedTonight: 4 } }).body).toBe('4 counted tonight.')
    expect(checkedInAlert({ ...base, pay: { counted: false, countedTonight: 4, reason: 'gap' } }).body)
      .toBe('Not counted for pay: signed up too close to being scanned in.')
  })
  it('never puts money or a full surname on a lock screen', () => {
    const a = checkedInAlert({ guestName: 'Jess M.', venueName: 'Eclipse', night: '2026-12-19', people: 1, inTonight: 30, pay: { counted: true, countedTonight: 30 } })
    expect(`${a.title} ${a.body}`).not.toMatch(/\$/)
  })
  it('has a one-line reason for the permission sheet', () => {
    expect(PROMOTER_PUSH_REASON.length).toBeGreaterThan(20)
    expect(PROMOTER_PUSH_REASON.endsWith('.')).toBe(true)
  })
})

describe('whether a scan is news', () => {
  it('a fresh check-in is, with the night counted in people', () => {
    const rows = [row(), row({ registrationId: 'r2', guestId: 'g2', people: 3 }), row({ registrationId: 'r3', guestId: 'g3', status: 'registered', checkedInAt: null })]
    const n = doorNews(rows, 'r1', NOW, null)
    expect(n).toMatchObject({ guestName: 'Jess M.', venueName: 'Eclipse', people: 1, inTonight: 4 })
    expect(n?.pay).toBeUndefined()
  })
  it('a pass that is not checked in is not', () => {
    expect(doorNews([row({ status: 'registered', checkedInAt: null })], 'r1', NOW, null)).toBeNull()
    expect(doorNews([row({ status: 'no_show' })], 'r1', NOW, null)).toBeNull()
  })
  it('an unknown pass is not', () => {
    expect(doorNews([row()], 'nope', NOW, null)).toBeNull()
  })
  it('a scan synced long after the fact is not', () => {
    expect(doorNews([row({ checkedInAt: new Date(NOW - FRESH_MS - 1000).toISOString() })], 'r1', NOW, null)).toBeNull()
    expect(doorNews([row({ checkedInAt: new Date(NOW - FRESH_MS + 1000).toISOString() })], 'r1', NOW, null)).not.toBeNull()
  })
  it('other promoters and other nights are left out of the count', () => {
    const rows = [row(), row({ registrationId: 'x', promoterId: 'p2', guestId: 'g9' }), row({ registrationId: 'y', guestId: 'g8', night: '2026-12-18' })]
    expect(doorNews(rows, 'r1', NOW, null)?.inTonight).toBe(1)
  })
  it('while pay is live, counts what pay counts and explains a held pass', () => {
    const late = row({ registrationId: 'r2', guestId: 'g2', registeredAt: new Date(NOW - 5 * 60_000).toISOString() })
    const rows = [row({ checkedInAt: new Date(NOW - 120_000).toISOString() }), late]
    expect(doorNews(rows, 'r1', NOW, DEFAULT_SETTINGS)?.pay).toEqual({ counted: true, countedTonight: 1, reason: undefined })
    expect(doorNews(rows, 'r2', NOW, DEFAULT_SETTINGS)?.pay).toEqual({ counted: false, countedTonight: 1, reason: 'gap' })
  })
})

describe('sending', () => {
  const KEYS = ['APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_BUNDLE_ID', 'APNS_PRIVATE_KEY'] as const
  const saved = Object.fromEntries(KEYS.map(k => [k, process.env[k]]))
  afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k] } })

  it('knows an Apple device token from anything else', () => {
    expect(looksLikeDeviceToken('a'.repeat(64))).toBe(true)
    expect(looksLikeDeviceToken('0123456789ABCDEFabcdef'.repeat(4))).toBe(true)
    expect(looksLikeDeviceToken('')).toBe(false)
    expect(looksLikeDeviceToken('short')).toBe(false)
    expect(looksLikeDeviceToken('z'.repeat(64))).toBe(false)
    expect(looksLikeDeviceToken('a'.repeat(64) + '/../x')).toBe(false)
    expect(looksLikeDeviceToken(42)).toBe(false)
  })

  it('is a no-op that says so until the Apple keys are set', async () => {
    for (const k of KEYS) delete process.env[k]
    expect(pushConfigured()).toBe(false)
    const db: any = { from() { throw new Error('must not touch the database') } }
    expect(await sendToDevices(db, { title: 't', body: 'b', url: '/promoter' }, [{ id: '1', endpoint: 'a'.repeat(64) }]))
      .toEqual({ sent: 0, failed: 0, skipped: 'no_keys' })
    expect(await sendToDevices(db, { title: 't', body: 'b', url: '/promoter' }, [])).toEqual({ sent: 0, failed: 0, skipped: 'no_devices' })
  })

  it('treats a missing device table as "no phones", not an error', async () => {
    const missing: any = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ is: async () => ({ data: null, error: { message: 'relation does not exist' } }) }) }) }) }) }
    expect(await devicesFor(missing, 'p1')).toEqual([])
    const throws: any = { from() { throw new Error('down') } }
    expect(await devicesFor(throws, 'p1')).toEqual([])
  })
})
