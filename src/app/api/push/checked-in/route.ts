import { NextResponse } from 'next/server'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { pushCheckedIn } from '@/lib/push/door'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The door screen calls this after it has checked a guest in, so the
 * promoter who brought them hears about it on their phone (the Luna
 * Promoters app). The check-in itself has already happened and never waits
 * on this: the door fires it and moves on (reception/console.tsx).
 *
 * Only door staff, venue managers and admins may call it, and it can only
 * ever announce a pass that really was scanned in during the last fifteen
 * minutes, once (src/lib/push/door.ts). It always answers 200 to a signed-in
 * caller: there is nothing the door could do about a notification that did
 * not go.
 */
export async function POST(req: Request) {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'signed_out' }, { status: 401 })
  if (!hasRole(s, 'admin', 'venue_manager', 'reception')) return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  let id = ''
  try { id = String(((await req.json()) as { registrationId?: unknown }).registrationId ?? '') } catch { /* below */ }
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad_request' }, { status: 422 })

  const result = await pushCheckedIn(createServiceClient(), id)
  return NextResponse.json({ ok: true, ...result })
}
