import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  bankKey, checkPayDetails, cleanAbn, cleanAccount, cleanAccountName, cleanBsb, formatAbn, formatBsb, maskDetails, openBank, rowFor, sealBank,
} from './bank'

const KEY = 'test-only-not-a-real-key-0123456789abcdef'
// Made-up account; the ABN is the Tax Office's own, published as an example.
const BANK = { bsb: '062000', account: '00123456' }
const ABN = '51824753556'
const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8')

describe('sealing bank details', () => {
  it('opens what it sealed, and only with the same key', () => {
    const sealed = sealBank(BANK, KEY)
    expect(sealed.startsWith('b1.')).toBe(true)
    expect(openBank(sealed, KEY)).toEqual(BANK)
    expect(openBank(sealed, 'another-key-that-is-long-enough-0000000000')).toBeNull()
  })
  it('never shows the numbers, and never seals the same way twice', () => {
    const a = sealBank(BANK, KEY), b = sealBank(BANK, KEY)
    expect(a).not.toBe(b)
    for (const s of [a, b]) { expect(s).not.toContain('062000'); expect(s).not.toContain('00123456') }
  })
  it('refuses a sealed text that was altered, cut short or was never ours', () => {
    const sealed = sealBank(BANK, KEY)
    const i = 20
    const flipped = sealed.slice(0, i) + (sealed[i] === 'A' ? 'B' : 'A') + sealed.slice(i + 1)
    expect(openBank(flipped, KEY)).toBeNull()
    expect(openBank(sealed.slice(0, 12), KEY)).toBeNull()
    expect(openBank('062000 00123456', KEY)).toBeNull()
    expect(openBank(null, KEY)).toBeNull()
  })
  it('is off without a long key', () => {
    expect(bankKey({} as NodeJS.ProcessEnv)).toBeNull()
    expect(bankKey({ PROMOTER_BANK_KEY: 'short' } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(bankKey({ PROMOTER_BANK_KEY: KEY } as unknown as NodeJS.ProcessEnv)).toBe(KEY)
  })
})

describe('what a promoter may type', () => {
  it('BSB: six digits however spaced', () => {
    expect(cleanBsb('062-000')).toBe('062000')
    expect(cleanBsb(' 062 000 ')).toBe('062000')
    for (const bad of ['06200', '0620000', '06a000', '', null, 62000]) expect(cleanBsb(bad)).toBeNull()
    expect(formatBsb('062000')).toBe('062-000')
  })
  it('account number: 4 to 10 digits, leading zeros kept', () => {
    expect(cleanAccount('0012 3456')).toBe('00123456')
    expect(cleanAccount('1234')).toBe('1234')
    for (const bad of ['123', '12345678901', '12e4567', '', undefined]) expect(cleanAccount(bad)).toBeNull()
  })
  it('account name: plain characters a bank file takes', () => {
    expect(cleanAccountName('  Mia   Tran ')).toBe('Mia Tran')
    expect(cleanAccountName("O'Brien & Co (Trading)")).toBe("O'Brien & Co (Trading)")
    for (const bad of ['M', 'x'.repeat(61), '<script>', '=cmd()', 'Mia\tTran;drop', null]) expect(cleanAccountName(bad)).toBeNull()
  })
  it('ABN: 11 digits that pass the ABN check', () => {
    expect(cleanAbn('51 824 753 556')).toBe(ABN)
    expect(cleanAbn(ABN)).toBe(ABN)
    expect(formatAbn(ABN)).toBe('51 824 753 556')
    for (const bad of ['51824753557', '5182475355', '518247535566', '11111111111', 'abn', '', null]) expect(cleanAbn(bad)).toBeNull()
  })
  it('checks the whole form and names the first problem', () => {
    const good = { accountName: 'Mia Tran', bsb: '062-000', account: '0012 3456', abn: '51 824 753 556', noAbn: false }
    expect(checkPayDetails(good)).toEqual({ ok: true, accountName: 'Mia Tran', bank: BANK, abn: ABN })
    expect(checkPayDetails({ ...good, abn: '', noAbn: true })).toMatchObject({ ok: true, abn: null })
    // Ticking "no ABN" wins over a number left in the box.
    expect(checkPayDetails({ ...good, noAbn: true })).toMatchObject({ ok: true, abn: null })
    expect(checkPayDetails({ ...good, bsb: '0620' })).toMatchObject({ ok: false, error: expect.stringContaining('BSB') })
    expect(checkPayDetails({ ...good, account: '12' })).toMatchObject({ ok: false, error: expect.stringContaining('account number') })
    expect(checkPayDetails({ ...good, abn: '51824753557' })).toMatchObject({ ok: false, error: expect.stringContaining('ABN') })
    expect(checkPayDetails({ ...good, abn: '' })).toMatchObject({ ok: false })
    expect(checkPayDetails({ ...good, accountName: '' })).toMatchObject({ ok: false, error: expect.stringContaining('name') })
  })
})

describe('what is stored and what is shown', () => {
  const checked = checkPayDetails({ accountName: 'Mia Tran', bsb: '062000', account: '00123456', abn: ABN, noAbn: false })
  if (!checked.ok) throw new Error('fixture')
  const row = rowFor('p1', checked, KEY, new Date('2026-12-14T00:00:00Z'))

  it('the row holds the sealed text and the last three digits, never the numbers', () => {
    expect(row).toMatchObject({ promoter_id: 'p1', account_name: 'Mia Tran', account_tail: '456', abn: ABN, abn_status: 'has' })
    expect(JSON.stringify(row)).not.toContain('00123456')
    expect(JSON.stringify(row)).not.toContain('062000')
    expect(openBank(row.bank_sealed, KEY)).toEqual(BANK)
  })
  it('a promoter is shown the tail only', () => {
    const shown = maskDetails(row)
    expect(shown).toEqual({ accountName: 'Mia Tran', tail: '456', abn: ABN, noAbn: false, updatedAt: '2026-12-14T00:00:00.000Z' })
    expect(JSON.stringify(shown)).not.toContain('b1.')
  })
})

describe('the guard rails', () => {
  it('the table has row level security on and no policy for promoters', () => {
    const sql = read('supabase/migrations/0064_promoter_pay_details.sql')
    expect(sql).toMatch(/alter table public\.promoter_pay_details enable row level security/)
    expect(sql.match(/create policy/g)?.length).toBe(1)
    expect(sql).toContain('for select using (public.is_admin())')
    expect(sql).not.toMatch(/my_promoter_id|for all|for insert|for update/)
    expect(sql).not.toMatch(/alter table public\.(promoters|guest_registrations|check_ins)\b/)
  })
  it('a promoter can only save their own, and nothing is saved without the key', () => {
    const src = read('src/app/promoter/pay-details/actions.ts')
    expect(src).not.toMatch(/formData\.get\('promoter/)
    expect(src).toContain('rowFor(s.promoterId, checked, key, new Date())')
    expect(src).toContain('if (!key || !details.ready) return')
    expect(src).not.toMatch(/console\./)
  })
  it('the sealed numbers are opened in one place only: the admin export', () => {
    const exportRoute = read('src/app/admin/payouts/export/route.ts')
    expect(exportRoute).toContain("hasRole(s, 'admin')")
    expect(exportRoute.indexOf("hasRole(s, 'admin')")).toBeLessThan(exportRoute.indexOf('openBank('))
    for (const p of ['src/app/promoter/pay-details/page.tsx', 'src/app/promoter/pay-details/form.tsx', 'src/app/promoter/earnings/page.tsx',
      'src/app/admin/payouts/page.tsx', 'src/app/promoter/pay-details/actions.ts']) {
      expect(read(p), p).not.toContain('openBank')
    }
  })
})
