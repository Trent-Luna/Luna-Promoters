/**
 * Delete my account, for promoters (Apple's rule 5.1.1(v): an app that lets
 * people create an account must let them delete it from inside the app).
 *
 * Trent, 14 Dec 2026, yes to: remove the promoter's login, contact details,
 * bank details and CRM record; keep their guest list history and past payouts
 * with the name taken off; still pay anything already approved.
 *
 * WHAT HAPPENS
 * - The promoter's row is kept, because every guest they brought and every
 *   payout hangs off it (deleting the row would delete the door's records).
 *   Everything that says who they are is overwritten: name, email, mobile,
 *   date of birth, socials, suburb, sign-up address, their promoter code (so
 *   their link and QR stop working) and the link to their login.
 * - Their phones are forgotten, their cash-or-credit choices and Luna's notes
 *   about them are removed.
 * - Bank details and ABN are removed, unless a cash payout is approved and
 *   not yet paid: then they are kept until it is paid and removed straight
 *   after (sweepDeletedBankDetails, called when cash is marked paid).
 * - The login is deleted. Where the database will not let it go (the person
 *   is named on an old audit entry), it is emptied instead: a throwaway
 *   address, a random password nobody knows, and banned for good.
 *
 * WHAT IS GIVEN UP, AND SAID ON THE SCREEN BEFORE THEY CONFIRM
 * - Credit approved but not yet added to their Luna VIP account: it is sent
 *   by email address, and the address is gone.
 * - Points for sharing that haven't reached their Luna VIP account.
 * - Anything earned in a week that has not been approved yet.
 *
 * NOT DONE HERE: removing the person from the Luna CRM. Migration 0066 stops
 * the CRM sync from being sent the emptied row; the CRM's own copy is found
 * by this promoter's id (source "promoter_os") and removed there. Every
 * deletion writes an audit entry so there is a list to work from.
 *
 * A deleted promoter is told apart by their email: it ends in
 * @deleted.invalid. That needs no new column, so nothing that reads
 * promoters breaks whether or not the migration is applied.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

type Db = SupabaseClient<any, any, any>

export const DELETED_DOMAIN = '@deleted.invalid'
export const DELETED_NAME = 'Deleted Promoter'

export function isDeletedEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && email.toLowerCase().endsWith(DELETED_DOMAIN)
}

/** What a deleted promoter's row is overwritten with. Unique per promoter, says nothing about them. */
export function emptiedPromoter(promoterId: string) {
  return {
    full_name: DELETED_NAME,
    email: `deleted-${promoterId}${DELETED_DOMAIN}`,
    mobile: `deleted-${promoterId}`,
    date_of_birth: '1900-01-01',
    instagram: null,
    tiktok: null,
    facebook: null,
    suburb: null,
    signup_ip: null,
    promoter_code: null,
    marketing_consent: false,
    status: 'suspended',
    user_id: null,
  }
}

export interface Outstanding {
  /** Cash approved and not yet paid: still paid after deletion. */
  cashCents: number
  /** Credit approved and not yet added to their Luna VIP account: given up. */
  creditCents: number
}

/** Approved payouts not yet settled. Zero for both when the pay tables are not there. */
export async function loadOutstanding(db: Db, promoterId: string): Promise<Outstanding> {
  const out: Outstanding = { cashCents: 0, creditCents: 0 }
  try {
    const { data, error } = await db.from('promoter_payouts').select('pay_as, pay_cents').eq('promoter_id', promoterId).eq('status', 'approved')
    if (error) return out
    for (const r of (data ?? []) as { pay_as: string; pay_cents: number }[]) {
      if (r.pay_as === 'cash') out.cashCents += Number(r.pay_cents) || 0
      else out.creditCents += Number(r.pay_cents) || 0
    }
  } catch { /* nothing outstanding that we can see */ }
  return out
}

/** True once migration 0066 is applied. Until then the Delete card is not shown and the action refuses. */
export async function deletionReady(db: Db): Promise<boolean> {
  try {
    const { data, error } = await db.rpc('promoter_account_deletion_ready')
    return !error && data === true
  } catch {
    return false
  }
}

