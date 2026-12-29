import { NextResponse } from 'next/server'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadSettings } from '@/lib/pay/data'
import { tonightBrisbane } from '@/lib/pay/logic'
import { SHARE_POINTS, shareable } from '@/lib/share/logic'
import { loadShares, recordShare, sendShares } from '@/lib/share/store'
import { clubsWithPages, promoterWeek } from '@/lib/whats-on'
import { loadThisWeek } from '@/lib/whats-on-load'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * A promoter finished sharing an event: 50 Luna VIP points, once per club per
 * night, with nobody approving it (Trent, 29 Dec 2026). src/lib/share/logic.ts
 * says what the app can and can't know about a share.
 *
 * Who is being paid comes from the session, never from the request, so an
 * admin looking at a promoter can't earn for them. The event has to be one of
 * this week's posters. With no event in the body it only sends points already
 * earned that haven't reached the Luna VIP app (the Earnings tab asks for it).
 */
export async function POST(req: Request) {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'signed_out' }, { status: 401 })
  if (!hasRole(s, 'promoter') || !s.promoterId) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const body = await req.json().catch(() => null) as { venue?: unknown; night?: unknown } | null
  const db = createServiceClient()
  const pay = await loadSettings(db)
  if (!pay.ready || !pay.settings.live) return NextResponse.json({ error: 'not_live' }, { status: 404 })
  const { data: me } = await db.from('promoters').select('email, status').eq('id', s.promoterId).maybeSingle()
  if (me?.status !== 'approved') return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  let result: 'earned' | 'already' | 'none' = 'none'
  if (body?.venue !== undefined || body?.night !== undefined) {
    const [{ data: venues }, week] = await Promise.all([
      db.from('venues').select('name, slug').eq('active', true),
      loadThisWeek(),
    ])
    const event = shareable(week ? promoterWeek(week, clubsWithPages((venues ?? []) as { name: string; slug: string }[]), tonightBrisbane(new Date())) : null, body?.venue, body?.night)
    if (!event) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    const r = await recordShare(db, s.promoterId, event)
    if (r === 'off') return NextResponse.json({ error: 'unavailable' }, { status: 503 })
    result = r
  }

  const sent = await sendShares(db, s.promoterId, me.email)
  const after = await loadShares(db, s.promoterId)
  return NextResponse.json(
    { result, points: result === 'earned' ? SHARE_POINTS : 0, sent, waiting: after?.waiting ?? 0 },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
