/**
 * "One of your guests is in": deciding whether a scan at the door becomes a
 * notification, and what it says. Server only; the deciding is pure and
 * tested (door.test.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadFeed, loadSettings } from '@/lib/pay/data'
import { classifyNight, type FeedRow, type PaySettings } from '@/lib/pay/logic'
import { checkedInAlert, type CheckedIn } from './copy'
import { devicesFor, pushConfigured, sendToDevices } from './send'

type Db = SupabaseClient<any, any, any>

/** A scan older than this is history (a door phone syncing after no signal), not news. */
export const FRESH_MS = 15 * 60_000

/**
 * What to tell the promoter about one pass, from their rows for that night.
 * Null when there is nothing to tell: the pass is not theirs, not checked in,
 * or was scanned too long ago.
 *
 * `pay` is given only while promoter pay is live. Then the count is the
 * people counted toward pay, the same number their Tonight screen shows, and
 * a pass held back says why. Otherwise it is simply how many are in.
 */
export function doorNews(
  rows: FeedRow[], registrationId: string, now: number, pay: PaySettings | null,
): CheckedIn | null {
  const row = rows.find(r => r.registrationId === registrationId)
  if (!row || row.status !== 'checked_in' || !row.checkedInAt) return null
  const at = Date.parse(row.checkedInAt)
  if (!Number.isFinite(at) || now - at > FRESH_MS) return null

  const night = rows.filter(r => r.promoterId === row.promoterId && r.night === row.night)
  const people = (r: FeedRow) => Math.max(1, Math.round(r.people || 1))
  const inTonight = night.filter(r => r.status === 'checked_in' && r.checkedInAt).reduce((n, r) => n + people(r), 0)

  const out: CheckedIn = { guestName: row.guestName, venueName: row.venueName, night: row.night, people: people(row), inTonight }
  if (pay) {
    const heads = classifyNight(night, pay)
    const mine = heads.find(h => h.row.registrationId === registrationId)
    out.pay = {
      counted: mine?.counted === true,
      countedTonight: heads.filter(h => h.counted).reduce((n, h) => n + people(h.row), 0),
      reason: mine?.reason,
    }
  }
  return out
}

export type DoorPushResult =
  | { sent: number; failed: number }
  | { skipped: 'no_keys' | 'not_found' | 'house' | 'no_devices' | 'not_news' | 'already_told' | 'error' }

/**
 * Tell a promoter's phone that this pass was just scanned in. Called by the
 * door screen after a successful check-in (api/push/checked-in), never in the
 * way of it. Does the cheap checks first: most scans are for a house link or
 * a promoter with no phone registered, and stop after one or two small reads.
 */
export async function pushCheckedIn(db: Db, registrationId: string, now: number = Date.now()): Promise<DoorPushResult> {
  if (!pushConfigured()) return { skipped: 'no_keys' }
  try {
    const { data: reg } = await db.from('guest_registrations')
      .select('id, promoter_id, events(event_date)').eq('id', registrationId).maybeSingle()
    const promoterId = (reg as any)?.promoter_id as string | undefined
    const night = (reg as any)?.events?.event_date as string | undefined
    if (!promoterId || !night) return { skipped: 'not_found' }

    const devices = await devicesFor(db, promoterId)
    if (devices.length === 0) return { skipped: 'no_devices' }

    const { data: p } = await db.from('promoters').select('id, is_house, mobile, email').eq('id', promoterId).maybeSingle()
    if (!p || (p as any).is_house) return { skipped: 'house' }

    const pay = await loadSettings(db)
    const rows = await loadFeed(db, {
      from: night, to: night, promoterId,
      people: new Map([[promoterId, { mobile: (p as any).mobile ?? null, email: (p as any).email ?? null }]]),
    })
    const news = doorNews(rows, registrationId, now, pay.ready && pay.settings.live ? pay.settings : null)
    if (!news) return { skipped: 'not_news' }

    // One notification per pass, ever. The insert is the lock: a second scan
    // of the same pass, or two door phones at once, finds the row there.
    const { error: dup } = await db.from('promoter_push_sent').insert({ registration_id: registrationId, promoter_id: promoterId })
    if (dup) return { skipped: 'already_told' }

    const res = await sendToDevices(db, checkedInAlert(news), devices)
    return { sent: res.sent, failed: res.failed }
  } catch {
    return { skipped: 'error' }
  }
}
