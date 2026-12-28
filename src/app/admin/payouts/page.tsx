import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Banner, BannerText, CellStack, EmptyRow, Stat, Td, Th, TierBadge } from '@/components/ui'
import { buildAdminWeek, type AdminLine } from '@/lib/pay/admin'
import { loadPayDetails, loadSettings } from '@/lib/pay/data'
import { HELD_WORD, addDays, clockLabel, money, nightLabel, payDay, pointsLabel, weekStartOf } from '@/lib/pay/logic'
import { vipLinked } from '@/lib/pay/vip'
import { approveWeek, markCashPaid, saveRates, sendAllPoints, setLive, settle } from './actions'

export const dynamic = 'force-dynamic'

const VIP_WORD: Record<string, string> = {
  no_member: 'No Luna VIP account under their email',
  not_verified: "Luna VIP email not confirmed",
  failed: "Couldn't reach the Luna VIP app",
}

function status(r: NonNullable<AdminLine['row']>): string {
  if (r.status === 'rolled') return 'Rolled into next week'
  if (r.status === 'carried') return 'Added to a later week'
  if (r.status === 'paid') return r.vip_status === 'sent' ? 'Points added' : r.pay_as === 'credit' ? 'Credit issued' : 'Paid'
  return r.vip_status ? VIP_WORD[r.vip_status] ?? 'To pay' : 'To pay'
}

