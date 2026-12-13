/**
 * Promoter pay: a promoter's bank details and ABN.
 *
 * Trent, 14 Dec 2026: "can we build in the abillity for them to put their
 * bank details and abn in?"
 *
 * Server only. The BSB and account number are sealed before they are stored
 * (AES-256-GCM with a key derived from PROMOTER_BANK_KEY, which only the
 * server holds; Trent sets it in Vercel). The database keeps the sealed text
 * and the last three digits. Without the key nothing is saved at all: bank
 * details are never stored readable, and never logged.
 *
 * A promoter sees "ending 123" and re-enters to change. Only an admin's bank
 * run (the Payouts export) opens the seal.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

const LABEL = 'promoter bank details v1'
const AAD = Buffer.from('promoter-bank-v1')
const PREFIX = 'b1.'
export const BANK_KEY_MIN_LENGTH = 32

export function bankKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = (env.PROMOTER_BANK_KEY || '').trim()
  // A short key is refused, so a placeholder can never be what protects account numbers.
  return key.length >= BANK_KEY_MIN_LENGTH ? key : null
}

const derive = (secret: string) => createHmac('sha256', secret).update(LABEL).digest()

export interface BankAccount { bsb: string; account: string }

/** Seal a BSB and account number. A new IV every time: the same account never seals to the same text. */
export function sealBank(bank: BankAccount, secret: string, iv: Buffer = randomBytes(12)): string {
  const cipher = createCipheriv('aes-256-gcm', derive(secret), iv)
  cipher.setAAD(AAD)
  const body = Buffer.concat([cipher.update(JSON.stringify({ b: bank.bsb, a: bank.account }), 'utf8'), cipher.final()])
  return PREFIX + Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url')
}

/** The BSB and account number in a sealed text, or null: wrong key, altered, or not one of ours. */
export function openBank(sealed: string | null | undefined, secret: string): BankAccount | null {
  if (typeof sealed !== 'string' || !sealed.startsWith(PREFIX)) return null
  try {
    const raw = Buffer.from(sealed.slice(PREFIX.length), 'base64url')
    if (raw.length < 12 + 16 + 2) return null
    const decipher = createDecipheriv('aes-256-gcm', derive(secret), raw.subarray(0, 12))
    decipher.setAAD(AAD)
    decipher.setAuthTag(raw.subarray(raw.length - 16))
    const text = Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString('utf8')
    const v = JSON.parse(text) as { b?: unknown; a?: unknown }
    const bsb = cleanBsb(v.b), account = cleanAccount(v.a)
    return bsb && account ? { bsb, account } : null
  } catch {
    return null
  }
}

// ── What a promoter may type ────────────────────────────────────────────────

/** A BSB: six digits, however it was spaced ("062-000", "062 000"). */
export function cleanBsb(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const d = raw.replace(/[\s-]/g, '')
  return /^\d{6}$/.test(d) ? d : null
}

/** An Australian account number: 4 to 10 digits, spaces and dashes dropped. */
export function cleanAccount(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const d = raw.replace(/[\s-]/g, '')
  return /^\d{4,10}$/.test(d) ? d : null
}

/** The name on the account, as a bank file takes it: letters, digits and plain punctuation, 2 to 60. */
export function cleanAccountName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.replace(/\s+/g, ' ').trim()
  return s.length >= 2 && s.length <= 60 && /^[A-Za-z0-9 &'.,()/-]+$/.test(s) ? s : null
}

const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]

/**
 * An ABN: 11 digits that pass the ABN check (subtract 1 from the first digit,
 * weight, sum, divisible by 89). This catches a mistyped number; it does not
 * say the ABN is active or whose it is.
 */
export function cleanAbn(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const d = raw.replace(/[\s-]/g, '')
  if (!/^\d{11}$/.test(d)) return null
  const sum = d.split('').reduce((a, c, i) => a + (Number(c) - (i === 0 ? 1 : 0)) * ABN_WEIGHTS[i], 0)
  return sum % 89 === 0 ? d : null
}

/** "51 824 753 556" */
export function formatAbn(abn: string): string {
  return abn.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4')
}

/** "062-000" */
export function formatBsb(bsb: string): string {
  return `${bsb.slice(0, 3)}-${bsb.slice(3)}`
}

export interface PayDetailsInput { accountName: unknown; bsb: unknown; account: unknown; abn: unknown; noAbn: boolean }

export type PayDetailsCheck =
  | { ok: true; accountName: string; bank: BankAccount; abn: string | null }
  | { ok: false; error: string }

/** Everything a promoter typed, checked. The first problem is named in plain words. */
export function checkPayDetails(i: PayDetailsInput): PayDetailsCheck {
  const accountName = cleanAccountName(i.accountName)
  if (!accountName) return { ok: false, error: 'Enter the name on the account, as your bank has it (letters and numbers only).' }
  const bsb = cleanBsb(i.bsb)
  if (!bsb) return { ok: false, error: 'A BSB is six digits, like 062-000.' }
  const account = cleanAccount(i.account)
  if (!account) return { ok: false, error: 'An account number is 4 to 10 digits.' }
  if (i.noAbn) return { ok: true, accountName, bank: { bsb, account }, abn: null }
  const abn = cleanAbn(i.abn)
  if (!abn) return { ok: false, error: "That ABN doesn't check out. It's 11 digits; check it against your ABN record, or tick that you don't have one." }
  return { ok: true, accountName, bank: { bsb, account }, abn }
}

// ── Stored rows ─────────────────────────────────────────────────────────────

export interface PayDetailsRow {
  promoter_id: string
  account_name: string
  bank_sealed: string
  account_tail: string
  abn: string | null
  abn_status: 'has' | 'none'
  updated_at: string
}

/** What a promoter (or an admin's table) is shown: never the BSB or the account number. */
export interface PayDetailsMasked { accountName: string; tail: string; abn: string | null; noAbn: boolean; updatedAt: string }

export function maskDetails(r: PayDetailsRow): PayDetailsMasked {
  return { accountName: r.account_name, tail: r.account_tail, abn: r.abn, noAbn: r.abn_status === 'none', updatedAt: r.updated_at }
}

export function rowFor(promoterId: string, c: Extract<PayDetailsCheck, { ok: true }>, secret: string, now: Date): PayDetailsRow {
  return {
    promoter_id: promoterId,
    account_name: c.accountName,
    bank_sealed: sealBank(c.bank, secret),
    account_tail: c.bank.account.slice(-3),
    abn: c.abn,
    abn_status: c.abn ? 'has' : 'none',
    updated_at: now.toISOString(),
  }
}
