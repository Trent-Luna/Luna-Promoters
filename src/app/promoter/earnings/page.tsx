import Link from 'next/link'
import {
  addDays, creditPoints, creditValue, money, nightLabel, payDay, payoutFor, pointsLabel,
  type PayAs, type PaySettings, type WeekResult,
} from '@/lib/pay/logic'
import { vipMember, type VipMember } from '@/lib/pay/vip'
import { loadPayDetails, type PayoutRow } from '@/lib/pay/data'
import { SHARE_POINTS } from '@/lib/share/logic'
import { loadShares } from '@/lib/share/store'
import { loadView } from '../load'
import { Card, KV, PromoterShell } from '../shell'
import { choosePayAs } from './actions'
import { SendWaiting } from './send-waiting'

export const dynamic = 'force-dynamic'

const range = (ws: string) => `${nightLabel(ws)} to ${nightLabel(addDays(ws, 6))}`

function payoutWords(p: PayoutRow): string {
  if (p.status === 'rolled') return 'Under the smallest payout: rolled into the next week'
  if (p.status === 'carried') return 'Added to a later week'
  if (p.pay_as === 'credit') {
    if (p.vip_status === 'sent') return `${pointsLabel(p.vip_points ?? 0)} points added to your Luna VIP app`
    if (p.vip_points) return p.status === 'paid' ? `${money(p.pay_cents)} credit issued` : `${pointsLabel(p.vip_points)} Luna VIP points on the way`
    return p.status === 'paid' ? `${money(p.pay_cents)} credit issued` : `${money(p.pay_cents)} credit approved`
  }
  return p.status === 'paid' ? `${money(p.pay_cents)} paid to your bank` : `${money(p.pay_cents)} approved, on its way`
}

const VIP_NOTE: Record<VipMember, string | null> = {
  found: 'Your Luna VIP account is linked by your email. Points land there when the week is paid.',
  no_member: 'No Luna VIP account under your email yet. Join the Luna VIP app with the same email you use here and your points will land there.',
  not_verified: 'Your Luna VIP account needs its email confirmed before points can land. Open the Luna VIP app and confirm your email.',
  unknown: "Your Luna VIP account couldn't be checked just now.",
  off: null,
}

function Breakdown({ w, s, carried }: { w: WeekResult; s: PaySettings; carried: number }) {
  return (
    <div className="flex flex-col gap-1">
      <KV left={`${w.heads} ${w.heads === 1 ? 'guest' : 'guests'} checked in`} right={money(w.headsCents)} />
      <KV left={`${w.milestonesCount} night ${w.milestonesCount === 1 ? 'milestone' : 'milestones'}`} right={money(w.milestonesCents)} />
      <KV left={`Booths arrived (${s.boothPct}%)`} right={money(w.boothsCents)} />
      {carried > 0 && <KV left="Rolled over from before" right={money(carried)} />}
    </div>
  )
}

