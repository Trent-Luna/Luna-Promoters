import { createServiceClient } from '@/lib/supabase/server'
import { getSession, hasRole } from '@/lib/auth'
import { loadSettings } from '@/lib/pay/data'
import { DEFAULT_SETTINGS } from '@/lib/pay/logic'
import { joinDeal, type JoinDeal } from '@/lib/join'

export interface JoinLook {
  /** Show the green and black pages. False = every page renders as it always has. */
  on: boolean
  /** An admin looking ahead with ?preview=1 while pay is still off. */
  previewing: boolean
  deal: JoinDeal
}

const OFF: JoinLook = { on: false, previewing: false, deal: joinDeal(DEFAULT_SETTINGS) }

/**
 * The green and black sign-up, Login and after-apply pages are on when
 * promoter pay is on. Until then an admin, and only an admin, can look at
 * them by adding ?preview=1. Anything going wrong reading the switch leaves
 * the pages as they were.
 */
export async function joinLook(preview?: string | null): Promise<JoinLook> {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return OFF
    const pay = await loadSettings(createServiceClient())
    if (!pay.ready) return OFF
    const deal = joinDeal(pay.settings)
    if (pay.settings.live) return { on: true, previewing: false, deal }
    if (preview !== '1') return { ...OFF, deal }
    const admin = hasRole(await getSession(), 'admin')
    return { on: admin, previewing: admin, deal }
  } catch {
    return OFF
  }
}
