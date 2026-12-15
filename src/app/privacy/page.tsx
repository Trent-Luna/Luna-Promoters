import { Logo } from '@/components/Logo'
import Link from 'next/link'
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from '@/lib/privacy-notice'

export const metadata = { title: 'Privacy · Luna Promoters' }

/** Luna Promoters' privacy notice; the words live in src/lib/privacy-notice.ts. */
export default function PrivacyPage() {
  return (
    <main className="min-h-screen">
      <header className="max-w-2xl mx-auto px-5 pt-8 flex items-center justify-between">
        <Logo size={30} />
        <Link href="/login" className="text-sm text-luna-muted hover:text-white">Sign in</Link>
      </header>
      <section className="max-w-2xl mx-auto px-5 py-10">
        <h1 className="text-3xl font-extrabold mb-1">Privacy</h1>
        <p className="text-luna-muted text-sm mb-8">Luna Promoters · Updated {PRIVACY_UPDATED}</p>
        <div className="space-y-6">
          {PRIVACY_SECTIONS.map(s => (
            <div key={s.h}>
              <h2 className="font-bold mb-1.5">{s.h}</h2>
              {s.p.map((para, i) => (
                <p key={i} className="text-luna-muted text-sm leading-relaxed mb-2">{para}</p>
              ))}
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
