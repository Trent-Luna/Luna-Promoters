import { notFound, redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { loadAdmin } from '@/lib/concierge/data'
import { AdminConciergeView } from './view'

export const dynamic = 'force-dynamic'

/**
 * Admin > People > Members > Concierge: applications, the reward queue, the
 * points values and the catalogue. Admins only. 404 while CONCIERGE_ENABLED is off.
 */
export default async function AdminConciergePage() {
  if (!conciergeEnabled()) notFound()
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')
  const data = await loadAdmin(await createClient())
  return <AdminConciergeView data={data} />
}
