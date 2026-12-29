import { DEFAULT_SETTINGS, creditPoints, creditValue, money, pointsLabel, type TierName } from '@/lib/pay/logic'
import { SHARE_POINTS } from '@/lib/share/logic'
import { loadShares } from '@/lib/share/store'
import { loadView } from '../load'
import { Card, KV, PromoterShell, tierWord } from '../shell'

export const dynamic = 'force-dynamic'

export default async function HowYouEarn({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const s = view.settings ?? DEFAULT_SETTINGS
  const shares = await loadShares(v.db, v.promoterId)
  const example = 3000
  const credit = creditValue(example, s)
  const rules = [
    `Your guest signed up with your link or your code.`,
    s.signupGapMinutes > 0 ? `They signed up at least ${s.signupGapMinutes} minutes before they were scanned in.` : null,
    `Door staff scanned them in.`,
    `One payment per guest per night.`,
    `Your own entry doesn't count.`,
  ].filter(Boolean) as string[]

  return (
    <PromoterShell current="" q={v.q} back={{ href: '/promoter/earnings', label: 'Earnings' }} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">How you earn</h1>

      <Card label="1 · Every guest through the door">
        <div className="flex flex-col gap-1">
          {view.steps.map(t => (
            <KV key={t.name} left={`${tierWord(t.name)}${t.min ? ` (${t.min}+ in over ${s.tierWindowDays} days)` : ''}`} right={`${money(s.rateCents[t.name as TierName])} a head`} />
          ))}
        </div>
      </Card>

      {s.milestones.length > 0 && (
        <Card label="2 · Night milestones">
          <div className="flex flex-col gap-1">
            {s.milestones.map(m => <KV key={m.at} left={`${m.at} guests in on one night`} right={`+${money(m.cents)}`} />)}
          </div>
          <p className="sc-muted m-0 mt-2 text-[13px]">Each one is paid once a night, on top of your heads.</p>
        </Card>
      )}

      <Card label="3 · Booths">
        <p className="m-0">{s.boothPct}% of what a booth pays up front, when it&apos;s booked with your link or code and the booth arrives. A cancelled or refunded booth earns nothing.</p>
      </Card>

      {shares && (
        <Card label="4 · Sharing">
          <p className="m-0">{SHARE_POINTS} Luna VIP points each time you share an event from What&apos;s On, once per club per night. They&apos;re points, not cash, and go to the Luna VIP account under the same email you use here.</p>
        </Card>
      )}

      <Card label="What counts">
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {rules.map(r => <li key={r} className="flex gap-2.5"><span className="sc-lime" aria-hidden="true">✓</span><span>{r}</span></li>)}
        </ul>
      </Card>

      <Card label="Getting paid">
        <p className="m-0">Weeks run Monday to Sunday. Luna checks the week on Monday and pays it, your way:</p>
        <div className="mt-3 flex flex-col gap-1">
          <KV left="Cash, to your bank" right={money(example)} />
          <KV left={s.creditAsVipPoints ? 'Or Luna VIP points' : 'Or venue credit'} strong lime
            right={s.creditAsVipPoints ? `${pointsLabel(creditPoints(credit, s))} pts (${money(credit)})` : money(credit)} />
        </div>
        <p className="sc-muted m-0 mt-3 text-[13px] leading-[18px]">
          {s.creditAsVipPoints
            ? `Points are worth ${s.creditBonusPct}% more than the cash and land in your Luna VIP app, under the same email you use here. Spend them like any Luna points.`
            : `Credit is worth ${s.creditBonusPct}% more than the cash, for booths and entry.`}
          {s.minCashCents > 0 ? ` Cash under ${money(s.minCashCents)} rolls into the next week.` : ''} For cash, add your bank details and ABN under Earnings.
        </p>
      </Card>

      <p className="sc-muted m-0 px-1 text-[13px] leading-[18px]">If the rates change, the new ones start the following Monday. A week already under way is paid on the rates it started with.</p>
    </PromoterShell>
  )
}
