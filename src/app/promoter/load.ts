import { redirect } from 'next/navigation'
import { buildPromoterView, type PromoterView } from '@/lib/pay/view'
import { requireNewApp, type Viewer } from './viewer'

/** The viewer and their promoter's numbers, for the screens that exist only in the new app. */
export async function loadView(sp?: { as?: string | string[] }): Promise<{ v: Viewer & { promoterId: string }; view: PromoterView }> {
  const v = await requireNewApp(sp)
  const view = await buildPromoterView(v.db, v.promoterId, v.pay.settings)
  if (!view) redirect('/promoter')
  return { v, view }
}
