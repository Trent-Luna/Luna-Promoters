import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Logo } from '@/components/Logo'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { CONCIERGE_TERMS } from '@/lib/concierge/terms'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Luna Concierge terms · Luna Group' }

/**
 * Luna Concierge terms and guidelines. A page of its own so the guest list
 * terms at /terms stay exactly as they are. 404 while CONCIERGE_ENABLED is off.
 */
export default function ConciergeTermsPage() {
  if (!conciergeEnabled()) notFound()
  return (
    <main className="min-h-screen">
      <header className="max-w-2xl mx-auto px-5 pt-8 flex items-center justify-between">
        <Logo size={30} />
        <Link href="/memberships/concierge" className="text-sm text-luna-muted hover:text-white">← Luna Concierge</Link>
      </header>
      <section className="max-w-2xl mx-auto px-5 py-10">
        <h1 className="text-3xl font-extrabold mb-1">Luna Concierge terms</h1>
        <p className="text-luna-muted text-sm mb-8">Luna Group Hospitality · Concierge program</p>
        <div className="space-y-6">
          {CONCIERGE_TERMS.map(s => (
            <div key={s.h}>
              <h2 className="font-bold mb-1.5">{s.h}</h2>
              {s.p.map((para, i) => (
                <p key={i} className="text-luna-muted text-sm leading-relaxed mb-2">{para}</p>
              ))}
            </div>
          ))}
        </div>
        <p className="text-xs text-luna-muted mt-10">
          See also the <Link href="/terms" className="underline hover:text-white">Luna Group Terms &amp; Conditions</Link> and{' '}
          <Link href="/privacy" className="underline hover:text-white">Privacy</Link> notice.
        </p>
      </section>
    </main>
  )
}
