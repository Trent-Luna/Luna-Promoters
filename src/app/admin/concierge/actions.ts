'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSession, hasRole } from '@/lib/auth'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { cleanPoints, configFromRow } from '@/lib/concierge/points'

/**
 * Admin > Concierge. Every action runs as the signed-in admin (their own
 * Supabase client), so row level security applies and the audit triggers in
 * migration 0068 record who did it. Off, or not an admin: refused.
 */
async function ensure() {
  if (!conciergeEnabled()) throw new Error('Not found')
  const s = await getSession()
  if (!hasRole(s, 'admin')) throw new Error('Not authorised')
  return s!
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Result = { ok: boolean; error?: string }

export async function setRedemptionStatus(id: string, status: 'approved' | 'issued' | 'rejected', reference = ''): Promise<Result> {
  await ensure()
  if (!UUID.test(id) || !['approved', 'issued', 'rejected'].includes(status)) return { ok: false, error: 'bad_request' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('admin_set_redemption_status', {
    p_id: id, p_status: status, p_reference: reference.trim().slice(0, 120) || null,
  })
  if (error) return { ok: false, error: 'server' }
  const r = data as Result | null
  revalidatePath('/admin/concierge')
  return r?.ok ? { ok: true } : { ok: false, error: r?.error ?? 'server' }
}

export async function savePointsConfig(fd: FormData): Promise<Result> {
  const s = await ensure()
  const raw: Record<string, unknown> = { live: fd.get('live') === 'on' }
  for (const k of ['pts_guest_checkin', 'pts_dining_completed', 'pts_booth_completed', 'pts_ticket_paid', 'pts_guest_signup',
    'tier_bronze', 'tier_silver', 'tier_gold', 'tier_elite']) raw[k] = fd.get(k)
  const cfg = configFromRow(raw)
  const supabase = await createClient()
  const { error } = await supabase.from('concierge_points_config')
    .update({ ...cfg, updated_at: new Date().toISOString(), updated_by: s.userId }).eq('id', 1)
  if (error) return { ok: false, error: 'server' }
  revalidatePath('/admin/concierge')
  return { ok: true }
}

export async function saveReward(fd: FormData): Promise<Result> {
  await ensure()
  const id = String(fd.get('id') ?? '')
  const title = String(fd.get('title') ?? '').trim().slice(0, 80)
  const description = String(fd.get('description') ?? '').trim().slice(0, 300) || null
  const row = { title, description, points_cost: cleanPoints(fd.get('points_cost')), active: fd.get('active') === 'on' }
  if (!title) return { ok: false, error: 'title_required' }
  const supabase = await createClient()
  const { error } = id && UUID.test(id)
    ? await supabase.from('reward_catalogue').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id)
    : await supabase.from('reward_catalogue').insert(row)
  if (error) return { ok: false, error: 'server' }
  revalidatePath('/admin/concierge')
  return { ok: true }
}
