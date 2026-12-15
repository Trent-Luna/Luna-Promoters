import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { brisbaneToday, normalise, validateApplication } from '@/lib/concierge/signup'
import { clientIp, rateLimited } from '@/lib/offcampus/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * A Luna Concierge application. 404 while CONCIERGE_ENABLED is off.
 *
 * Rate-limited per IP the same way the other public sign-ups are
 * (src/lib/offcampus/rate-limit.ts). Every rule, 18+ included, is checked
 * here whatever the browser sent, and again in the database function
 * submit_concierge_application (migration 0068), which only the service
 * role may call: there is no way round this route from the browser.
 */
export async function POST(req: Request) {
  if (!conciergeEnabled()) return new NextResponse(null, { status: 404 })

  const ip = clientIp(req)
  if (rateLimited(`concierge-signup:${ip}`, 5, 60_000)) {
    return NextResponse.json({ ok: false, error: 'rate_limited' }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    const raw = await req.json()
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('bad body')
    body = raw as Record<string, unknown>
  } catch {
    return NextResponse.json({ ok: false, error: 'missing_fields' }, { status: 400 })
  }

  const app = normalise(body)
  const problem = validateApplication(app, brisbaneToday())
  if (problem) return NextResponse.json({ ok: false, error: problem }, { status: 400 })

  const svc = createServiceClient()
  const { data, error } = await svc.rpc('submit_concierge_application', {
    p_full_name: app.full_name, p_mobile: app.mobile, p_email: app.email, p_dob: app.dob,
    p_property_name: app.property_name, p_property_type: app.property_type,
    p_position_title: app.position_title, p_suburb: app.suburb,
    p_employer_ok: app.employer_ok, p_terms: app.terms, p_contact: app.contact,
    p_ip: ip === 'unknown' ? null : ip, p_ref_code: app.ref || null,
  })
  if (error) {
    console.error('concierge signup failed', error.message)
    return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  }
  const result = data as { ok?: boolean; error?: string } | null
  if (!result?.ok) return NextResponse.json({ ok: false, error: result?.error ?? 'server' }, { status: 400 })
  return NextResponse.json({ ok: true })
}

export function GET() {
  return new NextResponse(null, { status: conciergeEnabled() ? 405 : 404 })
}
