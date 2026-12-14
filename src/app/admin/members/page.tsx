import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Stat } from '@/components/ui'

export const dynamic = 'force-dynamic'

const shown = (n: number | null | undefined) => (n === null || n === undefined ? 'Not available' : n.toLocaleString('en-AU'))

function Line({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-t border-white/[0.07]">
      <div className="min-w-0">
        <div className="truncate">{label}</div>
        {sub && <div className="text-xs text-luna-muted truncate">{sub}</div>}
      </div>
      <span className="shrink-0 font-semibold tabular-nums">{value}</span>
    </div>
  )
}

/**
 * Members: University, Off Campus and Close Friends in one place, with what
 * is waiting on someone at the top (Trent, 14 Dec 2026, on the back end
 * mock-ups). A front page only: each program's own page does the work and is
 * one tap away, unchanged. A count that can't be read is a word, never a 0.
 */
export default async function AdminMembers() {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')

  const supabase = await createClient()
  const count = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true })
  const [{ data: uni }, ocMembers, ocTeams, ocRequests, ocFlags, friends] = await Promise.all([
    supabase.rpc('get_university_stats', {}),
    count('offcampus_members').eq('is_test', false),
    count('offcampus_teams').eq('is_test', false),
    count('offcampus_team_requests').eq('status', 'pending'),
    count('offcampus_flags').eq('status', 'open'),
    count('promoters').eq('category', 'close_friend').eq('status', 'approved'),
  ])
  const n = (r: { count: number | null; error: unknown }) => (r.error ? null : r.count ?? 0)
  const ids = uni ? (uni.manual_review ?? 0) : null
  const requests = n(ocRequests)
  const flags = n(ocFlags)
  const waiting = [
    ids ? { n: ids, what: `University ${ids === 1 ? 'ID' : 'IDs'} to check`, why: 'Members cannot use their pass until their student ID is checked.', href: '/admin/university' } : null,
    requests ? { n: requests, what: `Off Campus team ${requests === 1 ? 'request' : 'requests'}`, why: 'A team cannot score until it is approved.', href: '/admin/offcampus' } : null,
    flags ? { n: flags, what: `Off Campus ${flags === 1 ? 'flag' : 'flags'} open`, why: 'Arrivals the door or the rules marked for a second look.', href: '/admin/offcampus' } : null,
  ].filter(Boolean) as { n: number; what: string; why: string; href: string }[]

  return (
    <AppShell nav={ADMIN_NAV} current="/admin/members" title="Members"
      subtitle="University, Off Campus and Close Friends together. Open a program to work in it.">
      <h2 className="eyebrow mb-2">Waiting for you</h2>
      {waiting.length === 0 ? (
        <div className="card p-5 text-sm text-luna-muted">
          {ids === null || requests === null || flags === null ? "Some of the queues couldn't be read just now. Open each program to check." : 'Nothing is waiting in any program.'}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {waiting.map(w => (
            <Link key={w.what} href={w.href} className="card block border-l-[3px] border-l-amber-300 p-5 transition hover:border-white/20">
              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl font-extrabold tabular-nums leading-none">{w.n}</span>
                <span className="font-semibold leading-snug">{w.what}</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-luna-muted">{w.why}</p>
              <span className="mt-3 inline-block text-xs text-luna-gold">Review</span>
            </Link>
          ))}
        </div>
      )}

      <h2 className="eyebrow mt-7 mb-2">The three programs</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat label="University members" value={shown(uni ? uni.total ?? 0 : null)} sub={uni ? `${uni.approved ?? 0} approved` : undefined} href="/admin/university" />
        <Stat label="Off Campus members" value={shown(n(ocMembers))} sub={n(ocTeams) === null ? undefined : `${n(ocTeams)} ${n(ocTeams) === 1 ? 'team' : 'teams'}`} href="/admin/offcampus" />
        <Stat label="Close Friends" value={shown(n(friends))} sub="Su Casa Rooftop, Wednesdays" href="/admin/close-friends" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mt-4 items-start">
        <div className="card p-5">
          <div className="flex items-end gap-3 mb-2">
            <h2 className="font-bold leading-tight">University</h2>
            <Link href="/admin/university" className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">Open</Link>
          </div>
          <p className="text-xs text-luna-muted mb-1">Free entry with a checked student ID.</p>
          <Line label="IDs waiting on you" value={shown(ids)} />
          <Line label="Pending" value={shown(uni ? uni.pending_verification ?? 0 : null)} sub="Still sending their ID" />
          <Line label="Suspended" value={shown(uni ? uni.suspended ?? 0 : null)} />
          <Line label="Wristbands tonight" value={shown(uni ? uni.wristbands_tonight ?? 0 : null)} />
        </div>
        <div className="card p-5">
          <div className="flex items-end gap-3 mb-2">
            <h2 className="font-bold leading-tight">Off Campus</h2>
            <Link href="/admin/offcampus" className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">Open</Link>
          </div>
          <p className="text-xs text-luna-muted mb-1">University teams and societies, scored on arrivals.</p>
          <Line label="Members" value={shown(n(ocMembers))} />
          <Line label="Teams" value={shown(n(ocTeams))} />
          <Line label="Team requests waiting" value={shown(requests)} />
          <Line label="Flags open" value={shown(flags)} />
        </div>
        <div className="card p-5">
          <div className="flex items-end gap-3 mb-2">
            <h2 className="font-bold leading-tight">Close Friends</h2>
            <Link href="/admin/close-friends" className="ml-auto text-xs text-luna-gold hover:text-luna-goldsoft">Open</Link>
          </div>
          <p className="text-xs text-luna-muted mb-1">Su Casa Rooftop, Wednesdays. Ranked each week on guests checked in.</p>
          <Line label="Members" value={shown(n(friends))} />
          <Line label="Week by week" value={<Link href="/admin/close-friends" className="text-luna-gold font-normal">See visits</Link>} />
        </div>
      </div>
    </AppShell>
  )
}
