import { getSession, hasRole } from '@/lib/auth'
import { loadThisWeek } from '@/lib/whats-on-load'
import { MAX_POSTER_BYTES, posterAllowed, posterFileName } from '@/lib/promo'

export const dynamic = 'force-dynamic'

/**
 * A poster from this week's What's On, passed through the app so a promoter's
 * phone can share it as a picture (a share sheet needs the file itself, and
 * the feed's images live on another site). Signed-in promoters and admins
 * only, and only an image that is in this week's feed (posterAllowed): the
 * route fetches nothing else.
 *
 * GET ?src=<poster url>&title=&club=[&download=1]
 */
export async function GET(req: Request) {
  const s = await getSession()
  if (!s || !hasRole(s, 'promoter', 'admin')) return new Response('Not allowed', { status: 403 })
  const sp = new URL(req.url).searchParams
  const src = sp.get('src') ?? ''
  if (!posterAllowed(src, await loadThisWeek())) return new Response('Not found', { status: 404 })
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(8000), redirect: 'error' })
    const type = res.headers.get('content-type') ?? ''
    if (!res.ok || !/^image\/(jpeg|png|webp)/i.test(type)) return new Response('Not found', { status: 404 })
    const bytes = await res.arrayBuffer()
    if (bytes.byteLength > MAX_POSTER_BYTES) return new Response('Too large', { status: 413 })
    const name = posterFileName(sp.get('title') ?? '', sp.get('club') ?? '', type)
    return new Response(bytes, {
      headers: {
        'Content-Type': type,
        'Content-Disposition': `${sp.get('download') ? 'attachment' : 'inline'}; filename="${name}"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
