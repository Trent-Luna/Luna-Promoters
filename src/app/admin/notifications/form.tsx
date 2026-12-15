'use client'
import { useMemo, useState } from 'react'
import { useFormStatus } from 'react-dom'
import type { TierName } from '@/lib/pay/logic'
import {
  OFFER_BODY_MAX, OFFER_DAYS, OFFER_DAYS_DEFAULT, OFFER_OPENS, OFFER_TITLE_MAX, offerReach, pickOfferPeople,
  type Audience, type OfferPerson,
} from '@/lib/push/offers-logic'
import { sendNotification } from './actions'

const TIERS: TierName[] = ['bronze', 'silver', 'gold', 'elite']
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
type Kind = Audience['kind']

function Buttons({ count, canTest, ready, confirming, setConfirming }: {
  count: number; canTest: boolean; ready: boolean; confirming: boolean; setConfirming: (b: boolean) => void
}) {
  const { pending } = useFormStatus()
  if (confirming) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-luna-gold/35 p-4">
        <p className="text-sm font-semibold">Send this to {plural(count, 'promoter', 'promoters')}? It can&apos;t be unsent.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="test" value="0" disabled={pending} className="btn-gold">{pending ? 'Sending' : 'Yes, send it'}</button>
          <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="btn-ghost">Back</button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!ready || count === 0 || pending} onClick={() => setConfirming(true)} className="btn-gold">
        Send to {plural(count, 'promoter', 'promoters')}
      </button>
      {canTest && (
        <button type="submit" name="test" value="1" disabled={!ready || pending} className="btn-ghost">
          {pending ? 'Sending' : 'Send a test to my phone'}
        </button>
      )}
    </div>
  )
}

/**
 * Write a notification and choose who gets it. The count shown is worked out
 * here from the same rule the server uses (pickOfferPeople); the server works
 * it out again when Send is pressed and refuses if the two differ.
 */
