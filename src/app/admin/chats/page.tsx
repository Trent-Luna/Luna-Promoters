import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Banner, BannerText } from '@/components/ui'
import { chatReady, loadRooms, resolveChatter } from '@/lib/chat/data'
import { RoomList } from '@/app/promoter/chat/rooms'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Chats · Luna Group' }

/**
 * Admin > Chats: every venue's chat, as the Luna team. The same chats the
 * promoters see on their Chat tab, with Pin, Remove and Mute on each message.
 * Admins only.
 */
export default async function Chats() {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')
  const db = createServiceClient()
  const ready = await chatReady(db)
  const rooms = ready ? await loadRooms(db, await resolveChatter(db, s)) : []
  return (
    <AppShell nav={ADMIN_NAV} current="/admin/chats" title="Chats">
      <div className="skin-score flex max-w-3xl flex-col gap-4">
        {!ready && <Banner tone="warn"><BannerText title="The venue chats aren't switched on yet" /></Banner>}
        {ready && <RoomList rooms={rooms} base="/admin/chats" />}
      </div>
    </AppShell>
  )
}
