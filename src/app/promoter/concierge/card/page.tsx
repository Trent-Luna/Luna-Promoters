import { notFound, redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { isConcierge, loadDashboard } from '@/lib/concierge/data'
import { ConciergeCard } from './card-view'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Luna Concierge front-desk card' }

/**
 * The A6 front-desk card (mock-up 5) for the signed-in concierge.
 * 404 while CONCIERGE_ENABLED is off, and for anyone who is not a concierge.
 */
export default async function ConciergeCardPage() {
  if (!conciergeEnabled()) notFound()
  const s = await getSession()
  if (!s) redirect('/login')
  if (!s.promoterId) notFound()
  const db = createServiceClient()
  if (!(await isConcierge(db, s.promoterId))) notFound()
  const d = await loadDashboard(db, s.promoterId)
  if (!d || !d.code) notFound()
  return <ConciergeCard code={d.code} firstName={d.firstName} property={d.propertyName} />
}
