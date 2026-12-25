import Link from 'next/link'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Icon } from '@/components/icons'
import { fmtDate } from '@/lib/format'
import type { AdminData } from '@/lib/concierge/data'
import { PROPERTY_TYPES } from '@/lib/concierge/signup'
import { PromoterActions } from '../promoters/actions-ui'
import { ConfigForm, RedemptionActions, RewardForm } from './forms'

const TYPE_LABEL: Record<string, string> = Object.fromEntries(PROPERTY_TYPES.map(p => [p.value, p.label]))
const STATUS_PILL: Record<string, string> = {
  requested: 'bg-amber-500/15 text-amber-300', approved: 'bg-sky-500/15 text-sky-300',
  issued: 'bg-emerald-500/15 text-emerald-300', rejected: 'bg-red-500/15 text-red-300',
  pending: 'bg-amber-500/15 text-amber-300', suspended: 'bg-zinc-500/20 text-luna-subtle',
}

/** Admin > Concierge, from data the page (or the demo route) has loaded. */
export function AdminConciergeView({ data, demo = false }: { data: AdminData; demo?: boolean }) {
  const pending = data.applications.filter(a => a.status === 'pending')
  const others = data.applications.filter(a => a.status !== 'pending')
  const queue = data.redemptions.filter(r => r.status === 'requested' || r.status === 'approved')
  const done = data.redemptions.filter(r => r.status === 'issued' || r.status === 'rejected')

  return (
    <AppShell nav={ADMIN_NAV} current="/admin/concierge" title="Luna Concierge" eyebrow="People"
      subtitle="Concierge applications, reward requests, points values and the rewards catalogue."
      right={<Link href="/memberships/concierge" className="btn-gold !py-2 !px-3 text-sm"><Icon name="users" size={14} /> Sign-up link</Link>}>
      {demo && <div className="card p-3 mb-4 text-sm text-amber-300">Example data · not real. Buttons do nothing here.</div>}
      {!data.ready && (
        <div className="card p-4 mb-4 text-sm text-luna-muted">
          The concierge tables are not in the database yet (migration 0068 has not been applied). Nothing here can be saved until it is.
        </div>
      )}

      {/* ── Applications ── */}
      <section className="mb-8">
        <h2 className="text-lg font-bold mb-1">Applications</h2>
        <p className="text-sm text-luna-muted mb-3">
          Approving gives the concierge their code and login, the same as any promoter. They also show in{' '}
          <Link href="/admin/promoters?status=pending" className="underline hover:text-white">Promoters</Link> as type Concierge.
        </p>
        <div className="card divide-y divide-white/[0.06]">
          {pending.length === 0 && <div className="p-4 text-sm text-luna-muted">No applications waiting.</div>}
          {pending.map(a => (
            <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{a.full_name} <span className="text-luna-muted font-normal">· {a.position_title}</span></div>
                <div className="text-sm">{a.property_name} <span className="text-luna-muted">· {TYPE_LABEL[a.property_type] ?? a.property_type}{a.suburb ? ` · ${a.suburb}` : ''}</span></div>
                <div className="text-xs text-luna-muted mt-1">{a.email} · {a.mobile} · applied {fmtDate(a.created_at)}{a.employer_ok ? ' · employer OK ticked' : ''}</div>
              </div>
              {!demo && <PromoterActions id={a.id} status={a.status} elite={false} />}
            </div>
          ))}
        </div>
        {others.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-luna-muted">All concierges ({others.length})</summary>
            <div className="card mt-2 divide-y divide-white/[0.06]">
              {others.map(a => (
                <div key={a.id} className="p-3 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/admin/promoters/${a.id}`} className="font-medium hover:underline">{a.full_name}</Link>
                  <span className="text-luna-muted">{a.property_name}</span>
                  {a.promoter_code && <span className="text-luna-muted">/concierge/{a.promoter_code}</span>}
                  <span className={`pill ${STATUS_PILL[a.status] ?? ''}`}>{a.status}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* ── Reward requests ── */}
      <section className="mb-8">
        <h2 className="text-lg font-bold mb-1">Reward requests</h2>
        <p className="text-sm text-luna-muted mb-3">Approve, then mark issued with a reference (booking, ticket or voucher number) once it has been given. Every change is in the audit log.</p>
        <div className="card divide-y divide-white/[0.06]">
          {queue.length === 0 && <div className="p-4 text-sm text-luna-muted">No requests waiting.</div>}
          {queue.map(r => (
            <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.reward} <span className="text-luna-muted font-normal">· {r.points_cost.toLocaleString('en-AU')} pts</span></div>
                <div className="text-sm text-luna-muted">{r.concierge}{r.property ? `, ${r.property}` : ''} · {fmtDate(r.requested_at)}</div>
              </div>
              <span className={`pill ${STATUS_PILL[r.status]}`}>{r.status}</span>
              {!demo && <RedemptionActions id={r.id} status={r.status} />}
            </div>
          ))}
        </div>
        {done.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-luna-muted">Issued and rejected ({done.length})</summary>
            <div className="card mt-2 divide-y divide-white/[0.06]">
              {done.map(r => (
                <div key={r.id} className="p-3 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{r.reward}</span>
                  <span className="text-luna-muted">{r.concierge}</span>
                  <span className={`pill ${STATUS_PILL[r.status]}`}>{r.status}</span>
                  {r.reference && <span className="text-luna-muted">ref {r.reference}</span>}
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* ── Points values ── */}
      <section className="mb-8">
        <h2 className="text-lg font-bold mb-1">Points</h2>
        <p className="text-sm text-luna-muted mb-3">
          Flat points per outcome. Only checked-in guests and bookings or tickets that went ahead earn; cancelled and no-show never do.
          Nothing is ever worked out from what a guest spends. Every value starts at 0.
        </p>
        <ConfigForm config={data.config} disabled={demo || !data.ready} />
      </section>

      {/* ── Catalogue ── */}
      <section>
        <h2 className="text-lg font-bold mb-1">Rewards catalogue</h2>
        <p className="text-sm text-luna-muted mb-3">Only active rewards with a points cost above 0 can be requested. Rewards have no cash value.</p>
        <div className="space-y-3">
          {data.catalogue.map(r => <RewardForm key={r.id} reward={r} disabled={demo || !data.ready} />)}
          <RewardForm disabled={demo || !data.ready} />
        </div>
      </section>
    </AppShell>
  )
}
