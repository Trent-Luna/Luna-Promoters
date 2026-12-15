/**
 * The venues on a concierge's guest page (/concierge/<code>) and the links
 * each one carries. Pure: no Next, no Supabase.
 *
 * Only the buttons that work today (program.md section 5, links checked
 * 15 Dec 2026). A venue gets a button only where the page exists:
 *   Book table  reservations.lunagroup.com.au/dining/<slug>?ref=<code>
 *   VIP booth   reservations.lunagroup.com.au/bottle-service/<slug>?ref=<code>
 *   Guest list  /p/<code>?v=<venue>&src=concierge  (this app)
 *   What's on   reservations.lunagroup.com.au/on/<slug>?ref=<code>
 * Pump and Mamacita have no booth page and Mamacita no dining page (both
 * 404), so neither shows. The slugs differ between pages on purpose: they are
 * the reservations app's own (e.g. /on/after-dark but
 * /bottle-service/eclipse-afterdark). The guest list `v` is the venue's name
 * with the spaces taken out, which /p/<code> matches (src/app/p/[code]/page.tsx).
 */

export const RESERVATIONS_ORIGIN = 'https://reservations.lunagroup.com.au'

export type ButtonKind = 'table' | 'guestlist' | 'booth' | 'whatson'

export interface ConciergeVenue {
  key: string
  name: string
  blurb: string
  /** 'Restaurant' (gold pill) or '18+'. */
  tag: 'Restaurant' | '18+'
  group: 'eat-valley' | 'night-valley' | 'gold-coast'
  /** In the order they show; the first is the primary (gold) button. */
  buttons: ButtonKind[]
  dining?: string
  /** Extra query for the dining page, e.g. Su Casa's rooftop. */
  diningQuery?: Record<string, string>
  booth?: string
  whatsOn?: string
  /** Value for /p/<code>?v=. */
  guestList?: string
}

export const GROUP_LABEL: Record<ConciergeVenue['group'], string> = {
  'eat-valley': 'Eat · Fortitude Valley',
  'night-valley': 'Eat & go out · Fortitude Valley',
  'gold-coast': 'Gold Coast',
}

export const GROUP_ORDER: ConciergeVenue['group'][] = ['eat-valley', 'night-valley', 'gold-coast']

export const CONCIERGE_VENUES: ConciergeVenue[] = [
  { key: 'ember-and-ash', name: 'Ember & Ash', tag: 'Restaurant', group: 'eat-valley',
    blurb: 'Fire-led restaurant with an open-air rooftop.',
    buttons: ['table', 'whatson'], dining: 'ember-and-ash', whatsOn: 'ember-and-ash' },
  { key: 'night-market', name: 'Night Market', tag: 'Restaurant', group: 'eat-valley',
    blurb: 'Modern Asian street food and share plates.',
    buttons: ['table', 'whatson'], dining: 'night-market', whatsOn: 'night-market' },
  { key: 'su-casa', name: 'Su Casa Brisbane', tag: '18+', group: 'night-valley',
    blurb: 'Skyline rooftop, then an R&B nightclub from 9pm.',
    buttons: ['table', 'guestlist', 'booth'], dining: 'su-casa', diningQuery: { area: 'rooftop' },
    booth: 'su-casa', guestList: 'sucasabrisbane' },
  { key: 'eclipse', name: 'Eclipse', tag: '18+', group: 'night-valley',
    blurb: 'Brisbane’s super club on Brunswick St.',
    buttons: ['guestlist', 'booth', 'whatson'], booth: 'eclipse', whatsOn: 'eclipse', guestList: 'eclipse' },
  { key: 'after-dark', name: 'After Dark', tag: '18+', group: 'night-valley',
    blurb: 'The basement room downstairs at Eclipse.',
    buttons: ['guestlist', 'booth', 'whatson'], booth: 'eclipse-afterdark', whatsOn: 'after-dark', guestList: 'eclipseafterdark' },
  { key: 'juju', name: 'Ju Ju · Mermaid Beach', tag: 'Restaurant', group: 'gold-coast',
    blurb: 'Restaurant downstairs, open-air rooftop above.',
    buttons: ['table', 'whatson'], dining: 'juju', whatsOn: 'juju' },
  { key: 'pump', name: 'Pump', tag: '18+', group: 'gold-coast',
    blurb: 'Gold Coast nightclub.',
    buttons: ['guestlist', 'whatson'], whatsOn: 'pump', guestList: 'pumpnightclub' },
  { key: 'mamacita', name: 'Mamacita', tag: '18+', group: 'gold-coast',
    blurb: 'Gold Coast nightclub.',
    buttons: ['guestlist', 'whatson'], whatsOn: 'mamacita', guestList: 'mamacitanightclub' },
]

export const BUTTON_LABEL: Record<ButtonKind, string> = {
  table: 'Book table', guestlist: 'Guest list', booth: 'VIP booth', whatson: 'What’s on',
}

function withQuery(base: string, q: Record<string, string>): string {
  const qs = new URLSearchParams(q).toString()
  return qs ? `${base}?${qs}` : base
}

/**
 * Where one button goes, or null when the venue has no such page (the button
 * is then not shown). The code is always carried: `ref` on reservations,
 * the path plus `src=concierge` on the guest list.
 */
export function venueLink(v: ConciergeVenue, kind: ButtonKind, code: string): string | null {
  const c = code.trim()
  if (!c) return null
  switch (kind) {
    case 'table':
      return v.dining ? withQuery(`${RESERVATIONS_ORIGIN}/dining/${v.dining}`, { ...(v.diningQuery ?? {}), ref: c }) : null
    case 'booth':
      return v.booth ? withQuery(`${RESERVATIONS_ORIGIN}/bottle-service/${v.booth}`, { ref: c }) : null
    case 'whatson':
      return v.whatsOn ? withQuery(`${RESERVATIONS_ORIGIN}/on/${v.whatsOn}`, { ref: c }) : null
    case 'guestlist':
      return v.guestList ? withQuery(`/p/${encodeURIComponent(c)}`, { v: v.guestList, src: 'concierge' }) : null
  }
}

/** A venue's buttons that have somewhere to go, in order. */
export function venueButtons(v: ConciergeVenue, code: string): { kind: ButtonKind; label: string; href: string }[] {
  const out: { kind: ButtonKind; label: string; href: string }[] = []
  for (const kind of v.buttons) {
    const href = venueLink(v, kind, code)
    if (href) out.push({ kind, label: BUTTON_LABEL[kind], href })
  }
  return out
}

/** The venues of one group, in page order. */
export function venuesIn(group: ConciergeVenue['group']): ConciergeVenue[] {
  return CONCIERGE_VENUES.filter(v => v.group === group)
}

/** The public link a concierge shares: promoter.lunagroup.com.au/concierge/<CODE>. */
export function shareLink(site: string, code: string): string {
  const base = (site || 'https://promoter.lunagroup.com.au').replace(/\/+$/, '')
  return `${base}/concierge/${encodeURIComponent(code)}`
}

/** What the guest landing accepts as a code before it looks anything up. */
export function plausibleCode(code: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/.test(code)
}
