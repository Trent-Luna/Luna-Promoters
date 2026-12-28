import { redirect } from 'next/navigation'
import { chatReady, loadBlocked, loadRooms, resolveChatter } from '@/lib/chat/data'
import { canRead } from '@/lib/chat/logic'
import { Card, PromoterShell } from '../shell'
import { resolveViewer } from '../viewer'
import { RoomList } from './rooms'
import { BlockedList } from './safety'

export const dynamic = 'force-dynamic'

/**
 * Chat: one chat per venue for promoters and the Luna team (Trent, 21 Dec
 * 2026: "Let's do a chat for every venue"). It replaces the promoter WhatsApp
 * group chats. The venues a promoter works come first.
 */
export default async function Chats({ searchParams }: { searchParams?: { as?: string } }) {
  const v = await resolveViewer(searchParams)
  const ready = await chatReady(v.db)
  const me = ready && !v.preview ? await resolveChatter(v.db, v.session) : null
  if (me && !canRead(me.chatter)) redirect('/promoter')
  const [rooms, blocked] = me ? await Promise.all([loadRooms(v.db, me), loadBlocked(v.db, me)]) : [[], []]

  return (
    <PromoterShell current="/promoter/chat" q={v.q} preview={v.preview ? 'this promoter' : null} layout="single">
      <h1 className="sc-head m-0 px-1 text-[30px]">Chat</h1>
      <p className="sc-muted m-0 px-1 text-[14px] leading-[20px]">
        A chat for every venue, with the other promoters and the Luna team. Ask questions, share what&apos;s on, sort out the night.
      </p>
      {!ready && <Card label="Coming soon"><p className="m-0">The venue chats aren&apos;t switched on yet.</p></Card>}
      {ready && v.preview && <Card label="Chat"><p className="m-0">Chats aren&apos;t shown while viewing as a promoter. Open them from Admin &gt; Chats.</p></Card>}
      {me && <RoomList rooms={rooms} base="/promoter/chat" />}
      <BlockedList people={blocked} />
    </PromoterShell>
  )
}
