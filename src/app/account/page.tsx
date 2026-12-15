import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getSession, hasRole, homeForRoles } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadSettings } from '@/lib/pay/data'
import { AppShell } from '@/components/AppShell'
import { navForRoles, roleLabel } from '@/components/nav'
import { ThisPhone } from '@/components/native/this-phone'
import { SignOut } from '@/components/SignOut'
import { PromoterShell } from '@/app/promoter/shell'
import { deletionReady, loadOutstanding } from '@/lib/account-deletion'
import { loadOfferPref } from '@/lib/push/offers'
import { DeleteAccountCard } from './delete-card'

export const dynamic = 'force-dynamic'

export const metadata = { title: 'Account · Luna Group' }

/**
 * Account: who is signed in, (inside the Luna Promoters iPhone app) the
 * switches for this phone, and for a promoter, Delete my account.
 *
 * Reached from "This phone", a link that shows inside the app only, so the
 * website's menus are unchanged. Anyone signed in may open it. A promoter
 * sees it in whichever look they are living in: the new promoter screens
 * once promoter pay is switched on, the dashboard's look until then.
 */
export default async function AccountPage() {
  const s = await getSession()
  if (!s) redirect('/login?next=/account')
  const promoter = hasRole(s, 'promoter') && !!s.promoterId
  const who = (
    <>
      <p className="break-words text-[15px] font-semibold">{s.fullName || s.email}</p>
      {s.fullName && <p className="break-words text-sm text-luna-muted">{s.email}</p>}
      <p className="mt-1 text-sm text-luna-muted">{roleLabel(s.roles)}</p>
    </>
  )

  // Staff keep the back end's look even when they also have a promoter link.
  const staff = hasRole(s, 'admin', 'venue_manager', 'reception')
  const db = promoter && !staff ? createServiceClient() : null
  const pay = db ? await loadSettings(db) : null
  // Delete my account: promoters only (never a staff login), and only once
  // migration 0066 is applied.
  const canDelete = db ? await deletionReady(db) : false
  const owed = db && canDelete ? await loadOutstanding(db, s.promoterId!) : { cashCents: 0, creditCents: 0 }
  const payLive = !!pay?.ready && pay.settings.live
  // A promoter's own answer to Offers from Luna: anybody with a promoter login, staff who have one included.
  // Null until the offers tables are there.
  const offers = promoter ? await loadOfferPref(db ?? createServiceClient(), s.promoterId!) : null
  const del = canDelete ? <DeleteAccountCard cashCents={owed.cashCents} creditCents={owed.creditCents} payLive={payLive} /> : null
  if (payLive) {
    return (
      <PromoterShell current="/account" back={{ href: '/promoter', label: 'Account' }}>
        <section aria-label="Signed in" className="sc-card">
          <h2 className="sc-lab m-0 mb-2">Signed in as</h2>
          {who}
          <div className="mt-4"><SignOut /></div>
        </section>
        <ThisPhone push offers={offers} />
        {del}
        <PrivacyLink />
      </PromoterShell>
    )
  }

  return (
    <AppShell nav={navForRoles(s.roles)} current="/account" title="Account">
      <div className="flex max-w-xl flex-col gap-6">
        <section aria-label="Signed in" className="card p-5">
          <p className="mb-1 text-xs uppercase tracking-wide text-luna-muted">Signed in as</p>
          {who}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link href={homeForRoles(s.roles)} className="btn-ghost">Back</Link>
            <SignOut />
          </div>
        </section>
        <ThisPhone push={promoter} offers={offers} />
        {del}
        <PrivacyLink />
      </div>
    </AppShell>
  )
}

/** Apple 5.1.1(i): the privacy notice is linked from inside the app, here and on the sign-up form. */
function PrivacyLink() {
  return (
    <p className="text-sm text-luna-muted">
      <Link href="/privacy" className="underline hover:text-white">Privacy</Link>: what we collect, and how to delete your account.
    </p>
  )
}
