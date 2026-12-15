import { describe, expect, it } from 'vitest'
import {
  CONCIERGE_VENUES, GROUP_ORDER, plausibleCode, shareLink, venueButtons, venueLink, venuesIn,
} from './venues'

const venue = (key: string) => CONCIERGE_VENUES.find(v => v.key === key)!

describe('concierge venue links', () => {
  it('carries the code as ?ref on reservations links, using the slugs checked on 15 Dec', () => {
    expect(venueLink(venue('ember-and-ash'), 'table', 'CALILE-SAM'))
      .toBe('https://reservations.lunagroup.com.au/dining/ember-and-ash?ref=CALILE-SAM')
    expect(venueLink(venue('su-casa'), 'table', 'sam42'))
      .toBe('https://reservations.lunagroup.com.au/dining/su-casa?area=rooftop&ref=sam42')
    expect(venueLink(venue('after-dark'), 'booth', 'sam42'))
      .toBe('https://reservations.lunagroup.com.au/bottle-service/eclipse-afterdark?ref=sam42')
    expect(venueLink(venue('after-dark'), 'whatson', 'sam42'))
      .toBe('https://reservations.lunagroup.com.au/on/after-dark?ref=sam42')
    expect(venueLink(venue('juju'), 'whatson', 'sam42')).toBe('https://reservations.lunagroup.com.au/on/juju?ref=sam42')
  })

  it('sends the guest list to this app with the venue and src=concierge', () => {
    expect(venueLink(venue('eclipse'), 'guestlist', 'sam42')).toBe('/p/sam42?v=eclipse&src=concierge')
    expect(venueLink(venue('pump'), 'guestlist', 'sam42')).toBe('/p/sam42?v=pumpnightclub&src=concierge')
    expect(venueLink(venue('mamacita'), 'guestlist', 'sam42')).toBe('/p/sam42?v=mamacitanightclub&src=concierge')
  })

  it('shows only buttons whose page exists (no booth at Pump or Mamacita, no tables at the clubs)', () => {
    expect(venueButtons(venue('pump'), 'x1').map(b => b.label)).toEqual(['Guest list', 'What’s on'])
    expect(venueButtons(venue('mamacita'), 'x1').map(b => b.kind)).not.toContain('booth')
    expect(venueLink(venue('eclipse'), 'table', 'x1')).toBeNull()
    expect(venueLink(venue('ember-and-ash'), 'guestlist', 'x1')).toBeNull()
  })

  it('never uses the 404 slugs', () => {
    const all = CONCIERGE_VENUES.flatMap(v => venueButtons(v, 'x1').map(b => b.href)).join(' ')
    for (const bad of ['/on/ju-ju', '/on/ember-ash', '/on/afterdark', '/bottle-service/pump', '/dining/mamacita']) {
      expect(all).not.toContain(bad)
    }
  })

  it('matches the mock-up: three groups in order, every venue in one', () => {
    expect(GROUP_ORDER.map(g => venuesIn(g).map(v => v.key))).toEqual([
      ['ember-and-ash', 'night-market'],
      ['su-casa', 'eclipse', 'after-dark'],
      ['juju', 'pump', 'mamacita'],
    ])
  })

  it('escapes a code so it cannot break out of the URL', () => {
    expect(venueLink(venue('eclipse'), 'booth', 'a&b=c')).toBe('https://reservations.lunagroup.com.au/bottle-service/eclipse?ref=a%26b%3Dc')
    expect(venueLink(venue('eclipse'), 'guestlist', 'a/b')).toBe('/p/a%2Fb?v=eclipse&src=concierge')
    expect(venueLink(venue('eclipse'), 'booth', '  ')).toBeNull()
  })
})

describe('share link and code', () => {
  it('builds promoter.lunagroup.com.au/concierge/<CODE>', () => {
    expect(shareLink('https://promoter.lunagroup.com.au/', 'CALILE-SAM')).toBe('https://promoter.lunagroup.com.au/concierge/CALILE-SAM')
    expect(shareLink('', 'sam42')).toBe('https://promoter.lunagroup.com.au/concierge/sam42')
  })

  it('accepts a code-shaped value only', () => {
    expect(plausibleCode('sam42')).toBe(true)
    expect(plausibleCode('CALILE-SAM')).toBe(true)
    expect(plausibleCode('')).toBe(false)
    expect(plausibleCode('-x')).toBe(false)
    expect(plausibleCode('a b')).toBe(false)
    expect(plausibleCode('x'.repeat(41))).toBe(false)
    expect(plausibleCode("x'; drop")).toBe(false)
  })
})
