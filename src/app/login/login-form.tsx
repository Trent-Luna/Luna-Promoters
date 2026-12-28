'use client'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Logo } from '@/components/Logo'
import { safeNextPath } from '@/lib/safe-next'
import Link from 'next/link'
import { JoinFrame, JoinTop } from '@/components/join/chrome'
import { applyPath, withPreview } from '@/lib/join'
import { markUnlocked } from '@/components/native/BiometricLock'

type Mode = 'signin' | 'signup' | 'reset'

export function LoginForm({ look, previewing = false }: {
  /** 'score' = the green and black layout (pay switched on). Left out, the page is exactly as it always was. */
  look?: 'score'
  previewing?: boolean
}) {
  const router = useRouter()
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // "Create my login" on the approved page opens straight on that form.
  const [mode, setMode] = useState<Mode>(look === 'score' && params.get('mode') === 'signup' ? 'signup' : 'signin')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setLoading(true)
    const supabase = createClient()
    try {
      if (mode === 'reset') {
        const r = await fetch('/api/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
        if (!r.ok) throw new Error(r.status === 429 ? 'That’s a few tries in a row. Wait a minute, then try again.' : 'The reset email didn’t send. Please try again.')
        setMsg('If an account exists for that email, we’ve sent a password reset link. Check your inbox (and spam).')
        setLoading(false)
        return
      }
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        })
        if (error) throw error
        setMsg('Account created! Please check your email and tap the confirmation link to activate your account, then come back here and sign in.')
        setMode('signin')
        setLoading(false)
        return
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        if ((error.message || '').toLowerCase().includes('confirm')) {
          setErr('Please confirm your email first — check your inbox (and spam) for the confirmation link.')
          setLoading(false); return
        }
        throw error
      }
      // A password just typed is proof enough: the iPhone app's Face ID lock
      // does not ask again on the first screen. In a browser this does nothing.
      markUnlocked()
      // Return to the intended destination (validated to an internal path — never
      // an open redirect). Defaults to the role-router at /dashboard.
      router.push(safeNextPath(params.get('next')))
      router.refresh()
    } catch (e: any) {
      setErr(e.message || 'Something went wrong'); setLoading(false)
    }
  }

  const heading = mode === 'signin' ? 'Staff & Promoter Login'
    : mode === 'signup' ? 'Create your account' : 'Reset your password'
  const subtext = mode === 'signin' ? 'Admins, venue managers, reception and approved promoters.'
    : mode === 'signup' ? 'Use the email address from your approved application. You’ll get a confirmation email to activate your account.'
    : 'Enter your account email and we’ll send you a secure link to set a new password.'
  const cta = loading ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'

  if (look === 'score') {
    const apply = withPreview(applyPath('promoter'), previewing)
    const go = (m: Mode) => { setMode(m); setErr(''); setMsg('') }
    return (
      <JoinFrame>
        <JoinTop label="Apply" href={apply} />
        <main className="mx-auto w-full max-w-[460px] flex-1 px-5 pt-7">
          <h1 className="sc-head text-[40px] leading-10" style={{ letterSpacing: '0.02em' }}>
            {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create your login' : 'Reset your password'}
          </h1>
          <p className="sc-muted mt-1.5 text-[14px] leading-5">
            {mode === 'signin' ? 'For approved promoters and DJs, and Luna Group door and venue staff.' : subtext}
          </p>
          <form onSubmit={submit} className="mt-5 space-y-3">
            <div>
              <label className="label" htmlFor="login-email">Email</label>
              <input id="login-email" className="input" type="email" required autoComplete="email" value={email}
                onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            {mode !== 'reset' && (
              <div>
                <label className="label" htmlFor="login-password">Password</label>
                <input id="login-password" className="input" type="password" required minLength={6} value={password}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
                {mode === 'signin' && (
                  <button type="button" onClick={() => go('reset')}
                    className="sc-link flex h-11 items-center text-[14px] font-semibold">
                    Forgot your password?
                  </button>
                )}
              </div>
            )}
            {err && <p role="alert" className="sc-coral text-[14px] leading-5">{err}</p>}
            {msg && <p role="status" className="sc-lime text-[14px] leading-5">{msg}</p>}
            <button className="sc-btn h-[52px] w-full text-[16px]" disabled={loading}>
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-black/30 border-t-black" />}
              {cta}
            </button>
          </form>

          {mode === 'signin' ? (
            <div className="sc-rule mt-5 pt-5">
              <p className="sc-muted text-[14px] leading-5">Just been approved? Use the email you applied with.</p>
              <button type="button" onClick={() => go('signup')} className="sc-btn sc-btn-line mt-2.5 w-full">Create my login</button>
            </div>
          ) : (
            <button type="button" onClick={() => go('signin')}
              className="sc-link mt-3 flex h-11 w-full items-center justify-center text-[14px] font-semibold">
              Back to sign in
            </button>
          )}
        </main>
        <footer className="flex h-14 shrink-0 items-center justify-center text-[14px]" style={{ color: '#a6a6b0' }}>
          Not a promoter yet?&nbsp;<Link href={apply} className="sc-link font-semibold">Apply</Link>
        </footer>
      </JoinFrame>
    )
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8"><Logo size={40} /></div>
        <div className="card p-6">
          <h1 className="text-xl font-bold mb-1">{heading}</h1>
          <p className="text-sm text-luna-muted mb-5">{subtext}</p>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label">Email</label>
              <input className="input" type="email" required value={email}
                onChange={e => setEmail(e.target.value)} placeholder="you@lunagroup.com.au" />
            </div>
            {mode !== 'reset' && (
              <div>
                <label className="label">Password</label>
                <input className="input" type="password" required minLength={6} value={password}
                  onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
                {mode === 'signin' && (
                  <button type="button" onClick={() => { setMode('reset'); setErr(''); setMsg('') }}
                    className="text-xs text-luna-muted hover:text-white mt-2">
                    Forgot your password?
                  </button>
                )}
              </div>
            )}
            {err && <p className="text-sm text-red-400">{err}</p>}
            {msg && <p className="text-sm text-emerald-400">{msg}</p>}
            <button className="btn-gold w-full" disabled={loading}>
              {loading && <span className="w-4 h-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />}
              {cta}
            </button>
          </form>

          {mode === 'reset' ? (
            <button onClick={() => { setMode('signin'); setErr(''); setMsg('') }}
              className="text-sm text-luna-muted hover:text-white mt-4 w-full text-center">
              ← Back to sign in
            </button>
          ) : (
            <button onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setErr(''); setMsg('') }}
              className="text-sm text-luna-muted hover:text-white mt-4 w-full text-center">
              {mode === 'signin' ? 'Approved promoter? Create your login' : 'Already have an account? Sign in'}
            </button>
          )}
        </div>
        <p className="text-center text-sm text-luna-muted mt-6">
          Want to become a promoter?{' '}
          <Link href="/" className="text-white font-medium">Apply here</Link>
        </p>
      </div>
    </main>
  )
}
