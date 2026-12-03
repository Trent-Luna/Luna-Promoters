import { afterEach, describe, expect, it } from 'vitest'
import {
  adminAllowList, boothOfferDenial, boothOffersEnabled, boothOfferSmsEnabled, canSendBoothOffer, canSendBoothOfferSomewhere,
} from './booth-offer-access'

const PUMP = 'venue-pump'
const ECLIPSE = 'venue-eclipse'
const admin = { email: 'Trent@LunaGroup.com.au', roles: ['admin'], venueIds: [] }
const otherAdmin = { email: 'ops@lunagroup.com.au', roles: ['admin'], venueIds: [] }
const manager = { email: 'mgr@pump.com', roles: ['venue_manager'], venueIds: [PUMP] }
const reception = { email: 'door@pump.com', roles: ['reception'], venueIds: [PUMP] }
const promoter = { email: 'p@x.com', roles: ['promoter'], venueIds: [] }

afterEach(() => {
  delete process.env.BOOTH_OFFER_ADMIN_EMAILS
  delete process.env.BOOTH_OFFERS_ENABLED
  delete process.env.BOOTH_OFFER_SMS_ENABLED
})

describe('canSendBoothOffer', () => {
  it('admins may, at any venue', () => {
    expect(canSendBoothOffer(admin, PUMP)).toBe(true)
    expect(canSendBoothOffer(admin, ECLIPSE)).toBe(true)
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
    expect(canSendBoothOffer(undefined, PUMP)).toBe(false)
  })
  it('the admin allow-list narrows admins, case-insensitively, and leaves managers alone', () => {
    process.env.BOOTH_OFFER_ADMIN_EMAILS = ' trent@lunagroup.com.au , someone@else.com '
    expect(adminAllowList()).toEqual(['trent@lunagroup.com.au', 'someone@else.com'])
    expect(canSendBoothOffer(admin, PUMP)).toBe(true)
    expect(canSendBoothOffer(otherAdmin, PUMP)).toBe(false)
    expect(canSendBoothOffer(manager, PUMP)).toBe(true)
    expect(canSendBoothOffer(manager, ECLIPSE)).toBe(false)
  })
  it('an admin off the list who also manages a venue may send for that venue', () => {
    process.env.BOOTH_OFFER_ADMIN_EMAILS = 'trent@lunagroup.com.au'
    const both = { email: 'ops@lunagroup.com.au', roles: ['admin', 'venue_manager'], venueIds: [PUMP] }
    expect(canSendBoothOffer(both, PUMP)).toBe(true)
    expect(canSendBoothOffer(both, ECLIPSE)).toBe(false)
  })
  it('an empty allow-list means every admin', () => {
    process.env.BOOTH_OFFER_ADMIN_EMAILS = ' , '
    expect(adminAllowList()).toBeNull()
    expect(canSendBoothOffer(otherAdmin, PUMP)).toBe(true)
  })
})

describe('page-level and messages', () => {
  it('canSendBoothOfferSomewhere', () => {
    expect(canSendBoothOfferSomewhere(admin)).toBe(true)
    expect(canSendBoothOfferSomewhere(manager)).toBe(true)
    expect(canSendBoothOfferSomewhere({ ...manager, venueIds: [] })).toBe(false)
    expect(canSendBoothOfferSomewhere(reception)).toBe(false)
    expect(canSendBoothOfferSomewhere(null)).toBe(false)
    process.env.BOOTH_OFFER_ADMIN_EMAILS = 'trent@lunagroup.com.au'
    expect(canSendBoothOfferSomewhere(otherAdmin)).toBe(false)
  })
  it('says why not', () => {
    expect(boothOfferDenial(admin, PUMP)).toBeNull()
    expect(boothOfferDenial(manager, ECLIPSE)).toMatch(/venues you manage/)
    expect(boothOfferDenial(reception, PUMP)).toMatch(/Only venue managers/)
    expect(boothOfferDenial(null, PUMP)).toMatch(/Sign in/)
    process.env.BOOTH_OFFER_ADMIN_EMAILS = 'trent@lunagroup.com.au'
    expect(boothOfferDenial(otherAdmin, PUMP)).toMatch(/named admins/)
  })
  it('the switches are on only at exactly "1"', () => {
    expect(boothOffersEnabled()).toBe(false)
    process.env.BOOTH_OFFERS_ENABLED = 'true'
    expect(boothOffersEnabled()).toBe(false)
    process.env.BOOTH_OFFERS_ENABLED = '1'
    expect(boothOffersEnabled()).toBe(true)
    expect(boothOfferSmsEnabled()).toBe(false)
    process.env.BOOTH_OFFER_SMS_ENABLED = '1'
    expect(boothOfferSmsEnabled()).toBe(true)
  })
})
