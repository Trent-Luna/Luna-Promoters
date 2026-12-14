import { getSession, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AppShell } from '@/components/AppShell'
import { ReceptionConsole } from './console'
import { pushConfigured } from '@/lib/push/send'
import { navForRoles } from '@/components/nav'

export const dynamic = 'force-dynamic'

export default async function ReceptionPage() {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'reception', 'venue_manager', 'admin')) redirect('/dashboard')

  const supabase = await createClient()
  let vq = supabase.from('venues').select('id,name,guestlist_until').eq('active', true).order('name')
  if (!s.roles.includes('admin')) vq = vq.in('id', s.venueIds.length ? s.venueIds : ['00000000-0000-0000-0000-000000000000'])
  const { data: venues } = await vq

  const nav = navForRoles(s.roles)
  return (
    <AppShell nav={nav} current="/reception">
      <ReceptionConsole venues={venues ?? []} hasTabBar={nav.length > 1} tellPromoters={pushConfigured()} />
    </AppShell>
  )
}
