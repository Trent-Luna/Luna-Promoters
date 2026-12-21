import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { clubParam, clubsWithPages, nightLink, parseWeek, promoterWeek, type Week } from './whats-on'

// The What's On tab. Trent, 15 Dec 2026: "is there a better way get teh whats
// on pages maybe as a seperate tab like the luna vip as a seperate tab?" The
// week comes from the feed the VIP app's "This week" reads; these items are
// shaped like the live answer on that day.

const VENUES = [
  { name: 'Eclipse', slug: 'eclipse' },
  { name: 'Eclipse AfterDark', slug: 'eclipse-afterdark' },
  { name: 'Mamacita Nightclub', slug: 'mamacita-nightclub' },
  { name: 'Pump Nightclub', slug: 'pump-nightclub' },
  { name: 'Su Casa Brisbane', slug: 'su-casa-brisbane' },
  { name: 'Silk', slug: 'silk' },
]
const clubs = clubsWithPages(VENUES)
const TODAY = '2026-12-15'

const FEED = {
  v: 1, today: TODAY, until: '2026-12-21', partial: false,
  featured: [
    { venue: 'eclipse', title: 'Bonka', subtitle: 'with Melissa Grace and friends', date: '2026-12-19', until: null, when: 'Sat 19 Dec · 9pm–3am',
      image: 'https://reservations.lunagroup.com.au/_next/image?url=x&w=640&q=75', tag: null, action: { label: 'Get tickets', url: 'https://megatix.com.au/x' } },
    { venue: 'after-dark', title: 'Afrobeats Cruise Events', subtitle: null, date: '2026-12-18', until: null, when: 'Fri 18 Dec', image: null, tag: 'Coming up' },
    { venue: 'juju', title: 'Christmas Eve Buffet Lunch', date: '2026-12-24', when: 'Thu 24 Dec', image: null },
    { venue: 'pump', title: 'Red Dresses & Red Flags — NYE at Pump', date: '2026-12-31', when: 'Thu 31 Dec · Doors 9pm', image: 'javascript:alert(1)', tag: 'Tickets on sale' },
    { venue: 'eclipse', title: 'Last week', date: '2026-12-12', when: 'Sat 12 Dec' },
  ],
  entries: [
    { venue: 'su-casa', date: '2026-12-16', title: 'Close Friends', time: '8pm–3am' },
    { venue: 'juju', date: '2026-12-16', title: 'Midweek Melodies', time: '6pm–9pm' },
    { venue: 'eclipse', date: '2026-12-18', title: 'Eclipse Fridays', time: '9pm–3am' },
    { venue: 'mamacita', date: '2026-12-18', title: 'AQUA', time: '10pm–3am' },
    { venue: 'after-dark', date: '2026-12-18', title: 'Afrobeats Cruise Events', time: '' },
    { venue: 'eclipse', date: '2026-12-19', title: 'Eclipse presents Bonka & Friends', time: '' },
    { venue: 'eclipse', date: '2026-12-19', title: 'Eclipse Saturdays', time: '9pm–3am' },
    { venue: 'eclipse', date: '2026-12-19', title: 'Eclipse Saturdays', time: '9pm–3am' },
    { venue: 'pump', date: '2026-12-19', title: 'Saturday nights', time: '' },
    { venue: 'su-casa', date: '2026-12-22', title: 'Next week', time: '9pm–3am' },
    { venue: 'eclipse', date: '2026-12-14', title: 'Yesterday', time: '' },
  ],
}

