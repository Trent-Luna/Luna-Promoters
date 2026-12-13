import { NextResponse } from 'next/server'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { buildAdminWeek } from '@/lib/pay/admin'
import { loadSettings } from '@/lib/pay/data'
import { toCSV } from '@/lib/format'

export const dynamic = 'force-dynamic'

const d = (cents: number) => (cents / 100).toFixed(2)
/** Text a promoter typed (a name, "+61…") must open as text in Excel, never as a formula. */
const text = (v: string | null) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? '')

/** The week's payouts as a spreadsheet, for the bank run. Admins only. */
export async function GET(req: Request) {
  const s = await getSession()
  if (!s || !hasRole(s, 'admin')) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const db = createServiceClient()
  const pay = await loadSettings(db)
  const w = await buildAdminWeek(db, pay.settings, new URL(req.url).searchParams.get('week'))
  const rows = w.lines.map(l => {
    const r = l.row
    const rolls = r ? r.status === 'rolled' || r.status === 'carried' : l.payout.rolls
    return [
      text(l.promoter.name), text(l.promoter.code), text(l.promoter.email), text(l.promoter.mobile), l.tier,
      r ? r.heads : l.week.heads, d(r ? r.heads_cents : l.week.headsCents), d(r ? r.milestones_cents : l.week.milestonesCents),
      d(r ? r.booths_cents : l.week.boothsCents), d(l.carriedCents), d((r ? r.total_cents : l.week.totalCents) + l.carriedCents),
      r ? r.pay_as : l.choice, rolls ? '0.00' : d(r ? r.pay_cents : l.payout.payCents), (r ? r.vip_points : l.points) ?? '',
      r ? (r.status === 'approved' ? 'to pay' : r.status) : rolls ? 'will roll over' : 'not approved yet',
    ]
  })
  const csv = toCSV(['Promoter', 'Code', 'Email', 'Mobile', 'Tier', 'Guests in', 'Heads $', 'Milestones $', 'Booths $', 'Rolled over $', 'Total $',
    'Paid as', 'To pay $', 'Luna VIP points', 'Status'], rows)
  return new NextResponse(csv, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="promoter-payouts-${w.weekStart}.csv"`, 'Cache-Control': 'no-store' },
  })
}
