'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Logo } from '@/components/Logo'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

/**
 * Choosing a new password from a reset email (/api/auth/reset sends it).
 *
 * The password is only ever changed on the account the link was sent to. The
 * page never falls back to whoever is signed in on this browser: it used to,
 * so a link that had failed changed the wrong person's password. And nothing
 * is used up by opening the page, only by submitting it.
 */
export default function ResetPasswordPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  // The account this link proved to be for. Set once: the link works once, so
  // a second try (the first password was refused, say) must not use it again.
  const provedFor = useRef<string | null>(null)

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('t'))
    setReady(true)
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('')
    if (password.length < 8) { setErr('Please use at least 8 characters.'); return }
    if (password !== confirm) { setErr('Passwords don’t match.'); return }
    if (!token) return
    setLoading(true)
    const supabase = createClient()
    try {
      if (!provedFor.current) {
        const { data, error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: token })
        if (error || !data.user) {
          // Offline or a server fault is worth another go; a refused link isn't.
          if (error && (!error.status || error.status >= 500)) { setErr('That didn’t go through. Please try again.'); return }
          setToken(null); return
        }
        provedFor.current = data.user.id
      }
      // Somebody else signing in on another tab meanwhile would swap the account.
      const { data: now } = await supabase.auth.getUser()
      if (now.user?.id !== provedFor.current) { setToken(null); return }
      const { error } = await supabase.auth.updateUser({ password })
      if (error) { setErr(error.message || 'Could not update password.'); return }
      setMsg(`Password updated for ${now.user?.email}. Taking you in…`)
      setTimeout(() => { router.push('/dashboard'); router.refresh() }, 1200)
    } catch {
      setErr('That didn’t go through. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8"><Logo size={40} /></div>
        <div className="card p-6">
          <h1 className="text-xl font-bold mb-1">Set a new password</h1>

          {!ready ? (
            <p className="text-sm text-luna-muted">Checking your reset link…</p>
          ) : !token ? (
            <>
              <p className="text-sm text-luna-muted mb-4">
                This reset link isn’t active. Each link works once and expires after a while.
                Tap “Forgot your password?” on the login page and we’ll email you a new one.
              </p>
              <Link href="/login" className="btn-ghost w-full">Back to login</Link>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <p className="text-sm text-luna-muted">Choose a new password for your Luna Group account.</p>
              <div>
                <label className="label">New password</label>
                <input className="input" type="password" required minLength={8} value={password}
                  onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" />
              </div>
              <div>
                <label className="label">Confirm new password</label>
                <input className="input" type="password" required minLength={8} value={confirm}
                  onChange={e => setConfirm(e.target.value)} placeholder="Re-enter password" />
              </div>
              {err && <p className="text-sm text-red-400">{err}</p>}
              {msg && <p className="text-sm text-emerald-400">{msg}</p>}
              <button className="btn-gold w-full" disabled={loading}>
                {loading ? 'Updating…' : 'Update password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  )
}
