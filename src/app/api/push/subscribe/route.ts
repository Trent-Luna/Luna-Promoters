import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { looksLikeDeviceToken } from '@/lib/push/send'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Turning notifications on for THIS phone (the Luna Promoters iPhone app).
 *
 * The app calls this once it holds an Apple device token: after the promoter
 * allows notifications, and again on every launch, because iOS reissues the
 * token after a restore or a reinstall without telling anybody. The row is
 * keyed on the token, so the same phone coming back updates its row rather
 * than adding a second one and buzzing twice.
 *
 * FILED AGAINST WHOEVER IS SIGNED IN. The promoter comes from the session,
 * never from the request, so nobody can register a phone for somebody else;
 * and a phone that signs in as a different promoter moves to them. DELETE
 * (sign-out) only ever removes a row that is already the caller's.
 *
 * Until migration 0065 is applied the table is not there and this answers
 * "not set up" without an error anybody sees.
 */
export async function POST(req: Request) {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'signed_out' }, { status: 401 })
  // Staff without a promoter profile have nothing to be told about.
  if (!s.promoterId) return NextResponse.json({ ok: true, skipped: 'no_promoter' })

  let body: { endpoint?: unknown; platform?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }) }
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : ''
  if (body.platform !== 'ios' || !looksLikeDeviceToken(endpoint)) {
    return NextResponse.json({ error: 'bad_request' }, { status: 422 })
  }

  try {
    const { error } = await createServiceClient().from('promoter_push_devices').upsert({
      promoter_id: s.promoterId,
      endpoint,
      platform: 'ios',
      user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
      last_seen_at: new Date().toISOString(),
      // A phone that comes back was not gone after all.
      failed_at: null,
    }, { onConflict: 'endpoint' })
    if (error) return NextResponse.json({ ok: false, skipped: 'not_set_up' })
  } catch {
    return NextResponse.json({ ok: false, skipped: 'not_set_up' })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request) {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'signed_out' }, { status: 401 })
  if (!s.promoterId) return NextResponse.json({ ok: true })

  let endpoint = ''
  try { endpoint = String(((await req.json()) as { endpoint?: unknown }).endpoint ?? '').trim() } catch { /* 422 below */ }
  if (!looksLikeDeviceToken(endpoint)) return NextResponse.json({ error: 'bad_request' }, { status: 422 })

  try {
    await createServiceClient().from('promoter_push_devices').delete()
      .eq('endpoint', endpoint).eq('promoter_id', s.promoterId)
  } catch { /* nothing to remove */ }
  return NextResponse.json({ ok: true })
}
