import { NextResponse, type NextRequest } from 'next/server'
import { getSession, homeForRoles } from '@/lib/auth'
import { SIDE_COOKIE, openingPath } from '@/lib/side'

// The app's start page (capacitor.config.ts opens /dashboard). A login that is
// both an admin and a promoter opens on the side it last switched to.
export async function GET(request: NextRequest) {
  const s = await getSession()
  const { origin } = new URL(request.url)
  if (!s) return NextResponse.redirect(`${origin}/login`)
  const path = openingPath(s.roles, s.promoterId, request.cookies.get(SIDE_COOKIE)?.value, homeForRoles(s.roles))
  return NextResponse.redirect(`${origin}${path}`)
}
