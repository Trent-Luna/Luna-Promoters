import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  OFFER_BODY_MAX, OFFER_TITLE_MAX, audienceLabel, chunk, cleanOfferText, offerReach, offerShowUntil, offerUrl, parseAudience,
  pickOfferPeople, sentNote, type OfferPerson,
} from './offers-logic'

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

const person = (o: Partial<OfferPerson> & { id: string }): OfferPerson => ({
  name: o.id, code: o.id, tier: 'bronze', staff: false, venues: [], login: true, offersOn: false, phones: 0, ...o,
})
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const PEOPLE: OfferPerson[] = [
  person({ id: A, tier: 'silver', venues: ['Eclipse'], offersOn: true, phones: 2 }),
  person({ id: B, tier: 'gold', venues: ['Pump Nightclub'], offersOn: false, phones: 1 }),
  person({ id: C, tier: 'bronze', staff: true, venues: ['Eclipse'], offersOn: true, phones: 1 }),
  person({ id: 'no-login', login: false, offersOn: true, phones: 1 }),
]

describe('offers from Luna: the words', () => {
  it('keeps a title and a message to one clean line, inside what a lock screen shows', () => {
    expect(cleanOfferText('  Double  heads\n tonight ', OFFER_TITLE_MAX)).toBe('Double heads tonight')
    expect(cleanOfferText('', OFFER_TITLE_MAX)).toBeNull()
    expect(cleanOfferText('   ', OFFER_TITLE_MAX)).toBeNull()
    expect(cleanOfferText('x'.repeat(OFFER_TITLE_MAX + 1), OFFER_TITLE_MAX)).toBeNull()
    expect(cleanOfferText('x'.repeat(OFFER_BODY_MAX), OFFER_BODY_MAX)).toHaveLength(OFFER_BODY_MAX)
    expect(cleanOfferText(42, OFFER_TITLE_MAX)).toBeNull()
  })

  it('a pressed notification only ever opens one of the promoter tabs', () => {
    expect(offerUrl('earnings')).toBe('/promoter/earnings')
    expect(offerUrl('https://example.com')).toBe('/promoter')
    expect(offerUrl(undefined)).toBe('/promoter')
  })
})

describe('offers from Luna: who it goes to', () => {
  it('reads the audience the form posts, and refuses one that names nobody', () => {
    expect(parseAudience('{"kind":"all"}')).toEqual({ kind: 'all', staff: false })
    expect(parseAudience({ kind: 'tier', tiers: ['gold', 'nonsense'] })).toEqual({ kind: 'tier', tiers: ['gold'] })
    expect(parseAudience({ kind: 'tier', tiers: [] })).toBeNull()
    expect(parseAudience({ kind: 'venue', venues: ['Eclipse', 'Eclipse', ' '] })).toEqual({ kind: 'venue', venues: ['Eclipse'] })
    expect(parseAudience({ kind: 'picked', ids: [A, 'not-an-id'] })).toEqual({ kind: 'picked', ids: [A] })
    expect(parseAudience({ kind: 'picked', ids: [] })).toBeNull()
    expect(parseAudience('not json')).toBeNull()
    expect(parseAudience({ kind: 'everybody' })).toBeNull()
  })

  it('never addresses a promoter who has no login', () => {
    for (const a of [{ kind: 'all', staff: true }, { kind: 'picked', ids: ['no-login', A] }] as const) {
      expect(pickOfferPeople(PEOPLE, a as any).map(p => p.id)).not.toContain('no-login')
    }
  })

  it('everyone leaves staff links out unless they are asked for', () => {
    expect(pickOfferPeople(PEOPLE, { kind: 'all', staff: false }).map(p => p.id)).toEqual([A, B])
    expect(pickOfferPeople(PEOPLE, { kind: 'all', staff: true }).map(p => p.id)).toEqual([A, B, C])
  })

  it('picks by tier, by club and by name', () => {
    expect(pickOfferPeople(PEOPLE, { kind: 'tier', tiers: ['gold'] }).map(p => p.id)).toEqual([B])
    expect(pickOfferPeople(PEOPLE, { kind: 'venue', venues: ['Eclipse'] }).map(p => p.id)).toEqual([A, C])
    expect(pickOfferPeople(PEOPLE, { kind: 'picked', ids: [B] }).map(p => p.id)).toEqual([B])
  })

  it('only counts the phones of somebody who has switched offers on', () => {
    // B has a phone but has not opted in: on the Tonight tab, never notified.
    expect(offerReach(pickOfferPeople(PEOPLE, { kind: 'all', staff: false }))).toEqual({ promoters: 2, offersOn: 1, phones: 2 })
    expect(offerReach([])).toEqual({ promoters: 0, offersOn: 0, phones: 0 })
  })

  it('names the audience for the history', () => {
    expect(audienceLabel({ kind: 'all', staff: false })).toBe('Everyone')
    expect(audienceLabel({ kind: 'tier', tiers: ['silver', 'gold'] })).toBe('Silver and Gold')
    expect(audienceLabel({ kind: 'venue', venues: ['Eclipse'] })).toBe('Promoters at Eclipse')
    expect(audienceLabel({ kind: 'picked', ids: [A, B] })).toBe('2 picked')
  })
})