export default async function Payouts({ searchParams }: { searchParams?: { week?: string; note?: string } }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')

  const db = createServiceClient()
  const pay = await loadSettings(db)
  const cur = pay.settings
  let w: Awaited<ReturnType<typeof buildAdminWeek>> | null = null
  let failed = false
  try { w = await buildAdminWeek(db, cur, searchParams?.week) } catch { failed = true }
  const linked = vipLinked()
  const bankDetails = (await loadPayDetails(db)).rows
  const note = typeof searchParams?.note === 'string' ? searchParams.note.slice(0, 300) : ''

  if (!w) {
    return (
      <AppShell nav={ADMIN_NAV} current="/admin/payouts" title="Payouts">
        <div className="card p-6">{failed ? "The week couldn't be read just now. Reload to try again." : ''}</div>
      </AppShell>
    )
  }
  const ws = w.settings
  const thisWeek = weekStartOf(w.today)
  const toPayCash = w.lines.some(l => l.row?.status === 'approved' && l.row.pay_as === 'cash')
  const toSend = w.lines.some(l => l.row?.status === 'approved' && l.row.pay_as === 'credit' && l.row.vip_points)
  const asPoints = ws.creditAsVipPoints

  return (
    <AppShell nav={ADMIN_NAV} current="/admin/payouts" title="Payouts"
      subtitle="What each promoter earned for the week, and how they are paid. Weeks run Monday to Sunday.">
      {note && <div className="mb-4"><Banner><BannerText title={note} /></Banner></div>}

      {!pay.ready && (
        <div className="mb-4"><Banner><BannerText title="Promoter pay isn't set up on the database yet"
          sub="Migration 0063_promoter_pay.sql hasn't been applied. Until it is, this page shows what the week would come to on the standard rates, and nothing can be approved or switched on." /></Banner></div>
      )}

      {/* the switch */}
      <div className="card p-5 mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="font-semibold">{cur.live ? 'Promoter pay is on' : 'Promoter pay is off'}</div>
          <div className="text-sm text-luna-muted mt-1">
            {cur.live ? 'Promoters see the new app: Tonight live, their earnings and their booths.' : 'Promoters see the dashboard they have always had. Nobody is earning yet. Use "View as" on a row to see the new app as that promoter.'}
          </div>
          <div className="text-sm text-luna-muted mt-1">
            Luna VIP link: {linked ? 'connected. Credit is added as points in the promoter\'s Luna VIP app.' : 'not connected. Until it is, credit has to be issued by hand.'}
          </div>
        </div>
        {pay.ready && (
          <form action={setLive}>
            <input type="hidden" name="week" value={w.weekStart} />
            <input type="hidden" name="live" value={cur.live ? '0' : '1'} />
            <button className={cur.live ? 'btn-ghost' : 'btn-gold'}>{cur.live ? 'Switch off' : 'Switch on'}</button>
          </form>
        )}
      </div>

      {/* week */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Link href={`/admin/payouts?week=${addDays(w.weekStart, -7)}`} className="btn-ghost !py-2 !px-3 text-sm">Earlier</Link>
          <div className="px-2">
            <div className="font-semibold">{nightLabel(w.weekStart)} to {nightLabel(w.weekEnd)}</div>
            <div className="text-xs text-luna-muted">
              {w.approved ? 'Approved' : w.finished ? 'Finished, ready to approve' : `In progress. Paid ${nightLabel(payDay(w.weekStart))}`}
            </div>
          </div>
          {w.weekStart < thisWeek && <Link href={`/admin/payouts?week=${addDays(w.weekStart, 7)}`} className="btn-ghost !py-2 !px-3 text-sm">Later</Link>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/admin/payouts/export?week=${w.weekStart}`} className="btn-ghost !py-2 !px-3 text-sm">Export CSV</a>
          {toPayCash && (
            <form action={markCashPaid}><input type="hidden" name="week" value={w.weekStart} />
              <button className="btn-ghost !py-2 !px-3 text-sm">Mark all cash paid</button></form>
          )}
          {toSend && asPoints && linked && (
            <form action={sendAllPoints}><input type="hidden" name="week" value={w.weekStart} />
              <button className="btn-ghost !py-2 !px-3 text-sm">Send all points</button></form>
          )}
          {pay.ready && w.finished && !w.approved && (
            <form action={approveWeek}><input type="hidden" name="week" value={w.weekStart} />
              {!w.boothsAvailable && <input type="hidden" name="without_booths" value="1" />}
              <button className={w.boothsAvailable ? 'btn-gold !py-2 !px-4 text-sm' : 'btn-ghost !py-2 !px-3 text-sm'}>
                {w.lines.length === 0 ? 'Close this week: nobody earned' : w.boothsAvailable ? 'Approve this week' : 'Approve without booth commission'}
              </button></form>
          )}
        </div>
      </div>

      {pay.ready && cur.live && w.alsoWaiting.length > 0 && (
        <div className="mb-4 card p-4">
          <div className="font-semibold">{w.alsoWaiting.length === 1 ? 'Another week is' : `${w.alsoWaiting.length} other weeks are`} waiting to be approved</div>
          <div className="mt-1 text-sm text-luna-muted">Nobody is paid, and small amounts don&apos;t roll over, until a week is approved. Do the oldest first.</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {w.alsoWaiting.map(x => (
              <Link key={x} href={`/admin/payouts?week=${x}`} className="btn-ghost !py-2 !px-3 text-sm">Week of {nightLabel(x)}</Link>
            ))}
          </div>
        </div>
      )}

      {!w.boothsAvailable && (
        <div className="mb-4"><Banner><BannerText title="Booths couldn't be read from Reservations"
          sub="The figures below leave booth commission out. Reload to try again before approving: a week approved now is final and pays no booth commission." /></Banner></div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label="Guests paid for" value={w.totals.heads} />
        <Stat label="Earned this week" value={money(w.totals.earnedCents)} accent />
        <Stat label="Cash to pay" value={money(w.totals.cashCents)} sub={w.totals.rolledCents ? `${money(w.totals.rolledCents)} rolls to next week` : undefined} />
        <Stat label={asPoints ? 'As Luna VIP points' : 'As venue credit'} value={asPoints ? pointsLabel(w.totals.points) : money(w.totals.creditCents)}
          sub={asPoints ? `worth ${money(w.totals.creditCents)}` : undefined} />
      </div>

      <div className="card p-2 sm:p-4">
        <table className="w-full text-sm table-stack">
          <thead>
            <tr>
              <Th>Promoter</Th><Th className="text-right">In</Th><Th className="text-right">Heads</Th><Th className="text-right">Milestones</Th>
              <Th className="text-right">Booths</Th><Th className="text-right">Total</Th><Th>Paid as</Th><Th className="text-right">To pay</Th><Th>Status</Th><Th />
            </tr>
          </thead>
          <tbody>
            {w.lines.length === 0 && <EmptyRow colSpan={10}>No promoter has a guest counted or a booth this week.</EmptyRow>}
            {w.lines.map(l => {
              const r = l.row
              const as = r ? r.pay_as : l.choice
              const rolls = r ? r.status === 'rolled' || r.status === 'carried' : l.payout.rolls
              const pts = r ? r.vip_points : l.points
              const total = (r ? r.total_cents : l.week.totalCents) + l.carriedCents
              const bank = bankDetails.get(l.promoter.id)
              const bankWord = bank ? `Bank ending ${bank.account_tail} · ${bank.abn_status === 'has' ? 'ABN on file' : 'no ABN'}` : as === 'cash' ? 'No bank details yet' : null
              return (
                <tr key={l.promoter.id} className="border-t border-white/[0.06]">
                  <Td lead>
                    <CellStack primary={<span className="inline-flex items-center gap-2">{l.promoter.name} <TierBadge tier={l.tier} /></span>}
                      secondary={`${l.promoter.code}${l.promoter.category && l.promoter.category !== 'promoter' ? ` · ${l.promoter.category}` : ''}`} />
                    {bankWord && <div className={`text-xs ${bank ? 'text-luna-muted' : 'text-amber-300'}`}>{bankWord}</div>}
                  </Td>
                  <Td label="In" className="text-right tabular-nums">{r ? r.heads : l.week.heads}</Td>
                  <Td label="Heads" className="text-right tabular-nums">{money(r ? r.heads_cents : l.week.headsCents)}</Td>
                  <Td label="Milestones" className="text-right tabular-nums">{money(r ? r.milestones_cents : l.week.milestonesCents)}</Td>
                  <Td label="Booths" className="text-right tabular-nums">{money(r ? r.booths_cents : l.week.boothsCents)}</Td>
                  <Td label="Total" className="text-right tabular-nums font-semibold">
                    {money(total)}{l.carriedCents > 0 && <div className="text-xs font-normal text-luna-muted">incl. {money(l.carriedCents)} rolled over</div>}
                  </Td>
                  <Td label="Paid as" className="whitespace-nowrap">{as === 'cash' ? 'Cash' : asPoints ? 'Luna VIP points' : 'Venue credit'}</Td>
                  <Td label="To pay" className="text-right tabular-nums font-semibold">
                    {rolls ? <span className="font-normal text-luna-muted">Rolls over</span>
                      : as === 'credit' && pts ? <>{pointsLabel(pts)} pts<div className="text-xs font-normal text-luna-muted">{money(r ? r.pay_cents : l.payout.payCents)}</div></>
                      : money(r ? r.pay_cents : l.payout.payCents)}
                  </Td>
                  <Td label="Status">
                    <span className={r?.status === 'paid' ? 'text-emerald-400' : r?.vip_status && r.status === 'approved' ? 'text-amber-300' : 'text-luna-muted'}>
                      {r ? status(r) : rolls ? `Under ${money(ws.minCashCents)}: rolls over` : 'Not approved yet'}
                    </span>
                  </Td>
                  <Td end>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {r?.status === 'approved' && (
                        <form action={settle}>
                          <input type="hidden" name="week" value={w.weekStart} /><input type="hidden" name="id" value={r.id} />
                          {as === 'credit' && r.vip_points && asPoints
                            ? (linked
                              ? <button className="btn-ghost !py-1.5 !px-3 text-xs">Send points</button>
                              : <button name="by_hand" value="1" className="btn-ghost !py-1.5 !px-3 text-xs">Issued by hand</button>)
                            : <button className="btn-ghost !py-1.5 !px-3 text-xs">Mark paid</button>}
                        </form>
                      )}
                      <Link href={`/promoter?as=${l.promoter.id}`} className="whitespace-nowrap text-xs text-luna-gold hover:underline">View as</Link>
                    </div>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* held back */}
      <details className="card p-5 mt-5">
        <summary className="cursor-pointer font-semibold">Held back by the rules ({w.held.length})</summary>
        <p className="text-sm text-luna-muted mt-2">Guests who were checked in but not paid for, and why. Nothing here needs doing: it is here so a promoter&apos;s question can be answered.</p>
        <div className="mt-3 divide-y divide-white/[0.06]">
          {w.held.length === 0 && <div className="py-3 text-sm text-luna-muted">Nothing held back this week.</div>}
          {w.held.slice(0, 300).map(({ promoter, head }) => (
            <div key={head.row.registrationId} className="py-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span><span className="font-medium">{head.row.guestName}</span> <span className="text-luna-muted">on {promoter.name}&apos;s list</span></span>
              <span className="text-luna-muted">{nightLabel(head.row.night)}, in {clockLabel(head.row.checkedInAt!)} · {head.reason ? HELD_WORD[head.reason] : ''}</span>
            </div>
          ))}
          {w.held.length > 300 && <div className="py-3 text-sm text-luna-muted">And {w.held.length - 300} more.</div>}
        </div>
      </details>

      {/* rates */}
      <details className="card p-5 mt-5">
        <summary className="cursor-pointer font-semibold">Rates and rules</summary>
        <p className="text-sm text-luna-muted mt-2">
          Changes start the following Monday. A week already under way keeps the rates it started with.
        </p>
        <form action={saveRates} className="mt-4 grid gap-5">
          <input type="hidden" name="week" value={w.weekStart} />
          <fieldset className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <legend className="label">Per guest checked in, by tier ($)</legend>
            {(['bronze', 'silver', 'gold', 'elite'] as const).map(t => (
              <label key={t} className="block"><span className="label capitalize">{t}</span>
                <input className="input" name={`rate_${t}`} inputMode="decimal" defaultValue={(cur.rateCents[t] / 100).toFixed(2)} /></label>
            ))}
          </fieldset>
          <fieldset className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <legend className="label">Night milestones: guests in on one night, and the bonus ($). Leave a row blank to drop it.</legend>
            {[0, 1, 2].map(i => (
              <div key={i} className="grid grid-cols-2 gap-2">
                <label className="block"><span className="label">Guests in</span>
                  <input className="input" name={`m${i + 1}_at`} inputMode="numeric" defaultValue={cur.milestones[i]?.at ?? ''} /></label>
                <label className="block"><span className="label">Bonus</span>
                  <input className="input" name={`m${i + 1}_amount`} inputMode="decimal" defaultValue={cur.milestones[i] ? (cur.milestones[i].cents / 100).toFixed(2) : ''} /></label>
              </div>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="block"><span className="label">Booth commission (%)</span>
              <input className="input" name="booth_pct" inputMode="decimal" defaultValue={cur.boothPct} /></label>
            <label className="block"><span className="label">Credit is worth this much more (%)</span>
              <input className="input" name="credit_bonus_pct" inputMode="numeric" defaultValue={cur.creditBonusPct} /></label>
            <label className="block"><span className="label">Smallest cash payout ($)</span>
              <input className="input" name="min_cash" inputMode="decimal" defaultValue={(cur.minCashCents / 100).toFixed(2)} /></label>
            <label className="block"><span className="label">Luna VIP points per $1 of credit</span>
              <input className="input" name="vip_points_per_dollar" inputMode="numeric" defaultValue={cur.vipPointsPerDollar} /></label>
            <label className="block"><span className="label">Sign up at least this many minutes before the scan</span>
              <input className="input" name="signup_gap_minutes" inputMode="numeric" defaultValue={cur.signupGapMinutes} /></label>
            <label className="block"><span className="label">Tier looks back this many days</span>
              <input className="input" name="tier_window_days" inputMode="numeric" defaultValue={cur.tierWindowDays} /></label>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
            <span className="text-luna-muted">Who earns:</span>
            <label className="inline-flex items-center gap-2"><input type="checkbox" name="earn_promoters" defaultChecked={cur.earn.promoter} /> Promoters</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" name="earn_djs" defaultChecked={cur.earn.dj} /> DJs</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" name="earn_staff" defaultChecked={cur.earn.staff} /> Staff</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" name="credit_as_vip_points" defaultChecked={cur.creditAsVipPoints} /> Pay credit as Luna VIP points</label>
          </div>
          <p className="text-xs text-luna-muted">
            The Luna VIP app redeems 100 points for $1 at the till, so 100 points per $1 makes $30 of credit worth $30 at the bar. The house links never earn.
          </p>
          <div><button className="btn-gold" disabled={!pay.ready}>Save rates and rules</button></div>
        </form>
      </details>
    </AppShell>
  )
}
