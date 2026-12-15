import { notFound, redirect } from 'next/navigation'
import { conciergeEnabled } from '@/lib/concierge/flag'
import {
  conciergeDemo, DEMO_APPLICATIONS, DEMO_CODE, DEMO_CONCIERGE, DEMO_CONFIG, DEMO_DASHBOARD, DEMO_REDEMPTIONS, DEMO_REWARDS,
} from '@/lib/concierge/demo'
import { ConciergeDashboard } from '@/app/promoter/concierge/dashboard'
import { ConciergeCard } from '@/app/promoter/concierge/card/card-view'
import { AdminConciergeView } from '@/app/admin/concierge/view'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false } }

/**
 * Screenshots on a laptop with no database: /concierge-demo/dashboard,
 * /concierge-demo/card, /concierge-demo/admin, /concierge-demo/guest.
 *
 * 404 unless CONCIERGE_ENABLED is on AND the demo is allowed
 * (src/lib/concierge/demo.ts: never in a production build). The real screens
 * sit behind a login (/promoter, /admin), which is why the demo has a route
 * of its own instead of a switch inside them.
 */
export default async function ConciergeDemo({ params }: { params: Promise<{ screen: string }> }) {
  if (!conciergeEnabled() || !conciergeDemo()) notFound()
  const { screen } = await params
  switch (screen) {
    case 'dashboard':
      return <ConciergeDashboard d={DEMO_DASHBOARD} demo />
    case 'card':
      return <ConciergeCard code={DEMO_CODE} firstName={DEMO_CONCIERGE.fullName} property={DEMO_CONCIERGE.propertyName} sample />
    case 'admin':
      return (
        <AdminConciergeView demo data={{
          ready: true,
          applications: DEMO_APPLICATIONS.map(a => ({ ...a, status: 'pending', promoter_code: null })),
          redemptions: DEMO_REDEMPTIONS,
          config: { ...DEMO_CONFIG, live: false },
          catalogue: DEMO_REWARDS.map(r => ({ ...r, active: true })),
        }} />
      )
    case 'guest':
      redirect(`/concierge/${DEMO_CODE}`)
    default:
      notFound()
  }
}
