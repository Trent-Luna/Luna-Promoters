import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/AppShell'
import { ADMIN_NAV } from '@/components/AdminNav'
import { Banner, BannerText, Stat } from '@/components/ui'
import { loadSettings } from '@/lib/pay/data'
import { clockLabel, nightLabel } from '@/lib/pay/logic'
import { pushConfigured } from '@/lib/push/send'
import { loadOfferPeople, loadSentOffers, offersReady } from '@/lib/push/offers'
import type { OfferPerson } from '@/lib/push/offers-logic'
import { NotificationForm } from './form'

export const dynamic = 'force-dynamic'
// Sending to every phone is one request: give it room.
export const maxDuration = 60

export const metadata = { title: 'Notifications · Luna Group' }

/** "Sat 19 Dec, 10:42pm", Brisbane. */
function when(iso: string): string {
  const day = new Date(Date.parse(iso) + 10 * 3_600_000).toISOString().slice(0, 10)
  return `${nightLabel(day)}, ${clockLabel(iso)}`
}

/**
 * Notifications: write a message and send it to promoters (Trent, 15 Dec
 * 2026: "build out push notifications in the Luna promoter app so I can sent
 * them incentives"). Admins only.
 */
export default async function Notifications({ searchParams }: { searchParams?: { note?: string; sent?: string } }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!hasRole(s, 'admin')) redirect('/dashboard')

  const db = createServiceClient()
  const ready = await offersReady(db)
  const pay = await loadSettings(db)
  // The promoter list reads every guest list of the last 30 days; if that fails the page says so rather than falling over.
  let people: OfferPerson[] = []
  let listFailed = false
  if (ready) { try { people = await loadOfferPeople(db, pay.settings) } catch { listFailed = true } }
  const sent = ready ? await loadSentOffers(db) : []
  const keys = pushConfigured()
  const able = people.filter(p => p.login)
  const withPhone = able.filter(p => p.phones > 0)
  const optedIn = able.filter(p => p.offersOn)
  const reachable = optedIn.filter(p => p.phones > 0)
  const venues = [...new Set(able.flatMap(p => p.venues))].sort()
  // The message's id is made here, so a second press of Send is the same message and goes out once.
  const nonce = randomUUID()

  return (
    <AppShell nav={ADMIN_NAV} current="/admin/notifications" title="Notifications">
      <div className="flex max-w-5xl flex-col gap-6">
        {searchParams?.sent && <Banner><BannerText title={searchParams.sent} /></Banner>}
        {searchParams?.note && <Banner tone="warn"><BannerText title={searchParams.note} /></Banner>}

        {!ready && (
          <Banner tone="warn">
            <BannerText title="Not set up on the database yet"
              sub="Migration 0067 (promoter offers) has to be applied before a message can be sent. Until then this page sends nothing and the promoter screens are as they were." />
          </Banner>
        )}
        {listFailed && (
          <Banner tone="warn">
            <BannerText title="The promoter list couldn't be read just now" sub="Nothing can be sent until it loads. Try again in a moment." />
          </Banner>
        )}
        {ready && !keys && (
          <Banner tone="warn">
            <BannerText title="No phone can be notified yet"
              sub="Apple's key isn't in Vercel (APNS_PRIVATE_KEY). A message you send still goes on each promoter's Tonight tab; it just won't buzz a phone until the key is in." />
          </Banner>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Promoters with a login" value={able.length} sub="A message sits on their Tonight tab" />
          <Stat label="Have the app's notifications on" value={withPhone.length} sub="A phone registered" />
          <Stat label="Offers from Luna on" value={optedIn.length} sub="They opted in" />
          <Stat label="Phones you can notify" value={reachable.reduce((n, p) => n + p.phones, 0)} accent sub="Opted in, with a phone" />
        </div>

        {ready && !listFailed && (
          <section aria-label="Send a notification" className="card p-5">
            <h2 className="text-lg font-bold">Send a notification</h2>
            <p className="mt-1 text-sm text-luna-muted">
              It goes on the Tonight tab of everyone you choose, and as a notification to those who have switched Offers from Luna on.
              Apple only allows offers to be sent to people who opted in, so the others see it when they open the app.
            </p>
            <NotificationForm key={searchParams?.sent ? nonce : 'form'} nonce={nonce} people={people} venues={venues} keys={keys}
              canTest={!!s.promoterId && people.some(p => p.id === s.promoterId)} />
          </section>
        )}

        <section aria-label="Sent" className="card p-5">
          <h2 className="text-lg font-bold">Sent</h2>
          {sent.length === 0 && <p className="mt-2 text-sm text-luna-muted">Nothing has been sent yet.</p>}
          <div className="mt-2 flex flex-col">
            {sent.map((m, i) => (
              <div key={m.id} className={`flex flex-col gap-1 py-3 ${i ? 'border-t border-white/[0.07]' : ''}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="font-semibold">{m.title}</span>
                  <span className="text-xs text-luna-muted">{when(m.sentAt)}</span>
                </div>
                <p className="text-sm text-luna-text/90">{m.body}</p>
                <p className="text-xs text-luna-muted">
                  {m.audienceLabel} · {m.promoters} {m.promoters === 1 ? 'promoter' : 'promoters'} · {m.phonesSent} {m.phonesSent === 1 ? 'phone' : 'phones'} notified
                  {m.phonesFailed ? ` · ${m.phonesFailed} not reached` : ''} · on the Tonight tab until {when(m.showUntil)}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  )
}
