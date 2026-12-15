import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PRIVACY_SECTIONS } from './privacy-notice'
import { emptiedPromoter } from './account-deletion'

const text = PRIVACY_SECTIONS.flatMap(s => s.p).join(' ')
const read = (p: string) => readFileSync(p, 'utf8')

// The notice must stay true to the code. Each test ties a claim to the file
// that makes it true, so changing one without the other fails here.
describe('privacy notice', () => {
  it('names every field the sign-up form asks for', () => {
    const form = read('src/app/signup-form.tsx')
    for (const [field, words] of [
      ['join-name', 'full name'], ['join-mobile', 'mobile number'], ['join-email', 'email address'],
      ['join-dob', 'date of birth'], ['join-suburb', 'suburb'], ['join-ig', 'Instagram'],
      ['join-tiktok', 'TikTok'], ['join-fb', 'Facebook'], ['join-ref', 'referral code'],
    ] as const) {
      expect(form).toContain(field)
      expect(text).toContain(words)
    }
    expect(form).toContain('/api/signup-ip')
    expect(text).toContain('IP')
  })

  it('says bank details are sealed and only the last three digits show', () => {
    expect(read('supabase/migrations/0064_promoter_pay_details.sql')).toContain('AES-256-GCM')
    expect(read('src/app/promoter/pay-details/page.tsx')).toContain('Only the last three digits are ever shown')
    expect(text).toContain('encrypted before they are saved')
    expect(text).toContain('last three digits')
  })

  it('lists what Delete my account removes', () => {
    const row = emptiedPromoter('x')
    for (const k of ['instagram', 'tiktok', 'facebook', 'suburb', 'signup_ip'] as const) expect(row[k]).toBeNull()
    expect(text).toContain('Delete my account')
    expect(text).toMatch(/socials, suburb, sign-up address, bank details and ABN are removed/)
  })

  it('is linked from inside the app and the sign-up form', () => {
    expect(read('src/app/account/page.tsx')).toContain('href="/privacy"')
    expect(read('src/app/signup-form.tsx').match(/href="\/privacy"/g)?.length).toBe(2)
  })

  it('is a public page', () => {
    const mw = read('src/lib/supabase/middleware.ts')
    expect(mw).not.toMatch(/startsWith\('\/privacy/)
  })
})
