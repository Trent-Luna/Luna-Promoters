import { createClient as createSb } from '@supabase/supabase-js'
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
 * Always asks the database, never a kept copy.
 *
 * Found going live, 14 Dec 2026: pay was switched on and these pages still
 * read "off". They are public, so nothing on them touches the visitor's
 * cookies before the switch is read, and without that Next keeps the first
 * answer it ever got and hands it back on every later visit, across deploys.
 * The promoter's own screens read the same switch after the sign-in check,
 * which is why they turned on and these did not.
 */
export const freshFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' })

function freshServiceClient() {
  return createSb(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false }, global: { fetch: freshFetch } },
  )
}

/**
 * The green and black sign-up, Login and after-apply pages are on when
 * promoter pay is on. Until then an admin, and only an admin, can look at
 * them by adding ?preview=1. Anything going wrong reading the switch leaves
 * the pages as they were.
 */
export async function joinLook(preview?: string | null): Promise<JoinLook> {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return OFF
    const pay = await loadSettings(freshServiceClient())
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
