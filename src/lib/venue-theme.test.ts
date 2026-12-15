import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { whatsOnUrl } from './venue-theme'

// Trent, 15 Dec 2026: What's On on the Share page "doesnt go to the whats on
// pages in our instagram links". Each club's own page is on Reservations,
// /on/<key> (luna-bookings-app1 src/lib/venue-on.ts), and is in its bio.

describe("each club's What's On page", () => {
  it('is the page in its Instagram bio, on Reservations', () => {
    expect(whatsOnUrl('eclipse')).toBe('https://reservations.lunagroup.com.au/on/eclipse')
    expect(whatsOnUrl('eclipse-afterdark')).toBe('https://reservations.lunagroup.com.au/on/after-dark')
    expect(whatsOnUrl('pump-nightclub')).toBe('https://reservations.lunagroup.com.au/on/pump')
    expect(whatsOnUrl('mamacita-nightclub')).toBe('https://reservations.lunagroup.com.au/on/mamacita')
    expect(whatsOnUrl('su-casa-brisbane')).toBe('https://reservations.lunagroup.com.au/on/su-casa')
  })
  it('is nothing for a venue without one', () => {
    expect(whatsOnUrl('silk')).toBeNull()
    expect(whatsOnUrl(null)).toBeNull()
    expect(whatsOnUrl(undefined)).toBeNull()
    expect(whatsOnUrl('')).toBeNull()
  })
  it("is what the Share page opens, not the old in-app posts page", () => {
    const share = fs.readFileSync(path.resolve(__dirname, '../app/promoter/share/page.tsx'), 'utf8')
    expect(share).toMatch(/whatsOnUrl\(ven\.slug\)/)
    expect(share).not.toMatch(/href="\/promoter\/whats-on"/)
  })
})
