import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { loadPointsConfig } from '@/lib/concierge/data'
import {
  ledgerKey, ledgerRowsFor, parseExternalOutcomes, registrationOutcomes, type Outcome,
} from '@/lib/concierge/points'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * Credit concierge points into the append-only ledger. Cron-ready, NOT
 * scheduled (it is not in vercel.json): run it by hand, or schedule it once
 * Trent has set the points values and switched them on.
 *
 *   POST /api/concierge/points/sync
 *   Authorization: Bearer <CRON_SECRET>
 *   body (optional): { "outcomes": [{ "code", "sourceType": "dining_booking" | "booth_booking" | "ticket",
 *                                     "sourceId", "status", "occurredAt" }] }
 *
 * Guest list check-ins are read from this app's own registrations. Bookings
 * and tickets live in the reservations app and come in the body once that app
 * records the concierge code (build spec step 2). The rules are in
 * src/lib/concierge/points.ts: count times flat points, attended / completed
 * only, once per outcome, nothing while the config is not live.
 *
 * 404 while CONCIERGE_ENABLED is off. Unlike the other cron route this one
 * refuses to run at all without CRON_SECRET set.
 */
export async function POST(req: Request) {
  if (!conciergeEnabled()) return new NextResponse(null, { status: 404 })
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'unauthorised' }, { status: 401 })
  }

  const db = createServiceClient()
  const cfg = await loadPointsConfig(db)
  if (!cfg.live) return NextResponse.json({ ok: true, skipped: 'not_live', added: 0 })

  const { data: people, error: pErr } = await db.from('promoters')
    .select('id, promoter_code').eq('category', 'concierge').eq('status', 'approved')
  if (pErr) return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  const ids = (people ?? []).map(p => p.id as string)
  if (ids.length === 0) return NextResponse.json({ ok: true, added: 0 })
  const codeToId = new Map((people ?? []).filter(p => p.promoter_code).map(p => [p.promoter_code as string, p.id as string]))

  const body = await req.json().catch(() => null)
  const outcomes: Outcome[] = parseExternalOutcomes(body, codeToId)

  const { data: regs, error: rErr } = await db.from('guest_registrations')
    .select('id, promoter_id, status, check_ins(checked_in_at)')
    .in('promoter_id', ids).eq('status', 'checked_in').limit(20000)
  if (rErr) return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  for (const r of regs ?? []) {
    const ci = Array.isArray((r as any).check_ins) ? (r as any).check_ins[0] : (r as any).check_ins
    outcomes.push(...registrationOutcomes(r.promoter_id as string, { id: r.id as string, status: r.status as string, checked_in_at: ci?.checked_in_at ?? null }))
  }

  const { data: have, error: hErr } = await db.from('concierge_points_ledger')
    .select('promoter_id, source_type, source_id').in('promoter_id', ids).limit(100000)
  if (hErr) return NextResponse.json({ ok: false, error: 'server' }, { status: 500 })
  const rows = ledgerRowsFor(outcomes, cfg, (have ?? []).map(h => ledgerKey(h as any)))

  let added = 0
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500)
    // ignoreDuplicates: ON CONFLICT DO NOTHING, so a second run, or two at once, cannot credit twice.
    const { error } = await db.from('concierge_points_ledger')
      .upsert(chunk, { onConflict: 'promoter_id,source_type,source_id', ignoreDuplicates: true })
    if (error) return NextResponse.json({ ok: false, error: 'server', added }, { status: 500 })
    added += chunk.length
  }
  return NextResponse.json({ ok: true, added })
}

export function GET() {
  return new NextResponse(null, { status: conciergeEnabled() ? 405 : 404 })
}
