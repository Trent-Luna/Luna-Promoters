/**
 * The promoter app's What's On tab: this week at the clubs, from the same
 * feed the Luna VIP app's "This week" reads (Reservations,
 * /api/on/this-week), and each night with the promoter's own link for it.
 *
 * Trent, 15 Dec 2026: "is there a better way get teh whats on pages maybe as
 * a seperate tab like the luna vip as a seperate tab?"
 *
 * Pure: whats-on-load.ts fetches, this only checks and shapes. The feed is
 * another app's, so nothing in it is trusted: a malformed item is dropped,
 * an image must be https, and the only links drawn are ones built here (the
 * club's page, and the promoter's own guest list link), never the feed's.
 */
import { RESERVATIONS, themeFor } from './venue-theme'

export interface WeekFeature {
  venue: string
  title: string
  subtitle: string | null
  date: string
  until: string | null
  when: string
  image: string | null
  tag: string | null
}

export interface WeekEntry {
  venue: string
  date: string
  title: string
  time: string
}

export interface Week {
  featured: WeekFeature[]
  entries: WeekEntry[]
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const str = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null)
const https = (x: unknown): string | null => {
  const s = str(x)
  return s && /^https:\/\//i.test(s) ? s : null
}

/** The feed's answer, or null when it isn't one. Items that don't make sense are left out. */
export function parseWeek(json: unknown): Week | null {
  if (!json || typeof json !== 'object') return null
  const j = json as { featured?: unknown; entries?: unknown }
  if (!Array.isArray(j.featured) || !Array.isArray(j.entries)) return null
  const featured: WeekFeature[] = []
  for (const f of j.featured as Record<string, unknown>[]) {
    const venue = str(f?.venue), title = str(f?.title), date = str(f?.date)
    if (!venue || !title || !date || !DATE.test(date)) continue
    const until = str(f.until)
    featured.push({
      venue, title, date,
      subtitle: str(f.subtitle),
      until: until && DATE.test(until) ? until : null,
      when: str(f.when) ?? '',
      image: https(f.image),
      tag: str(f.tag),
    })
  }
  const entries: WeekEntry[] = []
  for (const e of j.entries as Record<string, unknown>[]) {
    const venue = str(e?.venue), title = str(e?.title), date = str(e?.date)
    if (!venue || !title || !date || !DATE.test(date)) continue
    entries.push({ venue, title, date, time: str(e.time) ?? '' })
  }
  return { featured, entries }
}

/**
 * What a promoter's link says to lock it to one club (`?v=`). The guest list
 * page (src/app/p/[code]/page.tsx) matches `v` on the venue's id or on its
 * name, lower case with the spaces taken out, never on its slug: so
 * "Eclipse AfterDark" is "eclipseafterdark", and "eclipse-afterdark" locks
 * nothing. Kept the same as that matcher.
 */
export function clubParam(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '')
}

/** The promoter's own link, locked to one club and one night. */
export function nightLink(site: string, code: string, clubName: string, date: string): string {
  return `${site}/p/${code}?v=${encodeURIComponent(clubParam(clubName))}&d=${date}`
}

/** A club the promoter app knows (venues.name, venues.slug) and its What's On page. */
export interface Club {
  name: string
  slug: string
  /** Its key in the feed and on Reservations: /on/<key>. */
  key: string
  page: string
}

/** The promoter app's clubs that have a What's On page, in the order given. */
export function clubsWithPages(venues: { name: string; slug: string }[]): Club[] {
  const out: Club[] = []
  for (const v of venues) {
    const t = themeFor(v.slug)
    if (t) out.push({ name: v.name, slug: v.slug, key: t.onKey, page: `${RESERVATIONS}/on/${t.onKey}` })
  }
  return out
}

export interface ClubNight {
  club: Club
  /** What's on that night at that club, as the club's page lists it. */
  titles: string[]
  /** The first time given, "9pm–3am", or "". */
  time: string
}

export interface PromoterWeek {
  /** Posters still to come at these clubs, soonest first. */
  featured: (WeekFeature & { club: Club })[]
  /** Tonight and the six nights after, each with the clubs that have something on. */
  nights: { date: string; clubs: ClubNight[] }[]
}

function addDays(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

/** The week at these clubs only, from `today` (Brisbane's night) on. */
export function promoterWeek(week: Week, clubs: Club[], today: string): PromoterWeek {
  const byKey = new Map(clubs.map(c => [c.key, c]))
  const order = new Map(clubs.map((c, i) => [c.key, i]))
  const last = addDays(today, 6)

  const featured = week.featured
    .filter(f => byKey.has(f.venue) && (f.until ?? f.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || (order.get(a.venue)! - order.get(b.venue)!))
    .map(f => ({ ...f, club: byKey.get(f.venue)! }))

  const nights = new Map<string, Map<string, ClubNight>>()
  for (const e of week.entries) {
    const club = byKey.get(e.venue)
    if (!club || e.date < today || e.date > last) continue
    let night = nights.get(e.date)
    if (!night) { night = new Map(); nights.set(e.date, night) }
    const cn = night.get(club.key)
    if (!cn) night.set(club.key, { club, titles: [e.title], time: e.time })
    else {
      if (!cn.titles.includes(e.title)) cn.titles.push(e.title)
      if (!cn.time && e.time) cn.time = e.time
    }
  }

  return {
    featured,
    nights: [...nights.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, m]) => ({ date, clubs: [...m.values()].sort((a, b) => order.get(a.club.key)! - order.get(b.club.key)!) })),
  }
}
