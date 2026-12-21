import { notFound, redirect } from 'next/navigation'
import { chatReady, loadMessages, loadRooms, markRead, resolveChatter, venueBySlug } from '@/lib/chat/data'
import { canPost, canRead } from '@/lib/chat/logic'
import { PromoterShell } from '../../shell'
import { resolveViewer } from '../../viewer'
import { ChatRoom } from '../chat-room'

export const dynamic = 'force-dynamic'

/** One venue's chat in the promoter app. */
export default async function VenueChat({ params, searchParams }: { params: { venue: string }; searchParams?: { as?: string } }) {
  const v = await resolveViewer(searchParams)
  if (v.preview || !(await chatReady(v.db))) redirect(`/promoter/chat${v.q}`)
  const me = await resolveChatter(v.db, v.session)
  if (!canRead(me.chatter)) redirect('/promoter')
  const venue = await venueBySlug(v.db, params.venue)
  if (!venue) notFound()
  const [page, rooms] = await Promise.all([loadMessages(v.db, me, venue.id), loadRooms(v.db, me)])
  await markRead(v.db, me.userId, venue.id)
  const room = rooms.find(r => r.id === venue.id)

  return (
    <PromoterShell current="/promoter/chat" back={{ href: '/promoter/chat', label: 'Chats' }} layout="single">
      <h1 className="sc-head m-0 px-1 text-[26px]">{venue.name}</h1>
      <ChatRoom slug={venue.slug} venueName={venue.name} initial={page.messages} pinned={page.pinned} more={page.more}
        team={me.chatter.team} canPost={canPost(me.chatter)} muted={me.chatter.muted}
        notify={me.kind === 'promoter' ? room?.notify ?? false : null} />
    </PromoterShell>
  )
}
