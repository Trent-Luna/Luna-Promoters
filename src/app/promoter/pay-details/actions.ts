'use server'
import { revalidatePath } from 'next/cache'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadPayDetails, loadSettings } from '@/lib/pay/data'
import { bankKey, checkPayDetails, rowFor } from '@/lib/pay/bank'

export interface PayDetailsState { ok: boolean; message: string }

/**
 * A promoter saves where they are paid, and their ABN. Their own row only:
 * the promoter id comes from the session, never from the form. The BSB and
 * account number are sealed before they touch the database, and nothing
 * typed here is ever logged or sent back.
 */
export async function savePayDetails(_prev: PayDetailsState, formData: FormData): Promise<PayDetailsState> {
  const s = await getSession()
  if (!s || !hasRole(s, 'promoter') || !s.promoterId) return { ok: false, message: 'Sign in again to save your details.' }

  const key = bankKey()
  const db = createServiceClient()
  const [pay, details] = await Promise.all([loadSettings(db), loadPayDetails(db, s.promoterId)])
  if (!pay.ready || !pay.settings.live) return { ok: false, message: "Promoter pay isn't switched on yet." }
  // No key, no save: bank details are never stored readable.
  if (!key || !details.ready) return { ok: false, message: "Bank details can't be saved just yet. Luna is still setting this up; try again soon." }

  const checked = checkPayDetails({
    accountName: formData.get('account_name'), bsb: formData.get('bsb'), account: formData.get('account'),
    abn: formData.get('abn'), noAbn: formData.get('no_abn') === 'on',
  })
  if (!checked.ok) return { ok: false, message: checked.error }

  const { error } = await db.from('promoter_pay_details').upsert(rowFor(s.promoterId, checked, key, new Date()), { onConflict: 'promoter_id' })
  if (error) return { ok: false, message: "Your details couldn't be saved. Nothing was changed; try again." }
  revalidatePath('/promoter/pay-details')
  revalidatePath('/promoter/earnings')
  return { ok: true, message: 'Saved. Your cash will be paid to this account.' }
}
