import { describe, it, expect, afterEach } from 'vitest'
import {
  guestlistClosedOn, guestlistClosedDaysLabel, guestlistClosedMessage, guestlistVenueLabel,
  guestlistNightsBetween, nextGuestlistNight, tradesOn, nextTradingNight, tradingNightsBetween,
} from './trading'

// After Dark: trades Fri + Sat; no guest list on Fridays (migration 0063).
const AFTERDARK_TRADES = [5, 6]
const FRIDAYS = [5]
const FRI = '2026-12-11'
const SAT = '2026-12-12'

describe('guestlistClosedOn', () => {
  it('Friday is closed, Saturday is open', () => {
    expect(guestlistClosedOn(FRI, FRIDAYS)).toBe(true)
    expect(guestlistClosedOn(SAT, FRIDAYS)).toBe(false)
  })
  it('empty or missing closed days never close anything', () => {
    for (const days of [[], null, undefined]) {
      expect(guestlistClosedOn(FRI, days)).toBe(false)
      expect(guestlistClosedOn(SAT, days)).toBe(false)
    }
  })
  it('a non-date is never "closed"', () => {
    expect(guestlistClosedOn('friday', FRIDAYS)).toBe(false)
  })
  it('does not change what tradesOn means: the venue still trades Fridays', () => {
    expect(tradesOn(FRI, AFTERDARK_TRADES)).toBe(true)
  })
})

describe('weekday is read at noon, not UTC midnight', () => {
  const was = process.env.TZ
  afterEach(() => { process.env.TZ = was })

  it('west of UTC, where new Date(iso) lands on the day before', () => {
    process.env.TZ = 'America/Los_Angeles'
    // The trap: UTC midnight on Friday is Thursday afternoon in LA.
    expect(new Date(FRI).getDay()).toBe(4)
    expect(guestlistClosedOn(FRI, FRIDAYS)).toBe(true)
    expect(guestlistClosedOn('2026-12-10', FRIDAYS)).toBe(false) // Thursday
  })
  it('far east of UTC too', () => {
    process.env.TZ = 'Pacific/Kiritimati'
    expect(guestlistClosedOn(FRI, FRIDAYS)).toBe(true)
    expect(guestlistClosedOn(SAT, FRIDAYS)).toBe(false)
  })
})

describe('wording', () => {
  it('one, two and three days, Monday-first', () => {
    expect(guestlistClosedDaysLabel([5])).toBe('Fridays')
    expect(guestlistClosedDaysLabel([6, 5])).toBe('Fridays and Saturdays')
    expect(guestlistClosedDaysLabel([0, 6, 5])).toBe('Fridays, Saturdays and Sundays')
    expect(guestlistClosedDaysLabel([5, 5])).toBe('Fridays')
    expect(guestlistClosedDaysLabel([])).toBe('')
  })
  it('the sentence', () => {
    expect(guestlistClosedMessage('After Dark', [5])).toBe("There's no guest list at After Dark on Fridays.")
    expect(guestlistClosedMessage('Pump', [5, 6])).toBe("There's no guest list at Pump on Fridays and Saturdays.")
    expect(guestlistClosedMessage('Eclipse', [5, 6, 0])).toBe("There's no guest list at Eclipse on Fridays, Saturdays and Sundays.")
  })
  it('After Dark by its short name, from slug or from the venue name', () => {
    expect(guestlistVenueLabel('Eclipse AfterDark', 'eclipse-afterdark')).toBe('After Dark')
    expect(guestlistVenueLabel('Eclipse AfterDark')).toBe('After Dark')
    expect(guestlistVenueLabel('Eclipse')).toBe('Eclipse')
    expect(guestlistVenueLabel(null)).toBe('this venue')
  })
})

describe('the picker and the suggestion', () => {
  it('drops Fridays from the list of nights, keeps Saturdays', () => {
    const nights = guestlistNightsBetween('2026-12-09', '2026-12-23', AFTERDARK_TRADES, FRIDAYS)
    expect(nights).toEqual(['2026-12-12', '2026-12-19'])
    // Unchanged without closed days.
    expect(guestlistNightsBetween('2026-12-09', '2026-12-23', AFTERDARK_TRADES, null))
      .toEqual(tradingNightsBetween('2026-12-09', '2026-12-23', AFTERDARK_TRADES))
  })
  it('suggests the next night that trades AND runs a list', () => {
    expect(nextTradingNight(FRI, AFTERDARK_TRADES)).toBe(FRI)
    expect(nextGuestlistNight(FRI, AFTERDARK_TRADES, FRIDAYS)).toBe(SAT)
    expect(nextGuestlistNight('2026-12-13', AFTERDARK_TRADES, FRIDAYS)).toBe('2026-12-19')
  })
  it('skips a blacked-out Saturday as well', () => {
    expect(nextGuestlistNight(FRI, AFTERDARK_TRADES, FRIDAYS, [{ venue_id: null, date: SAT }], 'v'))
      .toBe('2026-12-19')
  })
  it('null when every trading night has no list', () => {
    expect(nextGuestlistNight(FRI, AFTERDARK_TRADES, [5, 6])).toBeNull()
  })
})
