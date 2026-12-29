/**
 * Where share points are kept, and how they reach the Luna VIP app.
 * Server only: every caller has settled whose points these are from the
 * session first. Nothing here throws; until migration 0070 is applied,
 * loadShares is null and the app shows nothing about sharing for points.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendVipShare, vipLinked } from '../pay/vip'
import { SHARE_POINTS, summarise, type ShareEvent, type ShareRow, type ShareSummary } from './logic'

type Db = SupabaseClient<any, any, any>
const TABLE = 'promoter_share_points'
/** The most sent to the VIP app in one go. The rest go next time. */
const SEND_AT_ONCE = 10

export async function loadShares(db: Db, promoterId: string): Promise<ShareSummary | null> {
  try {
    const { data, error } = await db.from(TABLE).select('venue_key, night, points, vip_status')
      .eq('promoter_id', promoterId).order('created_at', { ascending: false }).limit(1000)
    return error ? null : summarise((data ?? []) as ShareRow[])
  } catch {
    return null
  }
}

/** Keep a share. 'already' when this promoter has earned for that club and night. */
export async function recordShare(db: Db, promoterId: string, e: ShareEvent): Promise<'earned' | 'already' | 'off'> {
  try {
    // The unique key decides, so two taps at once still earn once.
    const { data, error } = await db.from(TABLE).upsert(
      { promoter_id: promoterId, venue_key: e.venueKey, venue_name: e.venueName, night: e.night, points: SHARE_POINTS },
      { onConflict: 'promoter_id,venue_key,night', ignoreDuplicates: true },
    ).select('id')
    if (error) return 'off'
    return (data ?? []).length ? 'earned' : 'already'
  } catch {
    return 'off'
  }
}

/**
 * Send what this promoter has earned and not been given to their Luna VIP
 * account. Safe to repeat: the VIP app adds each share once. Stops at the
 * first answer that would be the same for the rest (no account, no link).
 */
export async function sendShares(db: Db, promoterId: string, email: string | null): Promise<number> {
  if (!email || !vipLinked()) return 0
  let sent = 0
  try {
    const { data } = await db.from(TABLE).select('id, venue_name, night, points')
      .eq('promoter_id', promoterId).or('vip_status.is.null,vip_status.neq.sent')
      .order('created_at', { ascending: true }).limit(SEND_AT_ONCE)
    for (const r of (data ?? []) as { id: string; venue_name: string; night: string; points: number }[]) {
      const a = await sendVipShare({ shareId: r.id, email, points: r.points, venue: r.venue_name, night: r.night })
      if (a.status === 'off') break
      await db.from(TABLE).update(a.status === 'sent'
        ? { vip_status: 'sent', vip_ref: a.ref ?? null, vip_sent_at: new Date().toISOString() }
        : { vip_status: a.status }).eq('id', r.id)
      if (a.status !== 'sent') break
      sent += r.points
    }
  } catch { /* what was sent is sent; the rest wait for next time */ }
  return sent
}
