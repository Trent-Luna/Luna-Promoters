import { AppShell } from '@/components/AppShell'
import { PROMOTER_NAV } from '@/components/nav'
import { buildPromoterView, tonightWithBoard } from '@/lib/pay/view'
import { loadOfferPref, loadOffersFor } from '@/lib/push/offers'
import { OffersAsk } from '@/components/native/offers-setting'
import { LegacyDashboard } from './legacy-dashboard'
import { LiveTonight } from './live-tonight'
import { OfferCards } from './offers'
import { PromoterShell } from './shell'
import { resolveViewer } from './viewer'

export const dynamic = 'force-dynamic'

/**
 * A promoter's home. Until promoter pay is switched on (Admin > Payouts) it
 * is the dashboard they have always had, untouched. Once it is on, it is
 * Tonight: their guests checked in, live, and what the night has earned.
 */
export default async function PromoterHome({ searchParams }: { searchParams?: { as?: string } }) {
  const v = await resolveViewer(searchParams)
  if (!v.newApp) return <LegacyDashboard s={v.session} />

  const view = v.promoterId ? await buildPromoterView(v.db, v.promoterId, v.pay.settings) : null
  if (!view) {
    return (
      <AppShell nav={PROMOTER_NAV} current="/promoter" title="Promoter">
        <div className="card p-6">Your promoter profile isn&apos;t linked yet. Please contact Luna Group.</div>
      </AppShell>
    )
  }
  // What Luna has sent this promoter (Admin > Notifications), and whether they have been asked about offers yet.
  const [offers, pref, first] = await Promise.all([
    loadOffersFor(v.db, view.promoter.id), loadOfferPref(v.db, view.promoter.id), tonightWithBoard(v.db, view),
  ])
  return (
    <PromoterShell current="/promoter" q={v.q} tier={view.tonight.tier} rateCents={view.earns ? view.tonight.rateCents : 0}
      preview={v.preview ? view.promoter.name : null}>
      <OfferCards offers={offers} />
      {!v.preview && pref && !pref.answered && <OffersAsk />}
      <LiveTonight first={first} q={v.q} />
    </PromoterShell>
  )
}
