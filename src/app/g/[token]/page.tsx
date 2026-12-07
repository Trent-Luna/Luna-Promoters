import { createClient } from '@/lib/supabase/server'
import { Logo } from '@/components/Logo'
import { QRCode } from '@/components/QRCode'
import { SaveQR } from '@/components/SaveQR'
import { StatusPill } from '@/components/ui'
import { fmtDate, fmtTime } from '@/lib/format'
import { cutoffLabel, cutoffLabelFromInstant } from '@/lib/guestlist-cutoff'
import { eventNoteFor } from '@/lib/load-event-notices'
import { prettyNight } from '@/lib/trading'
import { notFound } from 'next/navigation'
import { CalendarShare } from './actions'
import { GroupInvite, type Member } from './group'
import { CrewCard, type CrewInfo } from './crew'
import { BrandedPass } from './branded'
import { themeFor } from '@/lib/venue-theme'
import { venueChannelFor } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'

export default async function GuestQR({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const supabase = await createClient()
  const [{ data: reg }, { data: group }, { data: crew }] = await Promise.all([
    supabase.rpc('get_registration_by_token', { p_token: token }),
    supabase.rpc('get_group_members', { p_token: token }),
    // A birthday / hens / bucks host's crew link (0053); null for everyone else.
    supabase.rpc('get_crew_by_token', { p_token: token }),
  ])
  if (!reg) notFound()
  const members = (group ?? []) as Member[]
  const dateLabel = `${fmtDate(reg.event_date)}${reg.start_time ? ` · ${fmtTime(reg.start_time)}` : ''}`
  // guestlist_closes_at is the event cut-off when the night has one, otherwise the venue time.
  const untilLabel = cutoffLabelFromInstant(reg.guestlist_closes_at) ?? cutoffLabel(reg.guestlist_until)
  // Venues with their own look get the branded pass; others keep this one.
  const theme = themeFor(reg.venue_slug)
  const [eventNote, whatsappUrl] = await Promise.all([
    eventNoteFor(reg.venue_slug, reg.event_date),
    // Only the branded pass shows the follow bar (Silk has no theme or channel).
    theme ? venueChannelFor(reg.venue_slug) : Promise.resolve(null),
  ])
  const pass = { ...reg, event_note: eventNote }
  const upcoming = reg.event_date >= new Date(Date.now() + 10 * 3600_000).toISOString().slice(0, 10)

  const site = process.env.NEXT_PUBLIC_SITE_URL || ''
  const checkInUrl = `${site}/g/${token}`
  const promoterLink = `${site}/p/${reg.promoter_code}`
  const crewCard = crew && !reg.party ? (
    <CrewCard token={token} crew={crew as CrewInfo} site={site} hostFirst={reg.first_name}
      venue={reg.venue_name} night={prettyNight(reg.event_date)} canShare={upcoming && reg.status !== 'cancelled'} />
  ) : null

  if (theme) {
    return <BrandedPass reg={pass} theme={theme} token={token} members={members} site={site} upcoming={upcoming} crew={crewCard} whatsappUrl={whatsappUrl} />
  }

  return (
    <main className="min-h-screen">
      <header className="max-w-md mx-auto px-5 pt-8"><Logo size={30} /></header>
      <section className="max-w-md mx-auto px-5 pt-6 pb-16">
        <div className="mb-4">
          <div className="eyebrow">Your guestlist pass</div>
          <h1 className="text-2xl font-extrabold leading-tight mt-1">{reg.first_name} {reg.last_name}</h1>
          <p className="text-sm text-luna-subtle mt-1">{reg.venue_name} · {dateLabel} · Guest of {reg.promoter_name}</p>
        </div>
        <div className="card p-6 text-center border-luna-gold/35 shadow-glow">
          <span className="pill bg-emerald-500/15 text-emerald-400 mb-3">You&apos;re on the list</span>

          <div className="flex justify-center my-6">
            <QRCode value={checkInUrl} size={240} />
          </div>

          <div className="mb-5">
            <SaveQR qrValue={checkInUrl}
              title={`${reg.first_name} ${reg.last_name}`}
              lines={[reg.venue_name, `${fmtDate(reg.event_date)}${reg.start_time ? ` · ${fmtTime(reg.start_time)}` : ''}`]}
              fileName="luna-guestlist.png" label="Save QR to photos" />
          </div>

          <div className="flex items-center justify-center gap-2 mb-1">
            <span className="text-sm text-luna-muted">Status</span>
            <StatusPill status={reg.status} />
          </div>
          {untilLabel && (
            <p className="text-sm font-semibold text-luna-goldsoft mb-3">
              Guest list entry until {untilLabel} sharp. Arrive before {untilLabel}.
            </p>
          )}
          {eventNote && (
            <p className="text-sm font-semibold text-luna-goldsoft mb-3 whitespace-pre-line">{eventNote}</p>
          )}
          <p className="text-xs text-luna-muted mb-6">
            This QR is personal to you — save it and show it at the door. One scan, one entry.
          </p>

          <CalendarShare
            title={`${reg.venue_name}`}
            date={reg.event_date} start={reg.start_time} end={reg.end_time}
            promoterLink={promoterLink} qrUrl={checkInUrl}
          />
          <p className="text-[11px] text-luna-muted mt-4">
            No screenshot? No problem — just give your name at the door and we&apos;ll find you.
          </p>
        </div>
        {crewCard}
        {!reg.party && (
          <GroupInvite token={token} members={members} site={site} venue={reg.venue_name} dateLabel={dateLabel} canAdd={upcoming && reg.status !== 'cancelled'} />
        )}
        <p className="text-center text-xs text-luna-muted mt-5">
          Everyone needs their own QR. Only checked-in guests count toward rewards.
        </p>
      </section>
    </main>
  )
}
