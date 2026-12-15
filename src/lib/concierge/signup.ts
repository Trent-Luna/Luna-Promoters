/**
 * The Luna Concierge application: what it asks and how an answer is checked.
 * Pure, so the browser form and the server route apply the same rules, and
 * the 18+ rule is enforced on the server whatever the browser sent.
 */

export const PROPERTY_TYPES = [
  { value: 'hotel', label: 'Hotel' },
  { value: 'serviced_apartments', label: 'Serviced apartments' },
  { value: 'short_stay', label: 'Short-stay / Airbnb manager' },
  { value: 'other', label: 'Other' },
] as const

export type PropertyType = (typeof PROPERTY_TYPES)[number]['value']

export const AGREEMENTS = [
  { key: 'employer_ok', text: 'My employer is OK with me joining Luna Concierge and receiving rewards.' },
  { key: 'terms', text: 'I agree to the Luna Concierge terms and guidelines.' },
  { key: 'contact', text: 'I consent to Luna Group contacting me about the program.' },
] as const

export interface ConciergeApplication {
  full_name: string
  mobile: string
  email: string
  dob: string
  property_name: string
  property_type: string
  position_title: string
  suburb: string
  employer_ok: boolean
  terms: boolean
  contact: boolean
  ref: string
}

export type SignupError =
  | 'missing_fields' | 'bad_email' | 'bad_mobile' | 'bad_dob' | 'under_18'
  | 'property_type' | 'agreement_required' | 'too_long'

export const ERROR_TEXT: Record<string, string> = {
  missing_fields: 'Please fill in every field marked *.',
  bad_email: 'Please enter a valid work email.',
  bad_mobile: 'Please enter a valid mobile number.',
  bad_dob: 'Please enter your date of birth.',
  under_18: 'You must be 18 years or older to apply.',
  property_type: 'Please choose your property type.',
  agreement_required: 'Please tick all three agreement boxes to continue.',
  too_long: 'One of your answers is too long. Please shorten it.',
  email_exists: 'An application with this email already exists.',
  mobile_exists: 'An application with this mobile number already exists.',
  rate_limited: 'Too many attempts. Please wait a minute and try again.',
}

/**
 * Whole years between a YYYY-MM-DD birth date and `today` (YYYY-MM-DD,
 * Brisbane). Compared as calendar dates, not milliseconds, so a birthday
 * counts from the start of the day. Null for anything that is not a real date.
 */
export function ageOn(dob: string, today: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob?.trim() ?? '')
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today ?? '')
  if (!m || !t) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const check = new Date(Date.UTC(y, mo - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null
  const [ty, tm, td] = [Number(t[1]), Number(t[2]), Number(t[3])]
  let age = ty - y
  if (tm < mo || (tm === mo && td < d)) age--
  return age
}

/** Today in Brisbane (UTC+10, no daylight saving) as YYYY-MM-DD. */
export function brisbaneToday(now: number = Date.now()): string {
  return new Date(now + 10 * 3600_000).toISOString().slice(0, 10)
}

const LIMITS: Partial<Record<keyof ConciergeApplication, number>> = {
  full_name: 100, mobile: 20, email: 160, property_name: 120, position_title: 80, suburb: 80, ref: 40,
}

/** The application tidied up: strings trimmed, booleans strictly true. */
export function normalise(input: Partial<Record<keyof ConciergeApplication, unknown>>): ConciergeApplication {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  return {
    full_name: s(input.full_name).replace(/\s+/g, ' '),
    mobile: s(input.mobile),
    email: s(input.email).toLowerCase(),
    dob: s(input.dob),
    property_name: s(input.property_name).replace(/\s+/g, ' '),
    property_type: s(input.property_type),
    position_title: s(input.position_title).replace(/\s+/g, ' '),
    suburb: s(input.suburb),
    employer_ok: input.employer_ok === true,
    terms: input.terms === true,
    contact: input.contact === true,
    ref: s(input.ref),
  }
}

/** The first thing wrong with an application, or null when it can be sent. */
export function validateApplication(a: ConciergeApplication, today: string): SignupError | null {
  if (!a.full_name || !a.mobile || !a.email || !a.dob || !a.property_name || !a.position_title) return 'missing_fields'
  for (const [k, max] of Object.entries(LIMITS)) {
    if (String(a[k as keyof ConciergeApplication] ?? '').length > (max as number)) return 'too_long'
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) return 'bad_email'
  const digits = a.mobile.replace(/\D/g, '')
  if (digits.length < 8 || digits.length > 15 || !/^[+\d\s()-]+$/.test(a.mobile)) return 'bad_mobile'
  const age = ageOn(a.dob, today)
  if (age === null || age > 120) return 'bad_dob'
  if (age < 18) return 'under_18'
  if (!PROPERTY_TYPES.some(p => p.value === a.property_type)) return 'property_type'
  if (!a.employer_ok || !a.terms || !a.contact) return 'agreement_required'
  return null
}
