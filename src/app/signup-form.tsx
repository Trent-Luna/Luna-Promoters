'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const AGREEMENTS = [
  'I agree to follow Luna Group promoter guidelines.',
  'I consent to Luna Group contacting me about promoter opportunities.',
]

const ROLES: { value: string; label: string }[] = [
  { value: 'promoter', label: 'Promoter' }, { value: 'dj', label: 'DJ' }, { value: 'staff', label: 'Staff' },
]

export function PromoterSignupForm({
  refCode = '', initialCategory = 'promoter', lockCategory = false, preferredVenue = null, nightSlug = null,
  look, onCategory, previewing = false,
}: {
  refCode?: string; initialCategory?: string; lockCategory?: boolean; preferredVenue?: string | null; nightSlug?: string | null
  /** 'score' = the green and black layout (pay switched on). Left out, the form is exactly as it always was. */
  look?: 'score'
  /** Tells the page which role is picked, so it can show or hide the pay pitch. */
  onCategory?: (category: string) => void
  /** An admin looking ahead with ?preview=1: carried on to the next page. */
  previewing?: boolean
}) {
  const router = useRouter()
  const [more, setMore] = useState(false)
  const [f, setF] = useState({
    full_name: '', mobile: '', email: '', dob: '',
    instagram: '', tiktok: '', facebook: '', suburb: '', category: initialCategory, ref: refCode,
  })
  const [agreed, setAgreed] = useState<boolean[]>(AGREEMENTS.map(() => false))
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const set = (k: string, v: string) => setF(p => ({ ...p, [k]: v }))
  const allAgreed = agreed.every(Boolean)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!allAgreed) { setErr('Please accept all agreement points to continue.'); return }
    const age = (Date.now() - new Date(f.dob).getTime()) / (365.25 * 864e5)
    if (!f.dob || age < 18) { setErr('You must be 18 years or older to apply.'); return }
    setLoading(true)
    try {
      let ip: string | null = null
      try { ip = (await (await fetch('/api/signup-ip')).json()).ip } catch {}
      const supabase = createClient()
      const { data, error } = await supabase.rpc('submit_promoter_application', {
        p_full_name: f.full_name.trim(), p_mobile: f.mobile.trim(), p_email: f.email.trim(),
        p_dob: f.dob, p_instagram: f.instagram, p_tiktok: f.tiktok, p_facebook: f.facebook,
        p_suburb: f.suburb, p_preferred_venue: preferredVenue,
        p_other_venues: [], p_agreement: true, p_marketing: true, p_ip: ip, p_ref_code: f.ref.trim() || null,
        p_category: f.category,
      })
      if (error) throw error
      if (!data?.ok) {
        const m: Record<string, string> = {
          under_18: 'You must be 18 years or older to apply.',
          email_exists: 'An application with this email already exists.',
          mobile_exists: 'An application with this mobile number already exists.',
          agreement_required: 'Please accept all agreement points.',
        }
        setErr(m[data?.error] || 'Could not submit application. Please check your details.')
        return
      }
      // A night's applicant lands on that night's success page (?v=sonda).
      const q = new URLSearchParams()
      if (data.auto_approved) q.set('approved', '1')
      if (nightSlug) q.set('v', nightSlug)
      // The green and black pages hand the role on, so the next page matches.
      if (look === 'score') { q.set('c', f.category); if (previewing) q.set('preview', '1') }
      const qs = q.toString()
      router.push(qs ? `/signup/success?${qs}` : '/signup/success')
    } catch (e: any) {
      setErr(e.message || 'Something went wrong. Please try again.')
    } finally { setLoading(false) }
  }

  if (look === 'score') {
    const pick = (c: string) => { set('category', c); onCategory?.(c) }
    return (
      <form onSubmit={submit} className="space-y-4">
        {!lockCategory && (
          <div>
            <div className="label" id="join-as">I&apos;m signing up as</div>
            <div className="sc-seg" role="radiogroup" aria-labelledby="join-as">
              {ROLES.map(r => (
                <button key={r.value} type="button" role="radio" aria-checked={f.category === r.value}
                  onClick={() => pick(r.value)}>{r.label}</button>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-x-3.5">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="join-name">Full name</label>
            <input id="join-name" className="input" required autoComplete="name"
              value={f.full_name} onChange={e => set('full_name', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="join-mobile">Mobile</label>
            <input id="join-mobile" className="input" required type="tel" autoComplete="tel" placeholder="04xx xxx xxx"
              value={f.mobile} onChange={e => set('mobile', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="join-email">Email</label>
            <input id="join-email" className="input" required type="email" autoComplete="email"
              value={f.email} onChange={e => set('email', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="join-dob">Date of birth <span className="font-normal">(18 or over)</span></label>
            <input id="join-dob" className="input" required type="date" autoComplete="bday"
              value={f.dob} onChange={e => set('dob', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="join-ig">Instagram</label>
            <input id="join-ig" className="input" placeholder="@handle" autoCapitalize="none"
              value={f.instagram} onChange={e => set('instagram', e.target.value)} />
          </div>
        </div>

        <div>
          <button type="button" className="sc-more" aria-expanded={more} aria-controls="join-more"
            onClick={() => setMore(m => !m)}>
            <span>More about you <span className="sc-muted">(optional)</span></span>
            <span aria-hidden className="sc-lime text-[22px] leading-none">{more ? '−' : '+'}</span>
          </button>
          <div id="join-more" className={more ? 'mt-3 grid gap-3 sm:grid-cols-2 sm:gap-x-3.5' : 'hidden'}>
            <div>
              <label className="label" htmlFor="join-suburb">Suburb</label>
              <input id="join-suburb" className="input" autoComplete="address-level2"
                value={f.suburb} onChange={e => set('suburb', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="join-tiktok">TikTok</label>
              <input id="join-tiktok" className="input" placeholder="@handle" autoCapitalize="none"
                value={f.tiktok} onChange={e => set('tiktok', e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="join-fb">Facebook profile</label>
              <input id="join-fb" className="input" placeholder="facebook.com/…" autoCapitalize="none"
                value={f.facebook} onChange={e => set('facebook', e.target.value)} />
            </div>
          </div>
        </div>

        {f.category === 'promoter' && (
          <div>
            <label className="label" htmlFor="join-ref">Referral code <span className="font-normal">(optional)</span></label>
            <input id="join-ref" className="input" placeholder="Code of the promoter who sent you" autoCapitalize="characters"
              value={f.ref} onChange={e => set('ref', e.target.value.trim())} />
          </div>
        )}

        <div className="space-y-2 pt-1">
          {AGREEMENTS.map((a, i) => (
            <label key={i} className="flex min-h-[44px] cursor-pointer items-start gap-3 text-[14px] leading-5">
              <input type="checkbox" className="mt-px shrink-0" checked={agreed[i]}
                onChange={e => setAgreed(p => p.map((x, j) => j === i ? e.target.checked : x))} />
              <span>{a}</span>
            </label>
          ))}
        </div>

        {err && <p role="alert" className="sc-coral text-[14px] leading-5">{err}</p>}
        <button className="sc-btn h-[52px] w-full text-[16px]" disabled={loading || !allAgreed}>
          {loading ? 'Sending…' : 'Send my application'}
        </button>
        {!allAgreed && !loading && (
          <p className="sc-muted text-center text-[13px] leading-[18px]">Tick both boxes above to send it.</p>
        )}
        <p className="sc-muted text-center text-[13px] leading-[18px]">
          By sending this you agree to the{' '}
          <a href="/terms" target="_blank" className="underline" style={{ color: '#f4f4f0' }}>Terms and Conditions</a>. How we handle your
          details: <a href="/privacy" target="_blank" className="underline" style={{ color: '#f4f4f0' }}>Privacy</a>.
        </p>
      </form>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        {!lockCategory && (
          <div className="sm:col-span-2">
            <label className="label">I'm signing up as *</label>
            <select className="input" value={f.category} onChange={e => set('category', e.target.value)}>
              <option value="promoter">Promoter</option>
              <option value="dj">DJ</option>
              <option value="staff">Staff</option>
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="label">Full name *</label>
          <input className="input" required value={f.full_name} onChange={e => set('full_name', e.target.value)} />
        </div>
        <div>
          <label className="label">Mobile number *</label>
          <input className="input" required type="tel" placeholder="04xx xxx xxx"
            value={f.mobile} onChange={e => set('mobile', e.target.value)} />
        </div>
        <div>
          <label className="label">Email address *</label>
          <input className="input" required type="email" value={f.email} onChange={e => set('email', e.target.value)} />
        </div>
        <div>
          <label className="label">Date of birth * <span className="text-luna-muted font-normal">(must be 18+)</span></label>
          <input className="input" required type="date" value={f.dob} onChange={e => set('dob', e.target.value)} />
        </div>
        <div>
          <label className="label">Suburb</label>
          <input className="input" value={f.suburb} onChange={e => set('suburb', e.target.value)} />
        </div>
        <div>
          <label className="label">Instagram</label>
          <input className="input" placeholder="@handle" value={f.instagram} onChange={e => set('instagram', e.target.value)} />
        </div>
        <div>
          <label className="label">TikTok</label>
          <input className="input" placeholder="@handle" value={f.tiktok} onChange={e => set('tiktok', e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Facebook profile</label>
          <input className="input" placeholder="facebook.com/…" value={f.facebook} onChange={e => set('facebook', e.target.value)} />
        </div>
        {f.category === 'promoter' && (
          <div className="sm:col-span-2">
            <label className="label">Referral code <span className="text-luna-muted font-normal">(optional — enter the code of the promoter who referred you)</span></label>
            <input className="input" placeholder="e.g. GRACE" value={f.ref} onChange={e => set('ref', e.target.value.trim())} />
          </div>
        )}
      </div>

      <div className="card bg-luna-surface p-4 space-y-3">
        <p className="text-sm font-semibold">Promoter agreement</p>
        {AGREEMENTS.map((a, i) => (
          <label key={i} className="flex items-start gap-3 text-sm text-luna-text cursor-pointer">
            <input type="checkbox" className="mt-1 accent-luna-gold w-4 h-4" checked={agreed[i]}
              onChange={e => setAgreed(p => p.map((x, j) => j === i ? e.target.checked : x))} />
            <span>{a}</span>
          </label>
        ))}
      </div>

      <p className="text-xs text-luna-muted">
        By submitting you agree to our <a href="/terms" target="_blank" className="underline hover:text-white">Terms &amp; Conditions</a>. See also our <a href="/privacy" target="_blank" className="underline hover:text-white">Privacy</a> notice.
      </p>
      {err && <p className="text-sm text-red-400">{err}</p>}
      <button className="btn-gold w-full btn-lg" disabled={loading || !allAgreed}>
        {loading ? 'Submitting…' : 'Submit application'}
      </button>
      {!nightSlug && (
        <p className="text-xs text-luna-muted text-center">
          Your application will be reviewed by the Luna Group team. You'll receive access once approved.
        </p>
      )}
    </form>
  )
}
