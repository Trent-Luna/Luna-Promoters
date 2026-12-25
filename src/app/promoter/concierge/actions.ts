'use server'
import { createClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A concierge asks for a reward. Runs as the signed-in user, so the database
 * function request_concierge_reward (migration 0068) sees who is asking: it
 * only ever acts for their own record and checks the balance itself.
 */
export async function requestConciergeReward(rewardId: string): Promise<{ ok: boolean; error?: string }> {
  if (!conciergeEnabled()) return { ok: false, error: 'not_found' }
  if (typeof rewardId !== 'string' || !UUID.test(rewardId)) return { ok: false, error: 'not_available' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('request_concierge_reward', { p_reward: rewardId })
  if (error) return { ok: false, error: 'server' }
  const r = data as { ok?: boolean; error?: string } | null
  return r?.ok ? { ok: true } : { ok: false, error: r?.error ?? 'server' }
}
