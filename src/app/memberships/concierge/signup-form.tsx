'use client'
import { useState } from 'react'
import {
  AGREEMENTS, ERROR_TEXT, PROPERTY_TYPES, brisbaneToday, normalise, validateApplication,
} from '@/lib/concierge/signup'

type Agreement = (typeof AGREEMENTS)[number]['key']

/**
 * The concierge application (mock-up 2). The rules are the server's own
 * (src/lib/concierge/signup.ts), checked here first so a mistake shows
 * before anything is sent, and again on the server, which is what counts.
 */
export function ConciergeSignupForm({ refCode = '' }: { refCode?: string }) {
  const [f, setF] = useState({
    full_name: '', mobile: '', email: '', dob: '', property_name: '', property_type: '',
    position_title: '', suburb: '',
  })
  const [agreed, setAgreed] = useState<Record<Agreement, boolean>>({ employer_ok: false, terms: false, contact: false })
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF(p => ({ ...p, [k]: v }))
  const allAgreed = agreed.employer_ok && agreed.terms && agreed.contact

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const app = normalise({ ...f, ...agreed, ref: refCode })
    const problem = validateApplication(app, brisbaneToday())
    if (problem) { setErr(ERROR_TEXT[problem]); return }
    setLoading(true)
    try {
      const res = await fetch('/api/concierge/signup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(app),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        setErr(ERROR_TEXT[data?.error] || 'Could not submit your application. Please check your details.')
        return
      }
      setDone(true)
    } catch {
      setErr('Something went wrong. Please try again.')
    } finally { setLoading(false) }
  }

  if (done) {
    return (
      <div role="status" className="text-center py-6">
        <div className="text-3xl" aria-hidden>🛎️</div>
        <h3 className="text-xl font-bold mt-3">Application received</h3>
        <p className="text-sm text-luna-muted mt-2">
          Thanks. The Luna Group team will review it and be in touch. Once you&apos;re approved you can log in to see
          your code, link and QR card.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="cc-name">Full name *</label>
          <input id="cc-name" className="input" required autoComplete="name" maxLength={100}
            value={f.full_name} onChange={e => set('full_name', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cc-mobile">Mobile number *</label>
          <input id="cc-mobile" className="input" required type="tel" autoComplete="tel" placeholder="04xx xxx xxx" maxLength={20}
            value={f.mobile} onChange={e => set('mobile', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cc-email">Work email *</label>
          <input id="cc-email" className="input" required type="email" autoComplete="email" placeholder="you@yourhotel.com.au" maxLength={160}
            value={f.email} onChange={e => set('email', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cc-dob">Date of birth * <span className="text-luna-muted font-normal">(must be 18+)</span></label>
          <input id="cc-dob" className="input" required type="date" autoComplete="bday"
            value={f.dob} onChange={e => set('dob', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cc-property">Hotel / property name *</label>
          <input id="cc-property" className="input" required autoComplete="organization" maxLength={120}
            value={f.property_name} onChange={e => set('property_name', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cc-type">Property type *</label>
          <select id="cc-type" className="input" required value={f.property_type} onChange={e => set('property_type', e.target.value)}>
            <option value="" disabled>Select one…</option>
            {PROPERTY_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cc-role">Your role *</label>
          <input id="cc-role" className="input" required autoComplete="organization-title" placeholder="e.g. Head Concierge, Guest Services" maxLength={80}
            value={f.position_title} onChange={e => set('position_title', e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="cc-suburb">Suburb</label>
          <input id="cc-suburb" className="input" autoComplete="address-level2" maxLength={80}
            value={f.suburb} onChange={e => set('suburb', e.target.value)} />
        </div>
      </div>

      <div className="card bg-luna-surface p-4 space-y-3">
        <p className="text-sm font-semibold">Your agreement</p>
        {AGREEMENTS.map(a => (
          <label key={a.key} className="flex items-start gap-3 text-sm text-luna-text cursor-pointer">
            <input type="checkbox" className="mt-1 accent-luna-gold w-4 h-4" checked={agreed[a.key]}
              onChange={e => setAgreed(p => ({ ...p, [a.key]: e.target.checked }))} />
            <span>
              {a.key === 'terms'
                ? <>I agree to the <a href="/memberships/concierge/terms" target="_blank" className="underline hover:text-white">Luna Concierge terms and guidelines</a>.</>
                : a.text}
            </span>
          </label>
        ))}
      </div>

      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button className="btn-gold w-full btn-lg" disabled={loading || !allAgreed}>
        {loading ? 'Submitting…' : 'Submit application'}
      </button>
      <p className="text-xs text-luna-muted">
        By submitting you agree to our <a href="/memberships/concierge/terms" target="_blank" className="underline hover:text-white">Terms &amp; Conditions</a>. See
        also our <a href="/privacy" target="_blank" className="underline hover:text-white">Privacy</a> notice.
      </p>
    </form>
  )
}
