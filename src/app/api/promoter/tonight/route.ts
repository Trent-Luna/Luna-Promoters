import { NextResponse } from 'next/server'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadSettings } from '@/lib/pay/data'
import { buildPromoterView, tonightWithBoard } from '@/lib/pay/view'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Tonight's count for the live screen, asked for every 15 seconds, with the
 * leaderboards (first name and initial only, the same for every promoter).
 * A promoter gets their own and nobody else's: the id comes from their
 * session, never from the request. Only an admin may name a promoter (?as=).
 */
export async function GET(req: Request) {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'signed_out' }, { status: 401 })
  const as = new URL(req.url).searchParams.get('as')
  const preview = hasRole(s, 'admin') && !!as && UUID.test(as)
  const promoterId = preview ? as! : hasRole(s, 'promoter') ? s.promoterId : null
  if (!promoterId) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const db = createServiceClient()
  const pay = await loadSettings(db)
  if (!pay.ready || !(pay.settings.live || preview)) return NextResponse.json({ error: 'not_live' }, { status: 404 })
  try {
    const view = await buildPromoterView(db, promoterId, pay.settings)
    if (!view) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    return NextResponse.json(await tonightWithBoard(db, view), { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 })
  }
}
