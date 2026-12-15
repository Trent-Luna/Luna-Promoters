import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CARD_FINE_PRINT, CARD_VENUE_LINES, GUEST_DISCLAIMER, GUEST_PERKS } from './copy'
import { CONCIERGE_TERMS } from './terms'
import { AGREEMENTS, ERROR_TEXT, PROPERTY_TYPES } from './signup'
import { BUTTON_LABEL, CONCIERGE_VENUES, GROUP_LABEL } from './venues'

/**
 * Compliance (program.md: "no drink, discount or price wording anywhere";
 * 18+; "guest list is not a guarantee of entry"). Checks every word a guest
 * or a concierge can read on the new screens.
 */
const BANNED = /\b(drinks?|drinking|alcohol|liquor|cocktails?|spirits?|beers?|wines?|shots?|bar tab|discounts?|discounted|prices?|pricing|dollars?|cheap|free entry|half[- ]price)\b|\$\s?\d|\bAUD\b/i

const strings: string[] = [
  ...GUEST_PERKS.flatMap(p => [p.title, p.text]), GUEST_DISCLAIMER, CARD_FINE_PRINT,
  ...CARD_VENUE_LINES.flatMap(l => [l.region, l.venues]),
  ...CONCIERGE_TERMS.flatMap(s => [s.h, ...s.p]),
  ...AGREEMENTS.map(a => a.text), ...Object.values(ERROR_TEXT), ...PROPERTY_TYPES.map(p => p.label),
  ...CONCIERGE_VENUES.flatMap(v => [v.name, v.blurb, v.tag]), ...Object.values(BUTTON_LABEL), ...Object.values(GROUP_LABEL),
]

// The screens themselves, minus code comments (a comment is not copy).
const SCREENS = [
  'src/app/concierge/[code]/page.tsx',
  'src/app/memberships/concierge/page.tsx',
  'src/app/memberships/concierge/signup-form.tsx',
  'src/app/memberships/concierge/terms/page.tsx',
  'src/app/promoter/concierge/dashboard.tsx',
  'src/app/promoter/concierge/client.tsx',
  'src/app/promoter/concierge/card/card-view.tsx',
  'src/app/admin/concierge/view.tsx',
  'src/app/admin/concierge/forms.tsx',
]
function visibleSource(file: string): string {
  const src = readFileSync(path.resolve(__dirname, '../../..', file), 'utf8')
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
    .replace(/\$\{/g, '{') // template literals are code, not a dollar sign
}

describe('concierge copy', () => {
  it('the check itself catches what it is meant to', () => {
    for (const bad of ['Free drink on arrival', '10% discount', 'Booth price list', '$50 credit', 'worth 5 dollars', 'cocktails'])
      expect(bad, bad).toMatch(BANNED)
    for (const ok of ['Welcome dessert', 'Priority table requests', 'no cash value', 'Ju Ju · Pump · Mamacita'])
      expect(ok, ok).not.toMatch(BANNED)
    expect(visibleSource(SCREENS[0]).length).toBeGreaterThan(500)
  })

  it('has no drink, discount, price or dollar wording', () => {
    for (const s of strings) expect(s, s).not.toMatch(BANNED)
  })

  it('has no such wording on any new screen either', () => {
    for (const f of SCREENS) {
      const m = visibleSource(f).match(BANNED)
      expect(m?.[0], `${f}: "${m?.[0]}"`).toBeUndefined()
    }
  })

  it('says 18+ and that the guest list is not a guarantee of entry where guests read it', () => {
    for (const s of [GUEST_DISCLAIMER, CARD_FINE_PRINT]) {
      expect(s).toMatch(/18\+/)
      expect(s).toMatch(/not a guarantee of entry/)
    }
  })

  it('terms cover 18+, no guaranteed entry, discretion and no cash value', () => {
    const all = CONCIERGE_TERMS.flatMap(s => s.p).join(' ')
    expect(all).toMatch(/18 years or older/)
    expect(all).toMatch(/not a guarantee of entry/)
    expect(all).toMatch(/Luna Group’s discretion/)
    expect(all).toMatch(/no cash value/)
    expect(all).toMatch(/never based on what a guest spends/)
  })
})
