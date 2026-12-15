import { describe, expect, it } from 'vitest'
import { activityWhen, monthBounds } from './data'

describe('monthBounds', () => {
  it('gives this month and next as dates', () => {
    expect(monthBounds('2026-12-15')).toEqual({ start: '2026-12-01', next: '2027-01-01' })
    expect(monthBounds('2026-02-28')).toEqual({ start: '2026-02-01', next: '2026-03-01' })
  })
})

describe('activityWhen', () => {
  it('reads like the mock-up, in Brisbane time', () => {
    // Sat 12 Dec 2026, 9:40pm in Brisbane = 11:40 UTC
    expect(activityWhen('2026-12-12T11:40:00Z')).toBe('Sat, 9:40pm')
  })

  it('is blank for nothing or nonsense', () => {
    expect(activityWhen(null)).toBe('')
    expect(activityWhen('not a date')).toBe('')
  })
})
