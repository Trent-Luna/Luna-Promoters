'use server'
import { revalidatePath } from 'next/cache'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { saveOfferPref } from '@/lib/push/offers'

/**
 * A promoter switches Offers from Luna on or off. Their own switch only: the
 * promoter id comes from the session, never from the page.
 */
export async function answerOffers(on: boolean): Promise<{ ok: boolean }> {
  const s = await getSession()
  if (!s || !hasRole(s, 'promoter') || !s.promoterId) return { ok: false }
  const ok = await saveOfferPref(createServiceClient(), s.promoterId, on === true)
  revalidatePath('/promoter')
  revalidatePath('/account')
  return { ok }
}
