import { describe, expect, it } from 'vitest'
import { byPromoter, doorFeed, type TonightRow } from './admin-tonight'

const r = (o: Partial<TonightRow>): TonightRow => ({ venueName: 'Eclipse', first: 'Jess', last: 'Morgan', promoter: null, status: 'registered', scannedAt: null, ...o })

describe('at the door', () => {
  const rows = [
    r({ status: 'checked_in', scannedAt: '2026-12-19T12:42:00Z', promoter: 'Taylah R.' }),
    r({ first: 'Ava', last: 'Chen', status: 'no_entry', scannedAt: '2026-12-19T12:45:00Z' }),
    r({ first: 'Tom', last: 'Reid', status: 'checked_in', scannedAt: '2026-12-19T12:40:00Z', venueName: 'Su Casa' }),
    r({ first: 'Not', last: 'Here' }),
  ]
  it('lists the latest scans newest first, with first name and initial only', () => {
    expect(doorFeed(rows)).toEqual([
      { name: 'Ava C.', venue: 'Eclipse', via: 'House link', when: '10:45pm', refused: true },
      { name: 'Jess M.', venue: 'Eclipse', via: 'Taylah R.', when: '10:42pm', refused: false },
      { name: 'Tom R.', venue: 'Su Casa', via: 'House link', when: '10:40pm', refused: false },
    ])
    expect(doorFeed(rows, 1)).toHaveLength(1)
    expect(JSON.stringify(doorFeed(rows))).not.toMatch(/Morgan|Chen|Reid/)
  })
  it('counts who brought the list: house links first, then promoters by size', () => {
    const list = [r({}), r({ status: 'checked_in' }), r({ promoter: 'Marcus D.' }), r({ promoter: 'Taylah R.', status: 'checked_in' }), r({ promoter: 'Taylah R.' })]
    expect(byPromoter(list)).toEqual([
      { name: 'House links', onList: 2, in: 1 }, { name: 'Taylah R.', onList: 2, in: 1 }, { name: 'Marcus D.', onList: 1, in: 0 },
    ])
    expect(byPromoter([])).toEqual([])
  })
})
