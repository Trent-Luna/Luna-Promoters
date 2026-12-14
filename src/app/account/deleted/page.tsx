import Link from 'next/link'

export const metadata = { title: 'Account deleted · Luna Group' }

/** Where a promoter lands after deleting their account. Public: there is no login left to check. */
export default function AccountDeleted({ searchParams }: { searchParams?: { login?: string } }) {
  const left = searchParams?.login === 'left'
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 px-6 py-10 text-luna-text">
      <h1 className="text-2xl font-bold leading-tight">Your account has been deleted</h1>
      <p className="text-[15px] leading-relaxed text-luna-muted">
        Your details, your promoter link and your QR code are gone. Luna keeps its records of the guests you
        brought and what you were paid, without your name or contact details.
      </p>
      {left && (
        <p className="text-[15px] leading-relaxed text-luna-muted">
          One thing is left for us to finish by hand: closing the login itself. It no longer opens anything. If you
          would like confirmation once it is done, email privacy@lunagroup.com.au.
        </p>
      )}
      <p className="text-[15px] leading-relaxed text-luna-muted">
        If you were on our mailing list and want to be taken off, use the unsubscribe link in any Luna Group email,
        or email privacy@lunagroup.com.au.
      </p>
      <Link href="/login" className="btn-ghost mt-2 self-start">Back to sign in</Link>
    </main>
  )
}
