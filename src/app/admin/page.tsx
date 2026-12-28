import { getSession, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Stat, TierBadge } from '@/components/ui'
import { Icon } from '@/components/icons'
import Link from 'next/link'
import { TonightBoard, type NightVenue } from './tonight-board'
import { NewPromoters } from './new-promoters'
import { EMPTY_INTAKE, type NewPromoterIntake } from '@/lib/new-promoters'
import { buildNeeds, changeWords, healthSteps, notScanning, summariseWeeks, type ListRow, type Need } from '@/lib/admin-home'
import { loadPayDetails, loadPayouts, loadSettings, loadPayWeeks } from '@/lib/pay/data'
import { unapprovedWeeks } from '@/lib/pay/balance'
import { addDays, nightLabel, tonightBrisbane, weekStartOf } from '@/lib/pay/logic'

export const dynamic = 'force-dynamic'

function TopList({ title, rows, houseRow, href }:
  { title: string; rows: any[]; houseRow?: number; href: string }) {
  return (
    <div className="card p-5">
      <div className="flex items-end gap-3 mb-2">
        <h2 className="font-bold leading-tight">{title}</h2>
        <Link href={href} className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">Leaderboards</Link>
      </div>
      {rows.length === 0 && <p className="text-luna-muted text-sm py-3">No check-ins yet this month.</p>}
      {rows.map((r: any, i: number) => (
        <div key={r.promoter_id} className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 py-2 border-t border-white/[0.07]">
          <span className="text-xs text-luna-muted">{i + 1}</span>
          <div className="min-w-0">
            <div className="font-semibold truncate">{r.promoter_name}</div>
            <div className="text-xs text-luna-muted truncate">/p/{r.promoter_code}</div>
          </div>
          <span className="flex items-center gap-2.5">
            <TierBadge tier={r.tier} />
            <span className="font-bold tabular-nums min-w-[2.25rem] text-right">{r.checked_in}</span>
          </span>
        </div>
      ))}
      {houseRow !== undefined && (
        <div className="grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 pt-2.5 mt-1 border-t border-dashed border-white/[0.12]">
          <span className="text-luna-muted"><Icon name="home" size={14} /></span>
          <span className="text-luna-muted">Luna Group <span className="text-xs">(house link)</span></span>
          <span className="font-semibold tabular-nums text-luna-muted">{houseRow}</span>
        </div>
      )}
    </div>
  )
}

const TONE: Record<Need['tone'], string> = { crit: 'border-l-red-400', warn: 'border-l-amber-300', gold: 'border-l-luna-gold' }

function NeedsYou({ needs }: { needs: Need[] }) {
  if (needs.length === 0) {
    return <div className="card p-5 text-sm text-luna-muted">Nothing is waiting on you right now.</div>
  }
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {needs.map(n => (
        <Link key={n.what} href={n.href} className={`card block border-l-[3px] p-5 transition hover:border-white/20 ${TONE[n.tone]}`}>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-extrabold tabular-nums leading-none">{n.count}</span>
            <span className="font-semibold leading-snug">{n.what}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-luna-muted">{n.why}</p>
          <span className="mt-3 inline-block text-xs text-luna-gold">{n.action}</span>
        </Link>
      ))}
    </div>
  )
}

/** Every list row for a stretch of nights, read a thousand at a time (the API's page size). */
async function listRows(supabase: Awaited<ReturnType<typeof createClient>>, from: string, to: string): Promise<ListRow[] | null> {
  const out: ListRow[] = []
  for (let page = 0; page < 12; page++) {
    const { data, error } = await supabase.from('guest_registrations')
      .select('venue_id, status, promoters(is_house), events!inner(event_date)')
      .gte('events.event_date', from).lte('events.event_date', to)
      .order('id').range(page * 1000, page * 1000 + 999)
    if (error) return null
    for (const r of (data ?? []) as any[]) {
      out.push({ venueId: r.venue_id, night: r.events?.event_date, checkedIn: r.status === 'checked_in', house: r.promoters?.is_house === true })
    }
    if ((data ?? []).length < 1000) break
  }
  return out
}

