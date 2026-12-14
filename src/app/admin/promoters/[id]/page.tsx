import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { EmptyRow, Stat, Td, Th, TierBadge } from '@/components/ui'
import { loadPayDetails, loadSettings } from '@/lib/pay/data'
import { formatAbn } from '@/lib/pay/bank'
import { classifyNight, clockLabel, money, nightLabel, pointsLabel, type FeedRow } from '@/lib/pay/logic'
import { buildPromoterView } from '@/lib/pay/view'
import { fmtDate } from '@/lib/format'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function Row({ left, sub, right }: { left: React.ReactNode; sub?: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07] first:border-0">
      <div className="min-w-0">
        <div className="truncate">{left}</div>
        {sub && <div className="text-xs text-luna-muted truncate">{sub}</div>}
      </div>
      <div className="shrink-0 text-right tabular-nums">{right}</div>
    </div>
  )
}

/**
 * One promoter, on one page: their nights, booths, payouts, tier and pay
 * details (Trent, 14 Dec 2026, on the back end mock-ups: "yes go ahead!").
 * Admins only. Read-only: approving, pausing and notes stay on the list.
 */
export default async function AdminPromoter({ params }: { params: { id: string } }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')
  if (!UUID.test(params.id)) notFound()

  // Check-in times are admin-only under RLS; the admin check above is the gate for this client.
  const db = createServiceClient()
  const pay = await loadSettings(db)
  const [view, { data: who }, details] = await Promise.all([
    buildPromoterView(db, params.id, pay.settings),
    db.from('promoters').select('email, mobile, instagram, suburb, status, created_at, last_registration_at').eq('id', params.id).maybeSingle(),
    loadPayDetails(db, params.id),
  ])
  if (!view || !who) notFound()

  const p = view.promoter
  const set = view.settings
  const bank = details.rows.get(p.id)
  const live = pay.ready && pay.settings.live

  // Nights up to tonight, newest first, each counted by the same rules as pay.
  const byNight = new Map<string, FeedRow[]>()
  for (const r of view.rows) {
    if (r.night > view.today) continue
    const l = byNight.get(r.night); if (l) l.push(r); else byNight.set(r.night, [r])
  }
  const nights = [...byNight.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([night, rows]) => {
    const heads = classifyNight(rows, set)
    const onList = rows.reduce((a, r) => a + r.people, 0)
    const counted = heads.filter(h => h.counted).reduce((a, h) => a + h.row.people, 0)
    return { night, venues: [...new Set(rows.map(r => r.venueName).filter(Boolean))].join(', '), onList, counted, held: heads.filter(h => !h.counted).length }
  })
  const onList = nights.reduce((a, n) => a + n.onList, 0)
  const counted = nights.reduce((a, n) => a + n.counted, 0)
  const paid = view.payouts.filter(x => x.status === 'paid')
  const paidCents = paid.reduce((a, x) => a + x.total_cents, 0)
  const t = view.tonight

  return (
    <AppShell nav={ADMIN_NAV} current="/admin/promoters" eyebrow="People · Promoters" title={p.name}
      subtitle={<>{p.code ? `/p/${p.code}` : 'No link yet'} · {p.category ?? 'promoter'} · {who.status}{p.isHouse ? ' · house link' : ''}</>}
      right={
        <>
          <Link href="/admin/promoters" className="btn-ghost !py-2 !px-3 text-sm">All promoters</Link>
          {pay.ready && <Link href={`/promoter?as=${p.id}`} className="btn-gold !py-2 !px-3 text-sm">View as {p.name.split(' ')[0]}</Link>}
        </>
      }>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label={`In, last ${set.tierWindowDays} days`} value={t.tierCount} sub="Guests counted, by the pay rules" />
        <Stat label="Turned up" value={onList > 0 ? `${Math.round((counted / onList) * 100)}%` : 'No lists yet'} sub={`${counted} in of ${onList} on their lists, last five weeks`} />
        <Stat label={live ? 'Earned this week' : 'This week would earn'} value={view.earns ? money(view.week.totalCents) : 'Not paid'} accent={view.earns}
          sub={view.earns ? `Heads ${money(view.week.headsCents)}, milestones ${money(view.week.milestonesCents)}, booths ${money(view.week.boothsCents)}` : 'Staff and house links are counted, not paid'} />
        <Stat label="Paid so far" value={money(paidCents)} sub={paid.length ? `${paid.length} ${paid.length === 1 ? 'week' : 'weeks'} paid` : live ? 'Nothing paid yet' : 'Promoter pay is off'} />
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4 mt-4 items-start">
        <div className="grid gap-4 min-w-0">
          <div className="card p-2 sm:p-4">
            <h2 className="font-bold px-3 pt-2 pb-1">Nights</h2>
            <table className="w-full text-sm table-stack">
              <thead><tr><Th>Night</Th><Th>Venue</Th><Th className="text-right">On list</Th><Th className="text-right">In</Th><Th className="text-right">Turned up</Th><Th className="text-right">Not counted</Th></tr></thead>
              <tbody>
                {nights.length === 0 && <EmptyRow colSpan={6}>No guests on a list in the last five weeks.</EmptyRow>}
                {nights.slice(0, 12).map(n => (
                  <tr key={n.night} className="border-t border-white/[0.06]">
                    <Td lead className="font-semibold whitespace-nowrap">{nightLabel(n.night)}</Td>
                    <Td label="Venue" className="text-luna-muted">{n.venues}</Td>
                    <Td label="On list" className="text-right tabular-nums">{n.onList}</Td>
                    <Td label="In" className="text-right tabular-nums">{n.counted}</Td>
                    <Td label="Turned up" className="text-right tabular-nums">{n.onList ? `${Math.round((n.counted / n.onList) * 100)}%` : ''}</Td>
                    <Td label="Not counted" className="text-right tabular-nums text-luna-muted">{n.held || ''}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card p-5">
            <h2 className="font-bold mb-2">Booths, this week and last</h2>
            {!view.booths.available && <p className="text-sm text-luna-muted">Booths couldn&apos;t be read from Reservations just now.</p>}
            {view.booths.available && view.week.booths.length + view.lastWeek.booths.length === 0 && <p className="text-sm text-luna-muted">No booths booked with their code.</p>}
            {[...view.week.booths, ...view.lastWeek.booths].map(b => (
              <Row key={b.reference} left={<span className="font-semibold">{b.guestName}{b.boothName ? ` · ${b.boothName}` : ''}</span>}
                sub={`${nightLabel(b.night)} · ${b.venueName} · ${money(b.prepaidCents)} prepaid · ${b.dead ? 'cancelled' : b.arrivedAt ? `arrived ${clockLabel(b.arrivedAt)}` : 'not arrived'}`}
                right={b.dead ? <span className="text-luna-muted">Nothing</span> : <span className={b.earned ? 'text-luna-gold' : 'text-luna-muted'}>{money(b.cents)}</span>} />
            ))}
          </div>

          <div className="card p-5">
            <h2 className="font-bold mb-2">Payouts</h2>
            {view.payouts.length === 0 && <p className="text-sm text-luna-muted">{live ? 'No week has been approved for them yet.' : 'Promoter pay is off, so nothing has been approved.'}</p>}
            {view.payouts.map(x => (
              <Row key={x.id} left={<span className="font-semibold">Week of {nightLabel(x.week_start)}</span>}
                sub={x.status === 'rolled' ? 'Under the smallest payout: rolled into the next week' : x.status === 'carried' ? 'Added to a later week'
                  : x.pay_as === 'credit' ? (x.vip_status === 'sent' ? `${pointsLabel(x.vip_points ?? 0)} Luna VIP points added` : `Credit, ${x.status === 'paid' ? 'issued' : 'to send'}`)
                  : `Cash, ${x.status === 'paid' ? 'paid' : 'to pay'}`}
                right={money(x.total_cents)} />
            ))}
          </div>
        </div>

        <div className="grid gap-4 min-w-0">
          <div className="card p-5">
            <h2 className="font-bold mb-3">Tier</h2>
            <div className="flex items-center justify-between gap-3">
              <TierBadge tier={t.tier} />
              {view.earns && <span className="text-luna-gold tabular-nums">{money(t.rateCents)} a head</span>}
            </div>
            <p className="text-xs leading-relaxed text-luna-muted mt-3">
              {t.tierCount} {t.tierCount === 1 ? 'guest' : 'guests'} in over the last {set.tierWindowDays} days.{' '}
              {t.nextTier ? `${t.nextTier.toGo} more for ${t.nextTier.name}.` : t.tier === 'elite' ? 'Elite is by invitation.' : 'Top of the ladder.'}
            </p>
          </div>

          <div className="card p-5">
            <h2 className="font-bold mb-2">Getting paid</h2>
            {!details.ready && <p className="text-sm text-luna-muted">Bank details aren&apos;t set up on the database yet.</p>}
            {details.ready && (
              <>
                <Row left="Bank account" sub={bank?.account_name} right={bank ? `ending ${bank.account_tail}` : <span className="text-amber-300">None yet</span>} />
                <Row left="ABN" right={bank ? (bank.abn ? formatAbn(bank.abn) : 'None given') : <span className="text-luna-muted">—</span>} />
                <Row left="This week paid as" right={view.choice === 'cash' ? 'Cash' : set.creditAsVipPoints ? 'Luna VIP points' : 'Venue credit'} />
              </>
            )}
          </div>

          <div className="card p-5">
            <h2 className="font-bold mb-2">About</h2>
            <Row left="Mobile" right={who.mobile || '—'} />
            <Row left="Email" right={<span className="break-all">{who.email || '—'}</span>} />
            {who.instagram && <Row left="Instagram" right={who.instagram} />}
            {who.suburb && <Row left="Suburb" right={who.suburb} />}
            <Row left="Joined" right={who.created_at ? fmtDate(who.created_at) : '—'} />
            <Row left="Last guest signed up" right={who.last_registration_at ? fmtDate(who.last_registration_at) : 'Never'} />
          </div>
        </div>
      </div>
    </AppShell>
  )
}
