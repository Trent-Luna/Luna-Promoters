'use server'
import { revalidatePath } from 'next/cache'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadPayWeeks, loadSettings } from '@/lib/pay/data'
import { unapprovedWeeks } from '@/lib/pay/balance'
import { tonightBrisbane, weekStartOf } from '@/lib/pay/logic'

/**
 * A promoter picks cash or credit for a week: this week, or a finished week
 * until an admin has approved it. Their own choice only: the promoter id comes from
 * the session, never from the form.
 */
export async function choosePayAs(formData: FormData): Promise<void> {
  const s = await getSession()
  if (!s || !hasRole(s, 'promoter') || !s.promoterId) return
  const payAs = String(formData.get('pay_as') || '')
  const week = String(formData.get('week') || '')
  if (payAs !== 'cash' && payAs !== 'credit') return
  const thisWeek = weekStartOf(tonightBrisbane(new Date()))

  const db = createServiceClient()
  const pay = await loadSettings(db)
  if (!pay.ready || !pay.settings.live) return
  if (week !== thisWeek && !unapprovedWeeks(await loadPayWeeks(db), thisWeek).includes(week)) return
  // Approved is final: the week has been worked out on the choice as it stood.
  const { data: done } = await db.from('promoter_payouts').select('id').eq('promoter_id', s.promoterId).eq('week_start', week).maybeSingle()
  if (done) return
  await db.from('promoter_pay_choices')
    .upsert({ promoter_id: s.promoterId, week_start: week, pay_as: payAs, chosen_at: new Date().toISOString() }, { onConflict: 'promoter_id,week_start' })
  revalidatePath('/promoter/earnings')
  revalidatePath('/promoter')
}
