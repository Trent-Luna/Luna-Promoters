import { describe, expect, it } from 'vitest'
import { ageOn, brisbaneToday, normalise, validateApplication } from './signup'

const TODAY = '2026-12-15'
const good = () => normalise({
  full_name: ' Sam  Example ', mobile: '0400 123 456', email: 'Sam@CalileHotel.com.au', dob: '1995-03-02',
  property_name: 'Calile Hotel', property_type: 'hotel', position_title: 'Head Concierge', suburb: '',
  employer_ok: true, terms: true, contact: true, ref: '',
})

describe('ageOn', () => {
  it('counts whole years by calendar date', () => {
    expect(ageOn('2008-12-15', TODAY)).toBe(18) // 18 today
    expect(ageOn('2008-12-16', TODAY)).toBe(17) // 18 tomorrow
    expect(ageOn('2000-02-29', '2026-02-28')).toBe(25)
  })

  it('rejects dates that are not real', () => {
    expect(ageOn('2001-02-30', TODAY)).toBeNull()
    expect(ageOn('15/12/2000', TODAY)).toBeNull()
    expect(ageOn('', TODAY)).toBeNull()
  })

  it('uses Brisbane for today', () => {
    // 2026-12-15 15:00 UTC is already 16 Dec in Brisbane
    expect(brisbaneToday(Date.UTC(2026, 11, 15, 15, 0))).toBe('2026-12-16')
  })
})

describe('validateApplication', () => {
  it('accepts a complete application and tidies it', () => {
    const a = good()
    expect(validateApplication(a, TODAY)).toBeNull()
    expect(a.full_name).toBe('Sam Example')
    expect(a.email).toBe('sam@calilehotel.com.au')
  })

  it('enforces 18+', () => {
    expect(validateApplication({ ...good(), dob: '2008-12-16' }, TODAY)).toBe('under_18')
    expect(validateApplication({ ...good(), dob: '2008-12-15' }, TODAY)).toBeNull()
    expect(validateApplication({ ...good(), dob: 'nope' }, TODAY)).toBe('bad_dob')
  })

  it('needs all three ticks, and only a real true counts', () => {
    expect(validateApplication({ ...good(), employer_ok: false }, TODAY)).toBe('agreement_required')
    expect(validateApplication({ ...good(), terms: false }, TODAY)).toBe('agreement_required')
    expect(validateApplication({ ...good(), contact: false }, TODAY)).toBe('agreement_required')
    expect(normalise({ employer_ok: 'true' as any }).employer_ok).toBe(false)
  })

  it('needs the required fields; suburb is optional', () => {
    for (const k of ['full_name', 'mobile', 'email', 'dob', 'property_name', 'position_title'] as const) {
      expect(validateApplication({ ...good(), [k]: '' }, TODAY), k).toBe('missing_fields')
    }
    expect(validateApplication({ ...good(), suburb: 'Newstead' }, TODAY)).toBeNull()
  })

  it('checks property type, email, mobile and length', () => {
    expect(validateApplication({ ...good(), property_type: 'castle' }, TODAY)).toBe('property_type')
    expect(validateApplication({ ...good(), email: 'not-an-email' }, TODAY)).toBe('bad_email')
    expect(validateApplication({ ...good(), mobile: '12' }, TODAY)).toBe('bad_mobile')
    expect(validateApplication({ ...good(), mobile: 'call me 0400123456' }, TODAY)).toBe('bad_mobile')
    expect(validateApplication({ ...good(), property_name: 'x'.repeat(121) }, TODAY)).toBe('too_long')
  })

  it('ignores anything that is not a string or a boolean true', () => {
    const a = normalise({ full_name: 42 as any, employer_ok: 1 as any })
    expect(a.full_name).toBe('')
    expect(a.employer_ok).toBe(false)
  })
})
