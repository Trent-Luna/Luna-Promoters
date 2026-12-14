import { Logo } from '@/components/Logo'
import { PromoterSignupForm } from '../signup-form'
import Link from 'next/link'
import { JoinView } from '@/components/join/JoinView'
import { joinLook } from '@/lib/join-look'

type Category = 'promoter' | 'dj' | 'staff' | 'close_friend'

const COPY: Record<Category, { pill: string; title: string; blurb: string; formTitle: string; formNote: string }> = {
  promoter: {
    pill: 'Promoter',
    title: 'Become a Luna Group promoter',
    blurb: 'Bring the crowd to Eclipse, Eclipse AfterDark, Su Casa Brisbane and Pump Nightclub. Climb the leaderboard, unlock tiers and earn real rewards.',
    formTitle: 'Promoter application',
    formNote: 'Applications are reviewed by the Luna Group team. You must be 18 or older.',
  },
  dj: {
    pill: 'Luna Group DJ',
    title: 'Luna Group DJ sign-up',
    blurb: 'For Luna Group DJs. Register your details to get set up in the Luna Group system.',
    formTitle: 'DJ sign-up',
    formNote: 'Your details will be reviewed by the Luna Group team. You must be 18 or older.',
  },
  close_friend: {
    pill: 'Close Friends',
    title: 'Become a Close Friend',
    blurb: 'Wednesday nights at Su Casa Rooftop. Bring your people, get them through the door, and the week\u2019s top Close Friends get looked after.',
    formTitle: 'Close Friends sign-up',
    formNote: 'Applications are reviewed by the Luna Group team. You must be 18 or older.',
  },
  staff: {
    pill: 'Luna Group Staff',
    title: 'Luna Group staff sign-up',
    blurb: 'For Luna Group team members. Register your details to get set up in the Luna Group system.',
    formTitle: 'Staff sign-up',
    formNote: 'Your details will be reviewed by the Luna Group team. You must be 18 or older.',
  },
}

/** Shared server layout for the promoter / DJ / staff application flows.
 *  All three use the existing promoter application (category preset). */
export async function ApplyLayout({ category, refCode = '', preview }: { category: Category; refCode?: string; preview?: string }) {
  const c = COPY[category]
  // Promoter, DJ and staff go green and black once promoter pay is switched on.
  // Close Friends is its own Wednesday scheme and keeps the page it has.
  if (category !== 'close_friend') {
    const look = await joinLook(preview)
    if (look.on) {
      return <JoinView deal={look.deal} refCode={refCode} initialCategory={category} lockCategory hubLink previewing={look.previewing} />
    }
  }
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
        <span className="pill bg-white/10 text-white mb-4">{c.pill}</span>
        <h1 className="text-4xl font-extrabold tracking-tight">{c.title}</h1>
        <p className="text-luna-muted mt-3 max-w-md mx-auto">{c.blurb}</p>
      </section>

      <section className="max-w-2xl mx-auto px-5 pb-16">
        <div className="card p-6 sm:p-8">
          <h2 className="text-lg font-bold mb-1">{c.formTitle}</h2>
          <p className="text-sm text-luna-muted mb-6">{c.formNote}</p>
          <PromoterSignupForm refCode={refCode} initialCategory={category} lockCategory />
        </div>
      </section>
    </main>
  )
}
