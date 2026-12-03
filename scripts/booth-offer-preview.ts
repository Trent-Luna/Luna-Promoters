/**
 * Render the custom-price booth offer for screenshots. Fake data, NO sends:
 * nothing here touches Resend, Twilio, Reservations or Supabase.
 *
 *   npx tsx scripts/booth-offer-preview.ts [outDir]
 *
 * Writes to /tmp/booth-offer-preview/ by default:
 *   email-pump.html, email-eclipse.html  the guest's email at two clubs
 *   sms.txt                              the exact text, with its length
 *   dialog.html                          the manager's pop-up (static, unstyled shell)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { boothOfferEmail } from '../src/lib/email/guests'
import { boothOfferSmsText, smsSegments } from '../src/lib/booth-offer-sms'
import { BoothOfferDialogView, NOOP_HANDLERS } from '../src/app/admin/guestlists/booth-offer-dialog-view'

const out = process.argv[2] || '/tmp/booth-offer-preview'
mkdirSync(out, { recursive: true })

const site = 'https://promoter.lunagroup.com.au'
const url = 'https://reservations.lunagroup.com.au/o/PREVIEW000000000'
const offer = { amountCents: 20000, url, expiresAt: '2026-12-10T08:00:00Z', boothName: 'Booth 4', capacityMax: 10, payInFull: false }

const venues = [
  { file: 'email-pump.html', venue: 'Pump Nightclub', venueSlug: 'pump-nightclub', occasion: 'Birthday' },
  { file: 'email-eclipse.html', venue: 'Eclipse', venueSlug: 'eclipse', occasion: 'Hens party' },
]
for (const v of venues) {
  const m = boothOfferEmail({ first: 'Mia', venue: v.venue, venueSlug: v.venueSlug, occasion: v.occasion, eventDate: '2026-12-12', offer, site })
  writeFileSync(join(out, v.file), m.html)
  console.log(`${v.file}  subject: ${m.subject}  from: ${m.from}`)
}

const text = boothOfferSmsText({ first: 'Mia', venueName: 'Pump Nightclub', venueSlug: 'pump-nightclub', eventDate: '2026-12-12', amountCents: 20000, url })
const seg = smsSegments(text)
writeFileSync(join(out, 'sms.txt'), `${text}\n\n${seg.chars} characters, ${seg.segments} segment(s), ${seg.encoding}\n`)
console.log(`sms.txt  ${seg.chars} chars, ${seg.segments} segment(s)`)

const dialog = renderToStaticMarkup(createElement(BoothOfferDialogView, {
  guest: { name: 'Mia Lee', night: '2026-12-12', venue: 'Pump Nightclub', partySize: 6, email: 'mia@example.com', mobile: '0412 345 678' },
  resend: false, loading: false, loadError: null,
  booths: [{ id: 'b4', name: 'Booth 4', area: 'Main floor', capacityMax: 10, listedCents: 35000 }],
  price: '200', priceError: null, listedCents: 35000, boothId: 'b4', expiresInHours: 72, payInFull: false,
  email: { checked: true, disabled: false, reason: null },
  sms: { checked: true, disabled: false, reason: null },
  preview: { loading: false, error: null, subject: 'Birthday at Pump: your VIP booth price', summary: ['Make it a booth, Mia', 'Your VIP booth price: $200'], smsText: text, smsChars: seg.chars, smsSegments: seg.segments },
  step: 'form', confirmLine: 'Send $200 offer to Mia by email + text?', sending: false, sendError: null, results: null,
  canContinue: true, on: NOOP_HANDLERS,
}))
writeFileSync(join(out, 'dialog.html'), `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script></head><body style="background:#0b0b0f;color:#eee;font-family:sans-serif">${dialog}</body></html>`)
console.log(`dialog.html  (Tailwind CDN for a rough look; the app's own .card/.input/.btn-gold styles are not included)`)
console.log(`\nWritten to ${out}. Nothing was sent.`)