describe('reading the feed', () => {
  it('is nothing when the answer is not a week', () => {
    for (const junk of [null, undefined, 'oops', 42, [], {}, { featured: [] }, { featured: {}, entries: [] }]) {
      expect(parseWeek(junk), JSON.stringify(junk)).toBeNull()
    }
  })
  it('leaves out an item that makes no sense, and keeps the rest', () => {
    const w = parseWeek({
      featured: [null, { venue: 'eclipse' }, { venue: 'eclipse', title: 'Ok', date: 'Saturday' }, { venue: 'eclipse', title: 'Ok', date: '2026-12-19' }],
      entries: ['x', { venue: 'pump', title: 'Saturday nights', date: '2026-12-19', time: 7 }],
    })!
    expect(w.featured.map(f => f.title)).toEqual(['Ok'])
    expect(w.entries).toEqual([{ venue: 'pump', title: 'Saturday nights', date: '2026-12-19', time: '' }])
  })
  it('only shows https artwork', () => {
    const w = parseWeek(FEED)!
    expect(w.featured.find(f => f.venue === 'eclipse' && f.title === 'Bonka')!.image).toMatch(/^https:\/\//)
    expect(w.featured.find(f => f.venue === 'pump')!.image).toBeNull()
  })
  it('keeps none of the feed\'s own links', () => {
    expect(JSON.stringify(parseWeek(FEED))).not.toMatch(/megatix|utm_source/)
  })
})

describe('the clubs', () => {
  it('are the promoter app\'s clubs that have a What\'s On page, the one in each Instagram bio', () => {
    expect(clubs.map(c => [c.name, c.page])).toEqual([
      ['Eclipse', 'https://reservations.lunagroup.com.au/on/eclipse'],
      ['Eclipse AfterDark', 'https://reservations.lunagroup.com.au/on/after-dark'],
      ['Mamacita Nightclub', 'https://reservations.lunagroup.com.au/on/mamacita'],
      ['Pump Nightclub', 'https://reservations.lunagroup.com.au/on/pump'],
      ['Su Casa Brisbane', 'https://reservations.lunagroup.com.au/on/su-casa'],
    ])
  })
})

describe("a promoter's link for one club and one night", () => {
  it('names the club the way the guest list page matches it', () => {
    expect(VENUES.slice(0, 5).map(v => clubParam(v.name))).toEqual(['eclipse', 'eclipseafterdark', 'mamacitanightclub', 'pumpnightclub', 'sucasabrisbane'])
    // The page's own matcher, in src/app/p/[code]/page.tsx: by name, spaces out.
    const page = fs.readFileSync(path.resolve(__dirname, '../app/p/[code]/page.tsx'), 'utf8')
    expect(page).toContain("const wanted = (v ?? '').trim().toLowerCase().replace(/\\s+/g, '')")
    expect(page).toContain("x.name.toLowerCase().replace(/\\s+/g, '') === wanted")
    const wanted = (v: string) => v.trim().toLowerCase().replace(/\s+/g, '')
    for (const ven of VENUES) expect(ven.name.toLowerCase().replace(/\s+/g, '')).toBe(wanted(clubParam(ven.name)))
  })
  it('locks the club and the night', () => {
    expect(nightLink('https://promoter.lunagroup.com.au', 'mia42', 'Eclipse AfterDark', '2026-12-18'))
      .toBe('https://promoter.lunagroup.com.au/p/mia42?v=eclipseafterdark&d=2026-12-18')
  })
  it("Share's one-club links use it too, not the slug, which locked nothing but Eclipse", () => {
    const share = fs.readFileSync(path.resolve(__dirname, '../app/promoter/share/page.tsx'), 'utf8')
    expect(share).toMatch(/\?v=\$\{encodeURIComponent\(clubParam\(ven\.name\)\)\}/)
    expect(share).not.toMatch(/\?v=\$\{ven\.slug\}/)
  })
})

describe('the week at the clubs', () => {
  const w = promoterWeek(parseWeek(FEED) as Week, clubs, TODAY)

  it('posters still to come at the clubs, soonest first', () => {
    expect(w.featured.map(f => `${f.date} ${f.club.name}: ${f.title}`)).toEqual([
      '2026-12-18 Eclipse AfterDark: Afrobeats Cruise Events',
      '2026-12-19 Eclipse: Bonka',
      '2026-12-31 Pump Nightclub: Red Dresses & Red Flags — NYE at Pump',
    ])
  })

  it('tonight and the six nights after, each club once a night, in club order', () => {
    expect(w.nights.map(n => [n.date, n.clubs.map(c => c.club.name)])).toEqual([
      ['2026-12-16', ['Su Casa Brisbane']],
      ['2026-12-18', ['Eclipse', 'Eclipse AfterDark', 'Mamacita Nightclub']],
      ['2026-12-19', ['Eclipse', 'Pump Nightclub']],
    ])
  })

  it("a club's night lists each thing on once, with the first time given", () => {
    const sat = w.nights.find(n => n.date === '2026-12-19')!.clubs.find(c => c.club.key === 'eclipse')!
    expect(sat.titles).toEqual(['Eclipse presents Bonka & Friends', 'Eclipse Saturdays'])
    expect(sat.time).toBe('9pm–3am')
  })

  it('a poster that runs over several nights stays until its last', () => {
    const long = promoterWeek({ featured: [{ venue: 'eclipse', title: 'Summer series', subtitle: null, date: '2026-12-01', until: '2026-12-31', when: '', image: null, tag: null }], entries: [] }, clubs, TODAY)
    expect(long.featured).toHaveLength(1)
  })
})

describe('the tab', () => {
  it('sits in the bar beside Share', () => {
    const bar = fs.readFileSync(path.resolve(__dirname, '../app/promoter/tab-bar.tsx'), 'utf8')
    expect(bar).toMatch(/\{ href: '\/promoter\/whats-on', label: "What's On", icon: 'whatson' \},\s+\{ href: '\/promoter\/share'/)
    expect(bar).toMatch(/grid-cols-7/) // and Chat after Share (Trent, 21 Dec 2026)
  })
})
