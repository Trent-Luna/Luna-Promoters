import { redirect } from 'next/navigation'
import { getSession, hasRole, type SessionInfo } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadSettings, type PayState } from '@/lib/pay/data'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface Viewer {
  session: SessionInfo
  /** The promoter whose numbers are on screen: the viewer's own, or the one an admin is looking at. */
  promoterId: string | null
  /** An admin looking at a promoter ("View as" on Admin > Payouts). Read-only. */
  preview: boolean
  /** "?as=<id>" to carry on links while previewing, else "". */
  q: string
  pay: PayState
  /**
   * The new app shows when pay is live, or to an admin previewing it. Until
   * then promoters keep the dashboard they have always had.
   */
  newApp: boolean
  db: ReturnType<typeof createServiceClient>
}

/**
 * Who is looking, and at which promoter. This is the gate for every pay
 * screen and the live route: the service-role reads in src/lib/pay only ever
 * get the promoterId settled here. A promoter can only be themselves; "as"
 * is honoured for admins alone.
 */
export async function resolveViewer(sp?: { as?: string | string[] }): Promise<Viewer> {
  const session = await getSession()
  if (!session) redirect('/login')
  const as = typeof sp?.as === 'string' && UUID.test(sp.as) ? sp.as : null
  const admin = hasRole(session, 'admin')
  const preview = admin && !!as
  if (!preview && !hasRole(session, 'promoter')) redirect(admin ? '/admin/payouts' : '/dashboard')
  const db = createServiceClient()
  const pay = await loadSettings(db)
  return {
    session,
    promoterId: preview ? as : session.promoterId,
    preview,
    q: preview ? `?as=${as}` : '',
    pay,
    newApp: pay.ready && (pay.settings.live || preview),
    db,
  }
}

/** For the screens that only exist in the new app. */
export async function requireNewApp(sp?: { as?: string | string[] }): Promise<Viewer & { promoterId: string }> {
  const v = await resolveViewer(sp)
  if (!v.newApp || !v.promoterId) redirect('/promoter')
  return v as Viewer & { promoterId: string }
}
