import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isIos, posterAllowed, posterFileName, promoCaption } from './promo'

const week = { featured: [{ venue: 'eclipse', title: 'Summer Sessions', subtitle: null, date: '2026-12-27', until: null, when: 'Sat 27 Dec', image: 'https://cdn.example.com/summer.jpg', tag: null }], entries: [] }

describe('the caption', () => {
  it('says what, where, when and the promoter\'s own link', () => {
    expect(promoCaption({ title: 'Summer Sessions', club: 'Eclipse', when: 'Sat 27 Dec', link: 'https://x/p/yourname?v=eclipse&d=2026-12-27' }))
      .toBe('Summer Sessions at Eclipse, Sat 27 Dec. Get on my guest list: https://x/p/yourname?v=eclipse&d=2026-12-27')
  })
  it('never mentions drinks, prices or specials (Queensland rules)', () => {
    const c = promoCaption({ title: 'Night', club: 'Pump', when: '', link: 'https://x' })
    expect(c).not.toMatch(/drink|free|\$|special|discount/i)
  })
})

describe('the poster route', () => {
  it('passes on only a poster in this week\'s feed', () => {
    expect(posterAllowed('https://cdn.example.com/summer.jpg', week)).toBe(true)
    expect(posterAllowed('https://cdn.example.com/other.jpg', week)).toBe(false)
    expect(posterAllowed('http://cdn.example.com/summer.jpg', week)).toBe(false)
    expect(posterAllowed('https://cdn.example.com/summer.jpg', null)).toBe(false)
  })
  it('names the file after the event', () => {
    expect(posterFileName('Summer Sessions!', 'Eclipse', 'image/png')).toBe('summer-sessions-eclipse.png')
    expect(posterFileName('', '', 'image/jpeg')).toBe('poster.jpg')
  })
  it('is signed-in promoters and admins only, and checks the feed before fetching', () => {
    const r = fs.readFileSync(path.resolve(__dirname, '../app/api/promo/poster/route.ts'), 'utf8')
    expect(r).toMatch(/if \(!s \|\| !hasRole\(s, 'promoter', 'admin'\)\) return/)
    expect(r.indexOf('posterAllowed(')).toBeLessThan(r.indexOf('await fetch(src'))
    expect(r).toMatch(/redirect: 'error'/)
  })
})

describe('saving a poster', () => {
  it('knows an iPhone and an iPad from a Mac and an Android', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) LunaPromotersApp/1', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 16; Pixel 10)', 5)).toBe(false)
  })
  it('the iPhone app may add to Photos: Save Image ends the app without this', () => {
    expect(fs.readFileSync(path.resolve(__dirname, '../../scripts/ios-prepare.sh'), 'utf8')).toContain('NSPhotoLibraryAddUsageDescription')
  })
})
