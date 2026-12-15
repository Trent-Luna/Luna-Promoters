import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_SETTINGS, classifyNight, type FeedRow } from './logic'
import { pastNight } from './past-night'

// Guests > Past nights: tap a night, see who was scanned in. Trent, 15 Dec
// 2026: "on the past nights, is it hard to click the night and see who
// scanned in?"

const S = DEFAULT_SETTINGS
const TODAY = '2026-12-15'

let seq = 0
/** A guest on the promoter's list for a night, scanned in at `inAt` (UTC clock on that date) or not at all. */
function row(night: string, inAt: string | null, o: Partial<FeedRow> = {}): FeedRow {
  seq++
  return {
    registrationId: `r${String(seq).padStart(5, '0')}`, promoterId: 'p1', guestId: `g${seq}`, guestName: `Guest ${seq}`, venueName: 'Eclipse',
    night, registeredAt: `${night}T02:00:00Z`, // midday Brisbane
    status: inAt ? 'checked_in' : 'registered',
    checkedInAt: inAt ? `${night}T${inAt}:00Z` : null, self: false, people: 1, ...o,
  }
}

describe('which nights can be opened', () => {
  const rows = [row('2026-12-12', '12:30'), row('2026-12-15', '11:00'), row('2026-12-19', null)]
  it('a night before tonight that is on the list', () => {
    expect(pastNight(rows, '2026-12-12', TODAY, S)?.night).toBe('2026-12-12')
  })
  it('not tonight, not a night to come, not a night with nobody on the list', () => {
    expect(pastNight(rows, TODAY, TODAY, S)).toBeNull()
    expect(pastNight(rows, '2026-12-19', TODAY, S)).toBeNull()
    expect(pastNight(rows, '2026-12-13', TODAY, S)).toBeNull()
  })
  it('nothing at all for whatever else the address says', () => {
    for (const bad of [undefined, '', 'yesterday', '2026-12-1', '12/12/2026', '2026-12-12T00:00', "2026-12-12' or 1=1"]) {
      expect(pastNight(rows, bad, TODAY, S), String(bad)).toBeNull()
    }
  })
})

describe('the night', () => {
  const night = '2026-12-12'
  const late = row(night, '14:05', { guestName: 'Zoe Late' })
  const early = row(night, '11:40', { guestName: 'Ava Early', people: 3 })
  const again = row(night, '12:10', { guestName: 'Ava Early again', guestId: early.guestId }) // the same guest scanned twice
  const own = row(night, '12:20', { guestName: 'The promoter', self: true })
  const tooQuick = row(night, '12:30', { guestName: 'Signed up at the door', registeredAt: `${night}T12:25:00Z` })
  const turned = row(night, null, { guestName: 'Turned away', status: 'no_entry' })
  const noShowB = row(night, null, { guestName: 'Bree No-show', people: 2 })
  const noShowA = row(night, null, { guestName: 'Alex No-show', venueName: 'AfterDark' })
  const otherNight = row('2026-12-11', '12:00')
  const all = [noShowB, late, turned, own, otherNight, early, noShowA, tooQuick, again]
  const p = pastNight(all, night, TODAY, S)!

  it('lists that night only', () => {
    expect(p.rows).toHaveLength(8)
    expect(p.rows.every(r => r.night === night)).toBe(true)
  })

  it('scanned in first, in scan order, then turned away, then never came by name', () => {
    expect(p.rows.map(r => r.guestName)).toEqual([
      'Ava Early', 'Ava Early again', 'The promoter', 'Signed up at the door', 'Zoe Late',
      'Turned away',
      'Alex No-show', 'Bree No-show',
    ])
  })

  it('says which scans counted and why the others did not', () => {
    expect(p.heads.get(early.registrationId)).toMatchObject({ counted: true })
    expect(p.heads.get(late.registrationId)).toMatchObject({ counted: true })
    expect(p.heads.get(again.registrationId)).toMatchObject({ counted: false, reason: 'duplicate' })
    expect(p.heads.get(own.registrationId)).toMatchObject({ counted: false, reason: 'self' })
    expect(p.heads.get(tooQuick.registrationId)).toMatchObject({ counted: false, reason: 'gap' })
    expect(p.heads.has(turned.registrationId)).toBe(false)
    expect(p.heads.has(noShowA.registrationId)).toBe(false)
  })

  it('counts people, plus-ones included, and only counted scans as in', () => {
    expect(p.inPeople).toBe(4) // Ava and her two, and Zoe
    expect(p.onList).toBe(11) // eight passes, Ava's two and Bree's one on top

    expect(p.noShowPeople).toBe(3) // Bree and her one, and Alex; the turned-away guest is not a no-show
  })

  it('"in" is the same figure as the list of nights shows', () => {
    const listFigure = classifyNight(all.filter(r => r.night === night), S).filter(h => h.counted).reduce((a, h) => a + h.row.people, 0)
    expect(p.inPeople).toBe(listFigure)
  })

  it('names each venue once', () => {
    expect(p.venues).toEqual(['Eclipse', 'AfterDark'])
  })
})

describe('the Guests tab', () => {
  const page = fs.readFileSync(path.resolve(__dirname, '../../app/promoter/guests/page.tsx'), 'utf8')
  it('each past night opens, carrying an admin preview along', () => {
    expect(page).toMatch(/href=\{`\/promoter\/guests\$\{v\.q\}\$\{sep\}tab=past&night=\$\{d\}`\}/)
  })
  it('opens only through pastNight, on the rows the tab already has', () => {
    expect(page).toMatch(/pastNight\(view\.rows, searchParams\?\.night, view\.today, view\.settings\)/)
  })
})
