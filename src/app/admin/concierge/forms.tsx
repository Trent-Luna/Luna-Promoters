'use client'
import { useState, useTransition } from 'react'
import type { AdminReward } from '@/lib/concierge/data'
import type { PointsConfig } from '@/lib/concierge/points'
import { savePointsConfig, saveReward, setRedemptionStatus } from './actions'

const ERR: Record<string, string> = {
  bad_transition: 'That request has already moved on. Refresh the page.',
  reference_required: 'Add a reference before marking it issued.',
  not_authorised: 'Admins only.',
  title_required: 'Give the reward a title.',
}
const say = (e?: string) => ERR[e ?? ''] ?? 'Could not save. Please try again.'

/** Approve / Reject a request, then Mark issued with a reference. */
export function RedemptionActions({ id, status }: { id: string; status: 'requested' | 'approved' | 'issued' | 'rejected' }) {
  const [pending, start] = useTransition()
  const [ref, setRef] = useState('')
  const [err, setErr] = useState('')
  const run = (s: 'approved' | 'issued' | 'rejected') => start(async () => {
    setErr('')
    const r = await setRedemptionStatus(id, s, ref)
    if (!r.ok) setErr(say(r.error))
  })
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-1.5">
        {status === 'requested' && (
          <button className="btn-gold !py-1.5 !px-3 text-xs" disabled={pending} onClick={() => run('approved')}>Approve</button>
        )}
        {status === 'approved' && (
          <>
            <input className="input !py-1.5 !px-2.5 text-xs w-40" placeholder="Reference" maxLength={120} aria-label="Reference"
              value={ref} onChange={e => setRef(e.target.value)} />
            <button className="btn-gold !py-1.5 !px-3 text-xs" disabled={pending || !ref.trim()} onClick={() => run('issued')}>Mark issued</button>
          </>
        )}
        {(status === 'requested' || status === 'approved') && (
          <button className="btn-ghost !py-1.5 !px-3 text-xs !text-red-400" disabled={pending} onClick={() => run('rejected')}>Reject</button>
        )}
      </div>
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
    </div>
  )
}

const POINT_FIELDS: { key: keyof PointsConfig; label: string }[] = [
  { key: 'pts_guest_checkin', label: 'Per guest checked in at a club' },
  { key: 'pts_dining_completed', label: 'Per dining booking completed' },
  { key: 'pts_booth_completed', label: 'Per VIP booth booking completed' },
  { key: 'pts_ticket_paid', label: 'Per paid event ticket' },
  { key: 'pts_guest_signup', label: 'Per guest list sign-up (credited once the guest is checked in)' },
]
const TIER_FIELDS: { key: keyof PointsConfig; label: string }[] = [
  { key: 'tier_bronze', label: 'Bronze' }, { key: 'tier_silver', label: 'Silver' },
  { key: 'tier_gold', label: 'Gold' }, { key: 'tier_elite', label: 'Elite' },
]

export function ConfigForm({ config, disabled }: { config: PointsConfig; disabled: boolean }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  return (
    <form className="card p-5 space-y-5" action={fd => start(async () => {
      const r = await savePointsConfig(fd)
      setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: say(r.error) })
    })}>
      <fieldset disabled={disabled || pending} className="space-y-5">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {POINT_FIELDS.map(f => (
            <div key={f.key}>
              <label className="label" htmlFor={`cfg-${f.key}`}>{f.label}</label>
              <input id={`cfg-${f.key}`} name={f.key} className="input" type="number" min={0} max={100000} step={1}
                defaultValue={Number(config[f.key])} />
            </div>
          ))}
        </div>
        <div>
          <p className="text-sm font-semibold mb-1">Tiers</p>
          <p className="text-xs text-luna-muted mb-3">Points earned in a calendar month to reach each tier. 0 = not set; while nothing above Bronze is set, concierges see no tier bar.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {TIER_FIELDS.map(f => (
              <div key={f.key}>
                <label className="label" htmlFor={`cfg-${f.key}`}>{f.label}</label>
                <input id={`cfg-${f.key}`} name={f.key} className="input" type="number" min={0} step={1} defaultValue={Number(config[f.key])} />
              </div>
            ))}
          </div>
        </div>
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input type="checkbox" name="live" className="mt-1 accent-luna-gold w-4 h-4" defaultChecked={config.live} />
          <span><b>Live</b> <span className="text-luna-muted">· points are credited to concierges. Off: nothing is credited, whatever the values above.</span></span>
        </label>
        <div className="flex items-center gap-3">
          <button className="btn-gold">{pending ? 'Saving…' : 'Save points'}</button>
          {msg && <span role="status" className={`text-sm ${msg.ok ? 'text-emerald-300' : 'text-red-400'}`}>{msg.text}</span>}
        </div>
      </fieldset>
    </form>
  )
}

/** One catalogue reward, or (no reward) the form to add one. */
export function RewardForm({ reward, disabled }: { reward?: AdminReward; disabled: boolean }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const idp = reward?.id ?? 'new'
  return (
    <form className="card p-4" action={fd => start(async () => {
      const r = await saveReward(fd)
      setMsg(r.ok ? { ok: true, text: reward ? 'Saved.' : 'Added.' } : { ok: false, text: say(r.error) })
    })}>
      <fieldset disabled={disabled || pending} className="grid sm:grid-cols-[1fr_2fr_120px_auto_auto] gap-3 items-end">
        {reward && <input type="hidden" name="id" value={reward.id} />}
        <div>
          <label className="label" htmlFor={`rw-t-${idp}`}>{reward ? 'Reward' : 'New reward'}</label>
          <input id={`rw-t-${idp}`} name="title" className="input" required maxLength={80} defaultValue={reward?.title ?? ''}
            placeholder={reward ? '' : 'e.g. Dining experience for two'} />
        </div>
        <div>
          <label className="label" htmlFor={`rw-d-${idp}`}>Description</label>
          <input id={`rw-d-${idp}`} name="description" className="input" maxLength={300} defaultValue={reward?.description ?? ''} />
        </div>
        <div>
          <label className="label" htmlFor={`rw-p-${idp}`}>Points</label>
          <input id={`rw-p-${idp}`} name="points_cost" className="input" type="number" min={0} step={1} defaultValue={reward?.points_cost ?? 0} />
        </div>
        <label className="flex items-center gap-2 text-sm pb-3 cursor-pointer">
          <input type="checkbox" name="active" className="accent-luna-gold w-4 h-4" defaultChecked={reward?.active ?? false} /> Active
        </label>
        <div className="pb-1">
          <button className={reward ? 'btn-ghost' : 'btn-gold'}>{pending ? 'Saving…' : reward ? 'Save' : 'Add'}</button>
        </div>
      </fieldset>
      {msg && <p role="status" className={`text-sm mt-2 ${msg.ok ? 'text-emerald-300' : 'text-red-400'}`}>{msg.text}</p>}
    </form>
  )
}