/** The two things done to a login. Passed in, so the steps can be tested without Supabase. */
export interface LoginCloser {
  /** Delete the login outright. False when the database refuses. */
  remove(userId: string): Promise<boolean>
  /** Empty and ban a login that could not be deleted. False when that fails too. */
  empty(userId: string, placeholderEmail: string): Promise<boolean>
}

export type DeleteResult =
  | { ok: true; keptBank: boolean; login: 'removed' | 'emptied' }
  | { ok: false; reason: 'not_found' | 'house' | 'already' | 'details_failed' | 'login_failed' }

async function quiet(run: () => PromiseLike<unknown>): Promise<void> {
  try { await run() } catch { /* a table that is not there has nothing to remove */ }
}

/**
 * Delete one promoter's account. The caller has already checked who is
 * asking and their password (src/app/account/actions.ts).
 *
 * The order matters. The details go first, in one update: if anything after
 * it fails, the person's details are already gone and what is left is a
 * login that opens nothing. Done the other way round, a failure would leave
 * their details in place with no login to come back and try again.
 */
export async function deletePromoterAccount(db: Db, login: LoginCloser, o: { promoterId: string; userId: string }): Promise<DeleteResult> {
  const { data: p } = await db.from('promoters').select('id, is_house, email, user_id').eq('id', o.promoterId).maybeSingle()
  if (!p) return { ok: false, reason: 'not_found' }
  if ((p as any).is_house) return { ok: false, reason: 'house' }
  if (isDeletedEmail((p as any).email)) return { ok: false, reason: 'already' }
  if ((p as any).user_id !== o.userId) return { ok: false, reason: 'not_found' }

  const owed = await loadOutstanding(db, o.promoterId)
  const keptBank = owed.cashCents > 0

  const emptied = emptiedPromoter(o.promoterId)
  const { error } = await db.from('promoters').update(emptied).eq('id', o.promoterId).eq('user_id', o.userId)
  if (error) return { ok: false, reason: 'details_failed' }

  await quiet(() => db.from('promoter_push_devices').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('promoter_offer_prefs').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('promoter_message_recipients').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('promoter_pay_choices').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('promoter_share_points').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('admin_notes').delete().eq('promoter_id', o.promoterId))
  if (!keptBank) await quiet(() => db.from('promoter_pay_details').delete().eq('promoter_id', o.promoterId))
  await quiet(() => db.from('audit_logs').insert({
    action_type: 'promoter_account_deleted',
    promoter_id: o.promoterId,
    notes: keptBank ? 'Deleted by the promoter. Bank details kept until approved cash is paid.' : 'Deleted by the promoter.',
  }))

  if (await login.remove(o.userId)) return { ok: true, keptBank, login: 'removed' }
  if (await login.empty(o.userId, emptied.email)) return { ok: true, keptBank, login: 'emptied' }
  await quiet(() => db.from('audit_logs').insert({
    action_type: 'promoter_account_deleted_login_left',
    promoter_id: o.promoterId,
    notes: 'Details removed, but the login could not be deleted or emptied. Remove it by hand in Supabase Auth.',
  }))
  return { ok: false, reason: 'login_failed' }
}

/**
 * After cash is marked paid: remove the bank details that were being kept
 * for deleted promoters who are now owed nothing. Never throws.
 */
export async function sweepDeletedBankDetails(db: Db): Promise<number> {
  try {
    const { data: kept, error } = await db.from('promoter_pay_details').select('promoter_id, promoters!inner(email)')
      .like('promoters.email', `%${DELETED_DOMAIN}`)
    if (error || !kept?.length) return 0
    const ids = (kept as any[]).map(r => r.promoter_id as string)
    const { data: owed } = await db.from('promoter_payouts').select('promoter_id')
      .in('promoter_id', ids).eq('status', 'approved').eq('pay_as', 'cash')
    const stillOwed = new Set(((owed ?? []) as any[]).map(r => r.promoter_id as string))
    const done = ids.filter(id => !stillOwed.has(id))
    if (done.length === 0) return 0
    await db.from('promoter_pay_details').delete().in('promoter_id', done)
    return done.length
  } catch {
    return 0
  }
}
