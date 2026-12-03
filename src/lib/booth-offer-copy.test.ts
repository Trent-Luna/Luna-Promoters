import { describe, expect, it } from 'vitest'
import {
  BOOTH_OFFER_OCCASION_MESSAGE, boothOfferEmailCopy, boothOfferKind, isBoothOfferOccasion,
} from './booth-offer-copy'

const ALLOWED: [string, 'birthday' | 'hens' | 'bucks'][] = [
  ['Birthday', 'birthday'],
  ['birthday', 'birthday'],
  ['BIRTHDAY', 'birthday'],
  ['21st birthday', 'birthday'],
  ['Happy Birthday', 'birthday'],
  ['Hens party', 'hens'],
  ['hens', 'hens'],
  ['HENS', 'hens'],
  ["hen's night", 'hens'],
  ['hen’s night', 'hens'],
  ['hen party', 'hens'],
  ['hens do', 'hens'],
  ['Bucks party', 'bucks'],
  ['bucks', 'bucks'],
  ["buck's party", 'bucks'],
  ['buck’s party', 'bucks'],
  ['bucks night', 'bucks'],
  ['buck party', 'bucks'],
]

const DENIED = [
  '',
  '   ',
  'engagement',
  'Engagement party',
  'anniversary',
  'graduation',
  'just a night out',
  'henna',
  'bucket list',
]

describe('boothOfferKind', () => {
  it.each(ALLOWED)('%s → %s', (raw, kind) => {
    expect(boothOfferKind(raw)).toBe(kind)
    expect(isBoothOfferOccasion(raw)).toBe(true)
  })
  it.each(DENIED)('refuses %j', (raw) => {
    expect(boothOfferKind(raw)).toBeNull()
    expect(isBoothOfferOccasion(raw)).toBe(false)
  })
  it('refuses null and undefined', () => {
    expect(boothOfferKind(null)).toBeNull()
    expect(boothOfferKind(undefined)).toBeNull()
    expect(isBoothOfferOccasion(null)).toBe(false)
  })
  it('the refusal message is clear', () => {
    expect(BOOTH_OFFER_OCCASION_MESSAGE).toMatch(/birthday, hens and bucks/)
  })
})

describe('boothOfferEmailCopy', () => {
  it('birthday', () => {
    const c = boothOfferEmailCopy({ kind: 'birthday', first: 'Mia', night: 'Saturday 12 December', price: '$200' })
    expect(c.subject).toBe("Happy birthday, Mia: here's our present to you")
    expect(c.headline).toBe("Happy birthday, Mia! Here's our present to you")
    expect(c.lead).toBe("You're on the list for Saturday 12 December. Here's our present to you: a VIP booth for your birthday, for you and the group.")
    expect(c.preheader).toBe("Happy birthday, Mia! Here's our present to you: your VIP booth price is $200.")
    expect(c.footerReason).toBe(' for your birthday')
  })
  it('hens', () => {
    const c = boothOfferEmailCopy({ kind: 'hens', first: 'Mia', night: 'Saturday 12 December', price: '$200' })
    expect(c.subject).toBe("Here's our present to you, Mia: a VIP booth for the hens")
    expect(c.headline).toBe("Here's our present to you, Mia")
    expect(c.lead).toBe('You\'re on the list for Saturday 12 December. Celebrate the hen and the group in a VIP booth of your own.')
    expect(c.preheader).toBe("Here's our present to you, Mia: your VIP booth price is $200.")
  })
  it('bucks', () => {
    const c = boothOfferEmailCopy({ kind: 'bucks', first: 'Mia', night: 'Saturday 12 December', price: '$200' })
    expect(c.subject).toBe("Here's our present to you, Mia: a VIP booth for the bucks")
    expect(c.headline).toBe("Here's our present to you, Mia")
    expect(c.lead).toBe('You\'re on the list for Saturday 12 December. Celebrate the buck and the group in a VIP booth of your own.')
  })
  it('does not imply the booth is free', () => {
    for (const kind of ['birthday', 'hens', 'bucks'] as const) {
      const c = boothOfferEmailCopy({ kind, first: 'Mia', night: 'Saturday 12 December', price: '$200' })
      const all = `${c.subject}\n${c.headline}\n${c.lead}\n${c.preheader}`
      expect(all).not.toMatch(/\bfree\b|complimentary|\bon us\b|discount|\bdeals?\b|special|bottle|bar access|was \$|from \$/i)
      expect(all.toLowerCase()).toContain('present')
    }
  })
})