export default async function Earnings({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const s = view.settings
  const w = view.week
  const bal = view.balance
  const base = w.totalCents + view.carriedCents
  const credit = creditValue(base, s)
  const points = s.creditAsVipPoints ? creditPoints(credit, s) : null
  const cash = payoutFor(w.totalCents, view.carriedCents, 'cash', s)
  const member = s.creditAsVipPoints && !v.preview ? await vipMember(view.promoter.email) : 'off'
  const shares = await loadShares(v.db, view.promoter.id)
  const bank = (await loadPayDetails(v.db, view.promoter.id)).rows.get(view.promoter.id)
  // Newest first, and only the weeks with something in them.
  const waiting = view.waiting.filter(x => x.week.totalCents > 0).reverse()
  const creditWord = points !== null ? 'Luna VIP points' : 'Venue credit'

  const Option = ({ value, title, big, sub }: { value: PayAs; title: string; big: string; sub: string }) => {
    const on = view.choice === value
    return (
      <button type="submit" name="pay_as" value={value} disabled={v.preview} aria-pressed={on}
        className="flex flex-col items-stretch justify-start rounded-[16px] p-3.5 text-left"
        style={on ? { background: 'rgba(198,244,50,0.10)', boxShadow: 'inset 0 0 0 2px var(--sc-lime)' } : { background: '#1d1d24', boxShadow: 'inset 0 0 0 1px var(--sc-line)' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="sc-lab" style={on ? { color: 'var(--sc-lime)' } : undefined}>{title}</span>
          {on && <span className="sc-pill sc-pill-in">Chosen</span>}
        </div>
        <div className="sc-num mt-2 text-[30px]">{big}</div>
        <div className="sc-muted mt-1 text-[13px] leading-[18px]">{sub}</div>
      </button>
    )
  }

  return (
    <PromoterShell current="/promoter/earnings" q={v.q} tier={view.tonight.tier} rateCents={view.earns ? view.tonight.rateCents : 0} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Earnings</h1>

      {!view.earns && (
        <Card label="Your link"><p className="m-0">Staff links count guests but aren&apos;t paid per head. Your count is on the Tonight tab.</p></Card>
      )}

      {shares && (
        <Card label="Points for sharing">
          <KV left="Earned so far" right={`${pointsLabel(shares.total)} pts`} strong lime />
          {shares.waiting > 0 && <KV left="Waiting to go to your Luna VIP app" right={`${pointsLabel(shares.waiting)} pts`} />}
          <p className="sc-muted m-0 mt-2 text-[13px] leading-[18px]">
            {SHARE_POINTS} Luna VIP points for each event you share from <Link className="sc-link" href={`/promoter/whats-on${v.q}`}>What&apos;s On</Link>, once per club per night. They go to the Luna VIP account under the same email you use here, on top of your pay.
          </p>
          {shares.waiting > 0 && !v.preview && <SendWaiting />}
        </Card>
      )}

      {view.earns && (
        <>
          <section className="sc-card" aria-label="Your balance">
            <div className="sc-lab">Your balance</div>
            <div className="sc-num sc-lime mt-2 text-[72px]">{money(bal.totalCents)}</div>
            <div className="sc-rule mt-3 flex flex-col gap-1 pt-3">
              <KV left="This week so far" right={money(bal.thisWeekCents)} />
              {bal.waitingCents > 0 && <KV left="Earlier weeks, being checked" right={money(bal.waitingCents)} />}
              {bal.rolledCents > 0 && <KV left="Rolled over from before" right={money(bal.rolledCents)} />}
              {bal.onWayCents > 0 && <KV left="Approved, on its way" right={money(bal.onWayCents)} />}
            </div>
            <p className="sc-muted m-0 mt-3 text-[13px] leading-[18px]">Everything you&apos;ve earned and haven&apos;t been paid yet. It only goes down when you&apos;re paid.</p>
            {!view.booths.available && (
              <p className="sc-coral m-0 mt-2 text-[13px] leading-[18px]">Booths couldn&apos;t be checked just now, so booth commission is missing from these figures.</p>
            )}
          </section>

          <Card label={`This week · ${range(view.weekStart)}`}>
            <Breakdown w={w} s={s} carried={0} />
            <div className="sc-rule mt-2 pt-2"><KV left="So far" right={money(w.totalCents)} strong lime /></div>
            {w.boothsPendingCents > 0 && (
              <p className="sc-muted m-0 mt-3 text-[13px]">{money(w.boothsPendingCents)} more in booths if they arrive.</p>
            )}
          </Card>

          <Card label="How do you want it?">
            {view.carriedCents > 0 && (
              <p className="sc-muted m-0 mb-3 text-[13px] leading-[18px]">This week, with {money(view.carriedCents)} from earlier weeks that was too small to pay on its own.</p>
            )}
            <form action={choosePayAs} className="grid grid-cols-2 gap-2">
              <input type="hidden" name="week" value={view.weekStart} />
              <Option value="cash" title="Cash" big={money(base)}
                sub={cash.rolls ? `Under ${money(s.minCashCents)}: rolls into next week` : `To your bank on ${nightLabel(payDay(view.weekStart))}`} />
              <Option value="credit" title={creditWord} big={points !== null ? `${pointsLabel(points)} pts` : money(credit)}
                sub={points !== null ? `Worth ${money(credit)} at the bar, booths and entry: ${s.creditBonusPct}% more than cash` : `${s.creditBonusPct}% more than cash, for booths and entry`} />
            </form>
            <p className="m-0 mt-3 text-[14px] leading-[20px]">
              {bank
                ? <>Cash goes to your account ending {bank.account_tail}{bank.abn_status === 'none' ? ' (no ABN given)' : ''}. </>
                : <span className={view.choice === 'cash' ? 'sc-coral' : 'sc-muted'}>No bank details yet, so cash can&apos;t be paid. </span>}
              <Link className="sc-link" href={`/promoter/pay-details${v.q}`}>{bank ? 'Change' : 'Add your bank details and ABN'}</Link>
            </p>
            {VIP_NOTE[member] && <p className="sc-muted m-0 mt-3 text-[13px] leading-[18px]">{VIP_NOTE[member]}</p>}
            <p className="sc-muted m-0 mt-2 text-[13px] leading-[18px]">
              You can change this any time until Luna has checked the week. <Link className="sc-link" href={`/promoter/how-you-earn${v.q}`}>How you earn</Link>
            </p>
          </Card>

          <Card label="Night by night">
            {w.nights.every(n => n.inCount === 0 && n.onList === 0) && <p className="sc-muted m-0">Nothing yet this week.</p>}
            {w.nights.filter(n => n.inCount > 0 || n.onList > 0).map((n, i) => (
              <div key={n.night} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
                <div>
                  <div className="text-[15px] font-medium">{nightLabel(n.night)}</div>
                  <div className="sc-muted text-[13px]">
                    {n.inCount} in of {n.onList}{n.milestonesHit.length ? ` · ${n.milestonesHit.length} ${n.milestonesHit.length === 1 ? 'milestone' : 'milestones'}` : ''}
                    {n.held.length ? ` · ${n.held.length} not counted` : ''}
                  </div>
                </div>
                <div className="text-[15px] font-semibold">{money(n.totalCents)}</div>
              </div>
            ))}
          </Card>

          {waiting.map(x => (
            <Card key={x.weekStart} label={`Week · ${range(x.weekStart)}`}>
              <Breakdown w={x.week} s={x.settings} carried={x.carriedInCents} />
              <div className="sc-rule mt-2 pt-2"><KV left="Being checked" right={money(x.payout.baseCents)} strong lime /></div>
              <p className="sc-muted m-0 mt-2 text-[13px] leading-[18px]">
                {x.payout.rolls ? `Under ${money(x.settings.minCashCents)}, so it rolls into the next week once Luna has checked it.` : 'Paid once Luna has checked it.'}
              </p>
              <form action={choosePayAs} className="mt-3 flex items-center gap-2">
                <input type="hidden" name="week" value={x.weekStart} />
                <span className="sc-muted text-[13px]">Paid as</span>
                {(['cash', 'credit'] as PayAs[]).map(o => (
                  <button key={o} type="submit" name="pay_as" value={o} disabled={v.preview} aria-pressed={x.choice === o}
                    className={`sc-pill ${x.choice === o ? 'sc-pill-in' : ''}`} style={{ minHeight: 44, padding: '6px 14px' }}>
                    {o === 'cash' ? 'Cash' : creditWord}
                  </button>
                ))}
              </form>
            </Card>
          ))}

          {view.payouts.length > 0 && (
            <Card label="Checked and paid">
              {view.payouts.map((p, i) => (
                <div key={p.id} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium">Week of {nightLabel(p.week_start)}</div>
                    <div className="sc-muted text-[13px] leading-[18px]">{payoutWords(p)}</div>
                  </div>
                  <div className="shrink-0 text-[15px] font-semibold">{money(p.total_cents)}</div>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
    </PromoterShell>
  )
}