export function NotificationForm({ people, venues, keys, canTest, nonce }: {
  people: OfferPerson[]; venues: string[]; keys: boolean; canTest: boolean; nonce: string
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<Kind>('all')
  const [staff, setStaff] = useState(false)
  const [tiers, setTiers] = useState<TierName[]>([])
  const [clubs, setClubs] = useState<string[]>([])
  const [ids, setIds] = useState<string[]>([])
  const [find, setFind] = useState('')
  const [confirming, setConfirming] = useState(false)

  const audience: Audience = kind === 'all' ? { kind, staff } : kind === 'tier' ? { kind, tiers } : kind === 'venue' ? { kind, venues: clubs } : { kind, ids }
  const picked = useMemo(() => pickOfferPeople(people, audience), [people, kind, staff, tiers, clubs, ids]) // eslint-disable-line react-hooks/exhaustive-deps
  const reach = offerReach(picked)
  const able = useMemo(() => people.filter(p => p.login), [people])
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase()
    return (q ? able.filter(p => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)) : able).slice(0, 60)
  }, [able, find])
  const ready = title.trim().length > 0 && body.trim().length > 0
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const change = (fn: () => void) => { fn(); setConfirming(false) }

  const KINDS: [Kind, string][] = [['all', 'Everyone'], ['tier', 'By tier'], ['venue', 'By club'], ['picked', 'Pick people']]

  return (
    <form action={sendNotification} className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
      onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault() }}>
      <input type="hidden" name="id" value={nonce} />
      <input type="hidden" name="audience" value={JSON.stringify(audience)} />
      <input type="hidden" name="expected" value={picked.length} />

      <div className="flex min-w-0 flex-col gap-5">
        <label className="block">
          <span className="label">Title <span className="font-normal text-luna-muted">({[...title].length}/{OFFER_TITLE_MAX})</span></span>
          <input name="title" required maxLength={OFFER_TITLE_MAX} value={title} onChange={e => change(() => setTitle(e.target.value))}
            className="input" placeholder="This Saturday at Eclipse" autoComplete="off" />
        </label>
        <label className="block">
          <span className="label">Message <span className="font-normal text-luna-muted">({[...body].length}/{OFFER_BODY_MAX})</span></span>
          <textarea name="body" required maxLength={OFFER_BODY_MAX} rows={3} value={body} onChange={e => change(() => setBody(e.target.value))}
            className="input" placeholder="What the offer is, and what they need to do to get it." />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Pressing it opens</span>
            <select name="opens" defaultValue="tonight" className="input">
              {Object.entries(OFFER_OPENS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Stays on the Tonight tab for</span>
            <select name="days" defaultValue={OFFER_DAYS_DEFAULT} className="input">
              {OFFER_DAYS.map(d => <option key={d} value={d}>{d === 1 ? '1 day' : d === 7 ? 'A week' : `${d} days`}</option>)}
            </select>
          </label>
        </div>

        <fieldset className="flex flex-col gap-3">
          <legend className="label">Who gets it</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Who gets it">
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => change(() => setKind(k))}
                className={`pill px-3 py-2 text-sm font-semibold ${kind === k ? 'bg-luna-gold text-black' : 'border border-white/[0.12] text-luna-text'}`}>{label}</button>
            ))}
          </div>

          {kind === 'all' && (
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input type="checkbox" checked={staff} onChange={e => change(() => setStaff(e.target.checked))} className="h-5 w-5" />
              <span>Include staff links <span className="text-luna-muted">(they aren&apos;t paid per head)</span></span>
            </label>
          )}

          {kind === 'tier' && (
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {TIERS.map(t => (
                <label key={t} className="flex min-h-[44px] items-center gap-2 text-sm">
                  <input type="checkbox" checked={tiers.includes(t)} onChange={() => change(() => setTiers(toggle(tiers, t)))} className="h-5 w-5" />
                  <span>{cap(t)} <span className="text-luna-muted">({able.filter(p => !p.staff && p.tier === t).length})</span></span>
                </label>
              ))}
            </div>
          )}

          {kind === 'venue' && (
            <div className="flex flex-col">
              <p className="mb-1 text-xs text-luna-muted">Promoters who have had a guest on the list there in the last 30 days.</p>
              {venues.length === 0 && <p className="text-sm text-luna-muted">Nobody has had a guest on a list in the last 30 days.</p>}
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {venues.map(v => (
                  <label key={v} className="flex min-h-[44px] items-center gap-2 text-sm">
                    <input type="checkbox" checked={clubs.includes(v)} onChange={() => change(() => setClubs(toggle(clubs, v)))} className="h-5 w-5" />
                    <span>{v} <span className="text-luna-muted">({able.filter(p => p.venues.includes(v)).length})</span></span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {kind === 'picked' && (
            <div className="flex flex-col gap-2">
              <input value={find} onChange={e => setFind(e.target.value)} className="input" placeholder="Find a promoter by name or code" aria-label="Find a promoter" />
              <div className="max-h-[280px] overflow-y-auto rounded-xl border border-white/[0.07]">
                {shown.map(p => (
                  <label key={p.id} className="flex min-h-[44px] items-center gap-3 border-b border-white/[0.05] px-3 text-sm last:border-b-0">
                    <input type="checkbox" checked={ids.includes(p.id)} onChange={() => change(() => setIds(toggle(ids, p.id)))} className="h-5 w-5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{p.name} <span className="text-luna-muted">· {p.code} · {cap(p.tier)}</span></span>
                    <span className="shrink-0 text-xs text-luna-muted">{p.offersOn ? (p.phones ? 'Offers on' : 'Offers on, no phone') : 'Tonight tab only'}</span>
                  </label>
                ))}
                {shown.length === 0 && <p className="p-3 text-sm text-luna-muted">Nobody by that name with a login.</p>}
              </div>
              <p className="text-xs text-luna-muted">{plural(ids.length, 'person', 'people')} picked{able.length > shown.length && !find ? '. Type a name to find the rest.' : ''}</p>
            </div>
          )}
        </fieldset>

        <div aria-live="polite" className="rounded-xl bg-white/[0.03] p-4 text-sm">
          <p className="font-semibold">Goes on the Tonight tab of {plural(reach.promoters, 'promoter', 'promoters')}.</p>
          <p className="mt-1 text-luna-muted">
            {plural(reach.offersOn, 'has', 'have')} Offers from Luna switched on{keys ? `: ${plural(reach.phones, 'phone gets', 'phones get')} a notification now.` : ". No phone will be notified until Apple's key is in Vercel."}
          </p>
        </div>

        <Buttons count={picked.length} canTest={canTest} ready={ready} confirming={confirming} setConfirming={setConfirming} />
      </div>

      <div className="min-w-0">
        <p className="label">On their lock screen</p>
        <div className="rounded-2xl border border-white/[0.07] bg-black/40 p-4">
          <div className="rounded-2xl bg-white/[0.08] p-3">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-luna-muted"><span>Luna Promoters</span><span>now</span></div>
            <p className="mt-1 break-words text-[15px] font-semibold leading-snug">{title.trim() || 'Your title'}</p>
            <p className="mt-0.5 break-words text-[14px] leading-snug text-luna-text/90">{body.trim() || 'Your message.'}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-luna-muted">Keep it to what the offer is and what to do. A phone shows about four lines before it cuts off.</p>
      </div>
    </form>
  )
}
