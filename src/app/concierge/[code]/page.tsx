import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { Logo } from '@/components/Logo'
import { createServiceClient } from '@/lib/supabase/server'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { conciergeDemo, DEMO_CODE, DEMO_CONCIERGE } from '@/lib/concierge/demo'
import { loadConciergeByCode } from '@/lib/concierge/data'
import { GUEST_DISCLAIMER, GUEST_PERKS } from '@/lib/concierge/copy'
import { GROUP_LABEL, GROUP_ORDER, plausibleCode, venueButtons, venuesIn } from '@/lib/concierge/venues'
import { rateLimited } from '@/lib/offcampus/rate-limit'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Recommended by your concierge · Luna Group', robots: { index: false } }

const GOLD = '#d4a24c'
const goldPill = { background: 'rgba(212,162,76,.15)', color: '#e0b877' }

/**
 * The page a concierge's code opens (mock-up 4): every Luna venue, with only
 * the buttons that exist today, each carrying the code (src/lib/concierge/venues.ts).
 *
 * 404 while CONCIERGE_ENABLED is off, and for a code that is not an approved
 * concierge's. Lookups are rate-limited per IP like the other public pages,
 * so the page cannot be used to guess codes quickly.
 */
export default async function ConciergeGuestPage({ params }: { params: Promise<{ code: string }> }) {
  if (!conciergeEnabled()) notFound()
  const { code: raw } = await params
  const code = String(raw ?? '').trim()
  if (!plausibleCode(code)) notFound()

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (rateLimited(`concierge-code:${ip}`, 60, 60_000)) {
    return (
      <main className="min-h-screen flex items-center justify-center p-5 text-center">
        <div><div className="flex justify-center mb-6"><Logo size={36} /></div>
          <p className="text-luna-muted">Too many requests. Please wait a minute and try again.</p></div>
      </main>
    )
  }

  const concierge = conciergeDemo() && code === DEMO_CODE
    ? { code: DEMO_CODE, propertyName: DEMO_CONCIERGE.propertyName }
    : await loadConciergeByCode(createServiceClient(), code)
  if (!concierge) notFound()
  const hotel = concierge.propertyName

  return (
    <main className="min-h-screen">
      <div className="max-w-md mx-auto px-4 pb-10">
        <header className="pt-5 pb-2.5"><Logo size={30} /></header>

        <section className="text-center pt-2.5">
          <span className="pill" style={goldPill}>Recommended by {hotel} concierge</span>
          <h1 className="text-[32px] leading-tight font-extrabold tracking-tight mt-3.5 mb-2">Your night out,<br />sorted</h1>
          <p className="text-luna-muted text-[15px]">
            Luna Group venues across Brisbane and the Gold Coast, picked for you by the concierge team at {hotel}.
          </p>
        </section>

        <h2 className="text-xs tracking-[.14em] uppercase text-luna-muted font-semibold mt-6 mb-2.5">What you get</h2>
        <div className="card p-[18px]">
          {GUEST_PERKS.map((p, i) => (
            <div key={p.title} className={`flex gap-3 ${i === 0 ? 'pb-3' : 'py-3 border-t border-white/[0.07]'}`}>
              <span className="text-[22px] w-7 shrink-0" aria-hidden>{p.icon}</span>
              <div><b className="block text-[15px]">{p.title}</b><span className="text-luna-muted text-[13px]">{p.text}</span></div>
            </div>
          ))}
        </div>

        {GROUP_ORDER.map(g => (
          <section key={g}>
            <h2 className="text-xs tracking-[.14em] uppercase text-luna-muted font-semibold mt-6 mb-2.5">{GROUP_LABEL[g]}</h2>
            {venuesIn(g).map(v => {
              const buttons = venueButtons(v, concierge.code)
              if (buttons.length === 0) return null
              return (
                <div key={v.key} className="card p-[18px] mb-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[19px] font-bold">{v.name}</h3>
                    <span className="pill" style={v.tag === 'Restaurant' ? goldPill : { background: 'rgba(255,255,255,.1)', color: '#fff' }}>{v.tag}</span>
                  </div>
                  <p className="text-luna-muted text-sm mt-1 mb-3.5">{v.blurb}</p>
                  <div className="flex flex-wrap gap-2">
                    {buttons.map((b, i) => (
                      <a key={b.kind} href={b.href}
                        className="flex-1 basis-0 min-w-[96px] text-center text-sm font-semibold py-[11px] px-2 rounded-[10px] border"
                        style={i === 0
                          ? { background: GOLD, borderColor: GOLD, color: '#09090b' }
                          : { background: '#0e0e10', borderColor: 'rgba(255,255,255,.12)', color: '#fafafa' }}>
                        {b.label}
                      </a>
                    ))}
                  </div>
                </div>
              )
            })}
          </section>
        ))}

        <p className="text-xs text-luna-muted text-center mt-5 leading-relaxed">
          {GUEST_DISCLAIMER}{' '}
          By continuing you agree to our <a href="/terms" className="underline hover:text-white">Terms &amp; Conditions</a>.
        </p>
        <p className="text-xs text-luna-muted text-center mt-2.5">Recommended by {hotel} concierge · Code {concierge.code}</p>
      </div>
    </main>
  )
}
