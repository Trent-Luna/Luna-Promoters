import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Logo } from '@/components/Logo'
import { conciergeEnabled } from '@/lib/concierge/flag'
import { ConciergeSignupForm } from './signup-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Join Luna Concierge · Luna Group' }

/**
 * Luna Concierge sign-up (mock-up 2): the memberships look, the same as the
 * Close Friends page. The answers go to /api/concierge/signup, which makes a
 * promoters row in the 'concierge' category, pending, plus the property
 * details; a person at Luna approves it in Admin > Promoters or
 * Admin > Concierge, the same approval every promoter goes through.
 *
 * 404 while CONCIERGE_ENABLED is off.
 */
export default async function ConciergeSignupPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  if (!conciergeEnabled()) notFound()
  const { ref } = await searchParams
  return (
    <main className="min-h-screen">
      <header className="max-w-2xl mx-auto px-5 pt-8 flex items-center justify-between">
        <Logo size={34} />
        <div className="flex items-center gap-4">
          <Link href="/memberships" className="text-sm text-luna-muted hover:text-white">← Memberships</Link>
          <Link href="/login" className="text-sm text-luna-muted hover:text-white">Login</Link>
        </div>
      </header>

      <section className="max-w-2xl mx-auto px-5 pt-10 pb-6 text-center">
        <span className="pill mb-4" style={{ background: 'rgba(212,162,76,.15)', color: '#e0b877' }}>Luna Concierge</span>
        <h1 className="text-4xl font-extrabold tracking-tight">Join Luna Concierge</h1>
        <p className="text-luna-muted mt-3 max-w-md mx-auto">
          Get your own code, link and QR card. Send your guests our way and earn rewards.
        </p>
      </section>

      <section className="max-w-2xl mx-auto px-5 pb-16">
        <div className="card p-6 sm:p-8">
          <h2 className="text-lg font-bold mb-1">Concierge sign-up</h2>
          <p className="text-sm text-luna-muted mb-6">Applications are reviewed by the Luna Group team. You must be 18 or older.</p>
          <ConciergeSignupForm refCode={typeof ref === 'string' ? ref.slice(0, 40) : ''} />
        </div>
        <p className="text-center text-xs text-luna-muted mt-6">
          Your application will be reviewed by the Luna Group team. You&apos;ll receive your code once approved.
        </p>
      </section>
    </main>
  )
}
