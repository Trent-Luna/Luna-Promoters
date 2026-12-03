import { afterEach, describe, expect, it } from 'vitest'
import {
  TRENT_EMAILS, boothOfferDenial, boothOffersEnabled, boothOfferSmsEnabled,
  canSendBoothOffer, canSendBoothOfferSomewhere, isBoothOfferOwner,
} from './booth-offer-access'

const PUMP = 'venue-pump'
const ECLIPSE = 'venue-eclipse'
const trent = { email: 'Trent@LunaGroup.com.au', roles: ['admin'], venueIds: [] }
const otherAdmin = { email: 'ops@lunagroup.com.au', roles: ['admin'], venueIds: [] }
const marketing = { email: 'marketing@lunagroup.com.au', roles: ['admin'], venueIds: [] }
const receptionAdmin = { email: 'reception@lunagroup.com.au', roles: ['admin'], venueIds: [] }
const lawyer = { email: 'cody@becklaw.com.au', roles: ['admin'], venueIds: [] }
const hotmail = { email: 'asolito@hotmail.com', roles: ['admin'], venueIds: [] }
const manager = { email: 'mgr@pump.com', roles: ['venue_manager'], venueIds: [PUMP] }
const reception = { email: 'door@pump.com', roles: ['reception'], venueIds: [PUMP] }
const promoter = { email: 'p@x.com', roles: ['promoter'], venueIds: [] }

afterEach(() => {
  delete process.env.BOOTH_OFFER_OWNER_EMAILS
  delete process.env.BOOTH_OFFERS_ENABLED
  delete process.env.BOOTH_OFFER_SMS_ENABLED
})

describe('canSendBoothOffer', () => {
  it("matches Trent's login, case-insensitively, at any venue", () => {
    expect(TRENT_EMAILS).toEqual(['trent@lunagroup.com.au'])
    expect(isBoothOfferOwner('trent@lunagroup.com.au')).toBe(true)
    expect(isBoothOfferOwner('Trent@LunaGroup.com.au')).toBe(true)
    expect(isBoothOfferOwner('ops@lunagroup.com.au')).toBe(false)
    expect(canSendBoothOffer(trent, PUMP)).toBe(true)
    expect(canSendBoothOffer(trent, ECLIPSE)).toBe(true)
  })
  it('other admins cannot send, including reception, marketing, the lawyer and the hotmail address', () => {
    for (const s of [otherAdmin, marketing, receptionAdmin, lawyer, hotmail]) {
      expect(canSendBoothOffer(s, PUMP), s.email).toBe(false)
      expect(canSendBoothOfferSomewhere(s), s.email).toBe(false)
    }
  })
  it('a manager may at their own venue only', () => {
    expect(canSendBoothOffer(manager, PUMP)).toBe(true)
    expect(canSendBoothOffer(manager, ECLIPSE)).toBe(false)
    expect(canSendBoothOffer(manager, null)).toBe(false)
  })
  it('reception, promoters and signed-out users may not', () => {
    expect(canSendBoothOffer(reception, PUMP)).toBe(false)
    expect(canSendBoothOffer(promoter, PUMP)).toBe(false)
    expect(canSendBoothOffer(null, PUMP)).toBe(false)
  })
  it('an extra owner email in BOOTH_OFFER_OWNER_EMAILS may send, and managers are unaffected', () => {
    process.env.BOOTH_OFFER_OWNER_EMAILS = ' ops@lunagroup.com.au '
    expect(canSendBoothOffer(otherAdmin, ECLIPSE)).toBe(true)
    expect(canSendBoothOffer(manager, PUMP)).toBe(true)
    expect(canSendBoothOffer(manager, ECLIPSE)).toBe(false)
  })
  it('an admin who also manages a venue may send only for that venue', () => {
    const both = { email: 'ops@lunagroup.com.au', roles: ['admin', 'venue_manager'], venueIds: [PUMP] }
    expect(canSendBoothOffer(both, PUMP)).toBe(true)
    expect(canSendBoothOffer(both, ECLIPSE)).toBe(false)
  })
})

describe('page-level and messages', () => {
  it('canSendBoothOfferSomewhere', () => {
    expect(canSendBoothOfferSomewhere(trent)).toBe(true)
    expect(canSendBoothOfferSomewhere(manager)).toBe(true)
    expect(canSendBoothOfferSomewhere({ ...manager, venueIds: [] })).toBe(false)
    expect(canSendBoothOfferSomewhere(reception)).toBe(false)
    expect(canSendBoothOfferSomewhere(otherAdmin)).toBe(false)
  })
  it('says why not', () => {
    expect(boothOfferDenial(trent, PUMP)).toBeNull()
    expect(boothOfferDenial(manager, ECLIPSE)).toMatch(/venues you manage/)
    expect(boothOfferDenial(reception, PUMP)).toMatch(/Only Trent and venue managers/)
    expect(boothOfferDenial(otherAdmin, PUMP)).toMatch(/Only Trent and venue managers/)
    expect(boothOfferDenial(null, PUMP)).toMatch(/Sign in/)
  })
  it('the switches are on only at exactly "1"', () => {
    expect(boothOffersEnabled()).toBe(false)
    process.env.BOOTH_OFFERS_ENABLED = '1'
    expect(boothOffersEnabled()).toBe(true)
    expect(boothOfferSmsEnabled()).toBe(false)
    process.env.BOOTH_OFFER_SMS_ENABLED = '1'
    expect(boothOfferSmsEnabled()).toBe(true)
  })
})
