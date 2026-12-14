import { describe, expect, it } from 'vitest'
import { checkInRows } from './check-ins'

describe('the check-in embedded in a guest registration', () => {
  it('is one object from the database (registration_id is unique)', () => {
    expect(checkInRows({ checked_in_at: '2026-12-12T11:00:00Z', no_entry: false })).toEqual([{ checked_in_at: '2026-12-12T11:00:00Z', no_entry: false }])
  })
  it('is null when the guest is not in', () => {
    expect(checkInRows(null)).toEqual([])
    expect(checkInRows(undefined)).toEqual([])
  })
  it('still takes a list', () => {
    expect(checkInRows([{ checked_in_at: 'a' }, null, { checked_in_at: 'b' }])).toEqual([{ checked_in_at: 'a' }, { checked_in_at: 'b' }])
    expect(checkInRows([])).toEqual([])
  })
  it('ignores anything else', () => {
    expect(checkInRows('x')).toEqual([])
    expect(checkInRows(3)).toEqual([])
  })
})