export default async function AdminOverview() {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')

  const supabase = await createClient()
  const monthStart = new Date(); monthStart.setDate(1)
  const mStr = monthStart.toISOString().slice(0, 10)
  const tonight = tonightBrisbane(new Date())
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const approved = () => supabase.from('promoters').select('id', { count: 'exact', head: true }).eq('status', 'approved').eq('is_house', false)

  const [
    { data: stats }, { data: board }, { data: house }, { data: tonightBoard }, { data: fresh }, { data: uni },
    rows, { data: venues }, { count: nApproved }, { count: nEver }, { count: nActive }, { data: upcoming }, pay,
  ] = await Promise.all([
    supabase.rpc('get_admin_stats', {}),
    supabase.rpc('get_leaderboard', { p_from: mStr, p_limit: 500 }),
    supabase.rpc('get_house_stats', { p_from: mStr }),
    supabase.rpc('get_tonight_board', {}),
    supabase.rpc('get_new_promoters', { p_days: 14, p_limit: 6 }),
    supabase.rpc('get_university_stats', {}),
    listRows(supabase, addDays(tonight, -13), tonight),
    supabase.from('venues').select('id, name'),
    approved(),
    approved().not('last_registration_at', 'is', null),
    approved().gte('last_registration_at', since30),
    supabase.from('events').select('id, name, event_date, venues(name)').eq('active', true)
      .gt('event_date', tonight).lte('event_date', addDays(tonight, 14)).order('event_date').limit(6),
    loadSettings(supabase),
  ])

  // How many are on each coming night's list: one small count each.
  const coming = await Promise.all(((upcoming ?? []) as any[]).map(async e => {
    const { count } = await supabase.from('guest_registrations').select('id', { count: 'exact', head: true }).eq('event_id', e.id)
    return { id: e.id as string, name: e.name as string, date: e.event_date as string, venue: (e.venues?.name ?? '') as string, onList: count }
  }))

  // Promoter pay: which finished weeks are still to approve, and is anyone approved for cash with nowhere to send it?
  let weeksToApprove: string[] = []
  let cashWithoutBank = 0
  if (pay.ready && pay.settings.live) {
    const [payWeeks, open, details] = await Promise.all([
      loadPayWeeks(supabase).catch(() => []),
      loadPayouts(supabase, { limit: 500 }),
      loadPayDetails(supabase),
    ])
    const settled = new Set(open.map(p => p.week_start))
    weeksToApprove = unapprovedWeeks(payWeeks, weekStartOf(tonight)).filter(w => !settled.has(w))
    cashWithoutBank = open.filter(p => p.status === 'approved' && p.pay_as === 'cash' && !details.rows.has(p.promoter_id)).length
  }

  const all = (board ?? []) as any[]
  const promoters = all.filter(r => r.category === 'promoter').slice(0, 5)
  const djs = all.filter(r => r.category === 'dj').slice(0, 5)
  const staff = all.filter(r => r.category === 'staff').slice(0, 5)
  const night = (tonightBoard ?? { date: tonight, venues: [] }) as { date: string; venues: NightVenue[] }
  const intake = (fresh ?? EMPTY_INTAKE) as NewPromoterIntake
  const venueName = new Map(((venues ?? []) as any[]).map(v => [v.id as string, v.name as string]))

  const weeks = rows ? summariseWeeks(rows, tonight) : null
  const needs = buildNeeds({
    pendingPromoters: stats?.pending_promoters ?? 0,
    universityPending: uni?.manual_review ?? 0,
    weeksToApprove,
    cashWithoutBank,
    notScanning: weeks ? notScanning(weeks.venues).map(v => ({ name: venueName.get(v.venueId) ?? 'a venue', onList: v.onList })) : [],
  })
  const health = healthSteps({ approved: nApproved ?? 0, everSignedUp: nEver ?? 0, active30: nActive ?? 0 })
  const never = (nApproved ?? 0) - (nEver ?? 0)
  const today = new Date(night.date + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })
  const n = weeks?.now

  return (
    <AppShell nav={ADMIN_NAV} current="/admin" eyebrow={today} title="Overview"
      subtitle="What needs you, tonight's lists, and the last seven nights against the seven before."
      right={<Link href="/admin/guestlists" className="btn-gold !py-2 !px-3 text-sm"><Icon name="cal" size={14} /> Guest lists</Link>}>

      <h2 className="eyebrow mb-2">Needs you</h2>
      <NeedsYou needs={needs} />

      <div className="mt-4">
        <TonightBoard date={night.date} venues={night.venues} canToggle />
      </div>

      <h2 className="eyebrow mt-7 mb-2">The last seven nights</h2>
      {/* A figure that could not be read is a word, never a 0. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="On a list" value={n ? n.onList.toLocaleString('en-AU') : 'Not available'}
          sub={weeks ? changeWords(weeks.now.onList, weeks.before.onList) ?? 'Nothing to compare with yet' : "The lists couldn't be read just now"} />
        <Stat label="Through the door" value={n ? n.in.toLocaleString('en-AU') : 'Not available'} accent
          sub={n && n.turnedUp !== null ? `${n.turnedUp}% turned up${weeks!.before.turnedUp !== null ? `. The seven before: ${weeks!.before.turnedUp}%` : ''}` : undefined} />
        <Stat label="Brought by promoters" value={n ? n.promoterIn.toLocaleString('en-AU') : 'Not available'}
          sub={n && n.promoterShare !== null ? `${n.promoterShare}% of the door. The rest came through the house links` : undefined} />
        <Stat label="Promoters working" value={(nActive ?? 0).toLocaleString('en-AU')}
          sub={`of ${(nApproved ?? 0).toLocaleString('en-AU')} approved had a sign-up in the last 30 days`} href="/admin/promoters" />
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 mt-4 items-start">
        <TopList title="Top promoters this month" rows={promoters} houseRow={house?.checked_in ?? 0} href="/admin/leaderboards" />
        <div className="card p-5">
          <h2 className="font-bold leading-tight mb-3">How many promoters are working</h2>
          {health.map(step => (
            <div key={step.label} className="mb-3">
              <div className="flex justify-between gap-3 text-sm mb-1.5">
                <span className="text-luna-muted">{step.label}</span>
                <span className="font-semibold tabular-nums">{step.count.toLocaleString('en-AU')}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden" role="img" aria-label={`${step.pct}% of approved promoters`}>
                <div className="h-full rounded-full bg-luna-gold" style={{ width: `${Math.max(step.pct, step.count > 0 ? 2 : 0)}%` }} />
              </div>
            </div>
          ))}
          {never > 0 && (
            <p className="text-xs leading-relaxed text-luna-muted mt-4">
              {never.toLocaleString('en-AU')} approved {never === 1 ? 'promoter has' : 'promoters have'} never had a guest sign up through their link.
            </p>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-4 mt-4 items-start">
        <div className="card p-5">
          <div className="flex items-end gap-3 mb-2">
            <h2 className="font-bold leading-tight">Coming up</h2>
            <Link href="/admin/events" className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">Events</Link>
          </div>
          {coming.length === 0 && <p className="text-luna-muted text-sm py-3">No nights set up for the next two weeks.</p>}
          {coming.map(e => (
            <div key={e.id} className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07]">
              <div className="min-w-0">
                <div className="font-semibold truncate">{nightLabel(e.date)} · {e.venue}</div>
                <div className="text-xs text-luna-muted truncate">{e.name}</div>
              </div>
              <span className="shrink-0 text-sm tabular-nums">{e.onList === null ? 'Not available' : `${e.onList.toLocaleString('en-AU')} on list`}</span>
            </div>
          ))}
        </div>
        <div className="card p-5">
          <div className="flex items-end gap-3 mb-2">
            <h2 className="font-bold leading-tight">Members</h2>
            <Link href="/admin/university" className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">University</Link>
          </div>
          {[
            ['University members', uni?.total, `${uni?.approved ?? 0} approved`],
            ['IDs waiting on you', uni?.manual_review, 'Members cannot use their pass until checked'],
            ['Wristbands tonight', uni?.wristbands_tonight, 'Issued at the door'],
          ].map(([label, value, sub]) => (
            <div key={label as string} className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07]">
              <div className="min-w-0">
                <div className="font-semibold truncate">{label}</div>
                <div className="text-xs text-luna-muted truncate">{sub}</div>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">{uni ? ((value as number | undefined) ?? 0).toLocaleString('en-AU') : 'Not available'}</span>
            </div>
          ))}
        </div>
        <NewPromoters intake={intake} />
        {djs.length > 0 && <TopList title="Top DJs this month" rows={djs} href="/admin/leaderboards" />}
        {staff.length > 0 && <TopList title="Top staff this month" rows={staff} href="/admin/leaderboards" />}
      </div>
    </AppShell>
  )
}
