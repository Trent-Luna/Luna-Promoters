import { notFound, redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { chatReady, loadMessages, markRead, resolveChatter, venueBySlug } from '@/lib/chat/data'
import { ChatRoom } from '@/app/promoter/chat/chat-room'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Chat · Luna Group' }

/** One venue's chat, as the Luna team. Admins only. */
export default async function VenueChat({ params }: { params: { venue: string } }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')
  const db = createServiceClient()
  if (!(await chatReady(db))) redirect('/admin/chats')
  const venue = await venueBySlug(db, params.venue)
  if (!venue) notFound()
  const me = await resolveChatter(db, s)
  const page = await loadMessages(db, me, venue.id)
  await markRead(db, me.userId, venue.id)
  return (
    <AppShell nav={ADMIN_NAV} current="/admin/chats" title={`${venue.name} chat`}>
      <div className="skin-score lp-admin-chat max-w-3xl">
        <ChatRoom slug={venue.slug} venueName={venue.name} initial={page.messages} pinned={page.pinned} more={page.more}
          team canPost muted={false} notify={null} />
      </div>
    </AppShell>
  )
}