describe('offers from Luna: sending', () => {
  it('comes off the Tonight tab after the days chosen, three when unsure', () => {
    const now = new Date('2026-12-19T00:00:00Z')
    expect(offerShowUntil(now, 1)).toBe('2026-12-20T00:00:00.000Z')
    expect(offerShowUntil(now, '7')).toBe('2026-12-26T00:00:00.000Z')
    expect(offerShowUntil(now, 99)).toBe('2026-12-22T00:00:00.000Z')
  })

  it('splits a long list so Apple is sent a couple of hundred at a time', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 2)).toEqual([])
  })

  it('says plainly what happened, and never claims a phone was reached without the key', () => {
    expect(sentNote({ test: false, promoters: 40, phonesSent: 12, phonesFailed: 0, keys: true })).toBe('It is on the Tonight tab of 40 promoters. 12 phones were notified.')
    expect(sentNote({ test: false, promoters: 1, phonesSent: 1, phonesFailed: 2, keys: true })).toBe('It is on the Tonight tab of 1 promoter. 1 phone was notified, and 2 could not be reached.')
    expect(sentNote({ test: true, promoters: 1, phonesSent: 0, phonesFailed: 0, keys: false })).toContain('No phone was notified')
  })
})

describe('offers from Luna: the guard rails', () => {
  const sql = read('supabase/migrations/0067_promoter_offers.sql')

  it('every new table has row level security on and is out of the browser\'s reach', () => {
    for (const t of ['promoter_offer_prefs', 'promoter_messages', 'promoter_message_recipients']) {
      expect(sql).toContain(`create table if not exists public.${t}`)
      expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`))
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${t}\\s+from anon, authenticated`))
    }
    expect(sql).not.toMatch(/create policy/i)
  })

  it('offers start switched off, and the migration adds tables only', () => {
    expect(sql).toMatch(/offers_on\s+boolean not null default false/)
    expect(sql).not.toMatch(/alter table public\.(promoters|guest_registrations|check_ins|events|guests|promoter_push_devices)\b/)
    expect(sql).not.toMatch(/drop table|truncate|delete from|create (or replace )?trigger/i)
  })

  it('every admin action checks for an admin before it touches the service client', () => {
    const src = read('src/app/admin/notifications/actions.ts')
    const actions = src.split(/\nexport async function /).slice(1)
    expect(actions.length).toBeGreaterThanOrEqual(1)
    for (const a of actions) expect(a.slice(0, 220)).toContain('await admin()')
    expect(src.match(/createServiceClient\(\)/g)?.length).toBe(1)
  })

  it('a promoter can only ever switch their own offers, and the sender never trusts a list from the page', () => {
    const mine = read('src/app/promoter/offers-actions.ts')
    expect(mine).not.toMatch(/formData\.get\('promoter/)
    expect(mine).toContain('s.promoterId')
    const send = read('src/lib/push/offers.ts')
    // Phones are only ever read for promoters with offers switched on.
    expect(send).toContain('.filter(p => p.offersOn)')
  })
})
