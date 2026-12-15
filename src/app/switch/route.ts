import { NextResponse, type NextRequest } from 'next/server'
import { getSession } from '@/lib/auth'
import { SIDE_COOKIE, SIDE_COOKIE_MAX_AGE, canUseSide, parseSide, sidePath } from '@/lib/side'

/**
 * /switch?to=admin|promoter: the switch between the admin side and the
 * promoter side (see src/lib/side.ts). Remembers the choice, so the app opens
 * on it next time, and goes there.
 *
 * Reached only through plain <a> links, never a prefetching <Link>: a
 * prefetch would run this and change the remembered side without a tap.
 * A side the login can't use is ignored, and they go to their usual start.
 */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = new URL(request.url)
  const s = await getSession()
  if (!s) return NextResponse.redirect(`${origin}/login`)
  const to = parseSide(searchParams.get('to'))
  if (!to || !canUseSide(s.roles, s.promoterId, to)) return NextResponse.redirect(`${origin}/dashboard`)
  const res = NextResponse.redirect(`${origin}${sidePath(to)}`)
  res.cookies.set(SIDE_COOKIE, to, {
    path: '/',
    maxAge: SIDE_COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: true,
    httpOnly: true,
  })
  return res
}
