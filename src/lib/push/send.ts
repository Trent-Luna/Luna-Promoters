/**
 * Getting a notification onto a promoter's phone. Server only.
 *
 * Everything here is written so that the app is unharmed when notifications
 * are not set up: until migration 0065 is applied the device table does not
 * exist and every promoter simply has no devices; until the APNS_ values are
 * in Vercel a send is a no-op that says so. Nothing throws.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { apnsConfigured, sendApns } from './apns'
import type { PushAlert } from './copy'

type Db = SupabaseClient<any, any, any>

export interface PushDevice { id: string; endpoint: string }

export interface PushSendResult {
  sent: number
  failed: number
  /** Set when nothing was attempted. */
  skipped?: 'no_keys' | 'no_devices'
}

/** An Apple device token is hex, 64 characters today and allowed to grow. */
export function looksLikeDeviceToken(s: unknown): s is string {
  return typeof s === 'string' && /^[0-9a-fA-F]{32,200}$/.test(s)
}

/** Whether a notification can reach anybody at all, without touching a key's value. */
export function pushConfigured(): boolean {
  return apnsConfigured()
}

/** Every live phone this promoter has turned notifications on for. Empty when the table is not there yet. */
export async function devicesFor(db: Db, promoterId: string): Promise<PushDevice[]> {
  try {
    const { data, error } = await db.from('promoter_push_devices')
      .select('id, endpoint').eq('promoter_id', promoterId).eq('platform', 'ios').is('failed_at', null)
    if (error) return []
    return (data ?? []) as PushDevice[]
  } catch {
    return []
  }
}

/**
 * Send one alert to a set of phones. Failures are counted, not thrown. A
 * phone Apple says is gone is marked, not removed, so it is not tried again
 * and a phone that comes back clears the mark (api/push/subscribe).
 */
export async function sendToDevices(db: Db, alert: PushAlert, devices: PushDevice[]): Promise<PushSendResult> {
  if (devices.length === 0) return { sent: 0, failed: 0, skipped: 'no_devices' }
  if (!apnsConfigured()) return { sent: 0, failed: 0, skipped: 'no_keys' }
  const res = await sendApns(alert, devices.map(d => d.endpoint))
  const dead = devices.filter(d => res.dead.includes(d.endpoint)).map(d => d.id)
  if (dead.length) {
    try {
      await db.from('promoter_push_devices').update({ failed_at: new Date().toISOString() }).in('id', dead)
    } catch { /* the next send finds them dead again */ }
  }
  return { sent: res.sent, failed: res.failed }
}
