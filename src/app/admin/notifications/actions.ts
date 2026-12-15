'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { loadSettings } from '@/lib/pay/data'
import { loadOfferPeople, offersReady, sendOffer } from '@/lib/push/offers'
import {
  OFFER_BODY_MAX, OFFER_TITLE_MAX, cleanOfferText, isUuid, offerShowUntil, offerUrl, parseAudience, pickOfferPeople, sentNote,
  type Audience, type OfferPerson,
} from '@/lib/push/offers-logic'

/** Every action here is an admin's. The service-role client is only made after this passes. */
async function admin() {
  const s = await getSession()
  if (!s || !hasRole(s, 'admin')) throw new Error('Not authorised')
  return { s, db: createServiceClient() }
}

const back = (note: string, ok = false) => redirect(`/admin/notifications?${ok ? 'sent' : 'note'}=${encodeURIComponent(note)}`)

/**
 * Send a message to promoters: onto their Tonight tab, and as a notification
 * to those who have Offers from Luna switched on.
 *
 * WHO IT GOES TO IS WORKED OUT HERE, from the audience, against the promoters
 * as they stand now. The page only shows a count; a list of ids it sends is
 * checked against that same list ("picked") and never trusted for anything
 * else. A test goes to the admin's own promoter login and nobody else.
 */
export async function sendNotification(formData: FormData) {
  const { s, db } = await admin()
  if (!(await offersReady(db))) back("Notifications aren't set up on the database yet, so nothing was sent.")

  const id = String(formData.get('id') || '')
  const title = cleanOfferText(formData.get('title'), OFFER_TITLE_MAX)
  const body = cleanOfferText(formData.get('body'), OFFER_BODY_MAX)
  const mode = formData.get('test')
  const test = mode === '1'
  if (!isUuid(id) || (mode !== '0' && mode !== '1')) back('That page was out of date. Nothing was sent: try again.')
  if (!title) back(`Give it a title, up to ${OFFER_TITLE_MAX} characters. Nothing was sent.`)
  if (!body) back(`Write the message, up to ${OFFER_BODY_MAX} characters. Nothing was sent.`)

  const pay = await loadSettings(db)
  let people: OfferPerson[] | null = null
  try { people = await loadOfferPeople(db, pay.settings) } catch { /* said below */ }
  if (!people) { back("The promoter list couldn't be read just now. Nothing was sent: try again."); return }
  let audience: Audience
  let picked
  if (test) {
    const me = people.find(p => p.id === s.promoterId)
    if (!me) back("A test goes to your own promoter login, and this login doesn't have one. Nothing was sent.")
    audience = { kind: 'picked', ids: [me!.id] }
    // Their own phone, at their own asking: a test does not wait for the switch.
    picked = [{ ...me!, offersOn: true }]
  } else {
    const a = parseAudience(formData.get('audience'))
    if (!a) back('Choose who it goes to. Nothing was sent.')
    audience = a!
    picked = pickOfferPeople(people, audience)
    if (picked.length === 0) back('Nobody matches that. Nothing was sent.')
    // The number on the button the admin pressed. If the list has changed under
    // them (somebody approved or suspended meanwhile), they are asked again.
    const expected = Number(formData.get('expected'))
    if (Number.isFinite(expected) && expected !== picked.length) {
      back(`That list has changed: it is now ${picked.length} ${picked.length === 1 ? 'promoter' : 'promoters'}. Nothing was sent: check it and send again.`)
    }
  }

  const res = await sendOffer(db, {
    id, title: title!, body: body!, url: offerUrl(formData.get('opens')),
    showUntil: test ? new Date(Date.now() + 3_600_000).toISOString() : offerShowUntil(new Date(), formData.get('days')),
    sentBy: s.userId,
  }, audience, picked, test)

  revalidatePath('/admin/notifications'); revalidatePath('/promoter')
  if (!res.ok) {
    back(res.reason === 'already' ? 'That one has already gone: it was not sent twice.'
      : res.reason === 'nobody' ? 'Nobody matches that. Nothing was sent.'
      : "It couldn't be sent just now. Nothing went out: try again.")
    return
  }
  back(`${test ? 'Test sent.' : 'Sent.'} ${sentNote({ test, promoters: res.promoters, phonesSent: res.phonesSent, phonesFailed: res.phonesFailed, keys: res.keys })}`, true)
}
