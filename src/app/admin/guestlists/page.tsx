import { getSession, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AppShell } from '@/components/AppShell'
import { navForRoles } from '@/components/nav'
import { Icon } from '@/components/icons'
import { GuestlistManager } from './manager'
import { TonightStrip } from './tonight-strip'
import type { NightVenue } from '../tonight-board'
import type { TonightRow } from '@/lib/admin-tonight'
import { boothOffersEnabled, canSendBoothOfferSomewhere } from '@/lib/booth-offer-access'
import { checkInRows } from '@/lib/check-ins'

export const dynamic = 'force-dynamic'

export default async function AdminGuestlists({ searchParams }: { searchParams: Promise<{ venue?: string; date?: string }> }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin', 'venue_manager')) redirect('/dashboard')
  const { venue, date } = await searchParams

  const supabase = await createClient()
  let vq = supabase.from('venues').select('id,name,trading_days').eq('active', true).order('name')
  if (!s.roles.includes('admin'))
    vq = vq.in('id', s.venueIds.length ? s.venueIds : ['00000000-0000-0000-0000-000000000000'])
  const { data: venues } = await vq

  // Tonight across the viewer's venues, for the strip above the list builder.
  const mine = new Set((venues ?? []).map(v => v.id as string))
  const { data: board } = await supabase.rpc('get_tonight_board', {})
  const night = (board ?? { date: '', venues: [] }) as { date: string; venues: NightVenue[] }
  const nightVenues = (night.venues ?? []).filter(v => mine.has(v.venue_id))
  let tonightRows: TonightRow[] | null = null
  if (night.date && nightVenues.length > 0) {
    tonightRows = []
    for (let page = 0; page < 4 && tonightRows; page++) {
      const { data, error } = await supabase.from('guest_registrations')
        .select('status, venue_id, guests(first_name,last_name), promoters(full_name,is_house), venues(name), events!inner(event_date), check_ins(checked_in_at)')
        .eq('events.event_date', night.date).in('venue_id', [...mine])
        .order('id').range(page * 1000, page * 1000 + 999)
      if (error) { tonightRows = null; break }
      for (const r of (data ?? []) as any[]) {
        // One object per registration from the database, never a list: see check-ins.ts.
        const scans = checkInRows(r.check_ins).map(c => c.checked_in_at as string).filter(Boolean).sort()
        tonightRows.push({
          venueName: r.venues?.name ?? '', first: r.guests?.first_name ?? null, last: r.guests?.last_name ?? null,
          promoter: r.promoters && !r.promoters.is_house ? r.promoters.full_name : null, status: r.status, scannedAt: scans[scans.length - 1] ?? null,
        })
      }
      if ((data ?? []).length < 1000) break
    }
  }
  const openVenue = venue ?? undefined

  return (
    <AppShell nav={navForRoles(s.roles)} current="/admin/guestlists" title="Guestlists"
      subtitle="Build and manage a night's list — venue and date first, then guests."
      right={<a href="/admin/exports" className="btn-ghost !py-2 !px-3 text-sm"><Icon name="download" size={14} /> Export night</a>}>
      <TonightStrip date={night.date} venues={nightVenues} rows={tonightRows} selected={openVenue} />
      {/* Remounts when a venue card is tapped, so the builder opens on that venue and night. */}
      <GuestlistManager key={`${venue ?? ''}|${date ?? ''}`} venues={venues ?? []} initialVenue={venue} initialDate={date} canToggle
        canOffer={canSendBoothOfferSomewhere(s)} offersEnabled={boothOffersEnabled()} />
    </AppShell>
  )
}
