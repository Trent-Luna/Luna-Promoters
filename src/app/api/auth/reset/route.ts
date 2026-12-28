import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { sendPasswordReset } from '@/lib/email/password-reset'
import { clientIp, rateLimited } from '@/lib/offcampus/rate-limit'

export const dynamic = 'force-dynamic'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * "Forgot your password?": emails a reset link to the address typed.
 *
 * Supabase's own reset link is used up by the first thing that opens it, which
 * for some inboxes is the email scanner, and only works in the browser that
 * asked. This makes the token here and emails a link to /auth/reset, which
 * uses it only when the new password is submitted.
 *
 * The answer is the same whether or not the address has a login, so the form
 * can't be used to find out who does.
 */
export async function POST(req: Request) {
  let b: any
  try { b = await req.json() } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }) }
  const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase().slice(0, 200) : ''
  if (!EMAIL.test(email)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (rateLimited(`reset-ip:${clientIp(req)}`, 8) || rateLimited(`reset:${email}`, 3)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 })
  }
  const { data, error } = await createServiceClient().auth.admin.generateLink({ type: 'recovery', email })
  const token = data?.properties?.hashed_token
  if (error || !token) {
    // No login for that address reads the same as sent. Anything else is ours to own up to.
    if (error && error.status !== 404 && error.code !== 'user_not_found') {
      console.error('password reset: link not made', error.code ?? error.status)
      return NextResponse.json({ error: 'failed' }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }
  const sent = await sendPasswordReset(email, token)
  if (!sent.ok) {
    console.error('password reset: email not sent', sent.reason)
    return NextResponse.json({ error: 'failed' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
