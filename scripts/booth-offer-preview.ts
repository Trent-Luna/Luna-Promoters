/**
 * Render the custom-price booth offer for screenshots. Fake data, NO sends:
 * nothing here touches Resend, Twilio, Reservations or Supabase.
 *
 *   npx tsx scripts/booth-offer-preview.ts [outDir]
 *
 * Writes to /tmp/booth-offer-preview/ by default:
 *   email-pump-birthday.html, email-pump-hens.html, email-pump-bucks.html
 *   email-eclipse-birthday.html
 *   sms-birthday.txt, sms-hens.txt, sms-bucks.txt, sms.txt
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

const emails = [
  { file: 'email-pump-birthday.html', venue: 'Pump Nightclub', venueSlug: 'pump-nightclub', occasion: 'Birthday' },
  { file: 'email-pump-hens.html', venue: 'Pump Nightclub', venueSlug: 'pump-nightclub', occasion: 'Hens party' },
  { file: 'email-pump-bucks.html', venue: 'Pump Nightclub', venueSlug: 'pump-nightclub', occasion: 'Bucks party' },
  { file: 'email-eclipse-birthday.html', venue: 'Eclipse', venueSlug: 'eclipse', occasion: 'Birthday' },
]
for (const v of emails) {
  const m = boothOfferEmail({ first: 'Mia', venue: v.venue, venueSlug: v.venueSlug, occasion: v.occasion, eventDate: '2026-12-12', offer, site })
  writeFileSync(join(out, v.file), m.html)
  console.log(`${v.file}  subject: ${m.subject}  from: ${m.from}`)
}

const smsOccasions: Array<{ file: string; occasion: string }> = [
  { file: 'sms-birthday.txt', occasion: 'Birthday' },
  { file: 'sms-hens.txt', occasion: 'Hens party' },
  { file: 'sms-bucks.txt', occasion: 'Bucks party' },
]
let text = ''
let seg = { chars: 0, segments: 0, encoding: 'GSM-7' as 'GSM-7' | 'UCS-2' }
const smsAll: string[] = []
for (const row of smsOccasions) {
  text = boothOfferSmsText({ first: 'Mia', venueName: 'Pump Nightclub', venueSlug: 'pump-nightclub', eventDate: '2026-12-12', amountCents: 20000, url, occasion: row.occasion })
  seg = smsSegments(text)
  writeFileSync(join(out, row.file), text + "\n\n" + `${seg.chars} characters, ${seg.segments} segment(s), ${seg.encoding}\n`)
  smsAll.push(`${row.file}  ${seg.chars} chars, ${seg.segments} segment(s)` + "\n" + text)
  console.log(`${row.file}  ${seg.chars} chars, ${seg.segments} segment(s)`)
}
writeFileSync(join(out, 'sms.txt'), smsAll.join("\n\n") + "\n")

const dialog = renderToStaticMarkup(createElement(BoothOfferDialogView, {
  guest: { name: 'Mia Lee', night: '2026-12-12', venue: 'Pump Nightclub', partySize: 6, email: 'mia@example.com', mobile: '0412 345 678' },
  resend: false, loading: false, loadError: null,
  booths: [{ id: 'b4', name: 'Booth 4', area: 'Main floor', capacityMax: 10, listedCents: 35000 }],
  price: '200', priceError: null, listedCents: 35000, boothId: 'b4', expiresInHours: 72, payInFull: false,
  email: { checked: true, disabled: false, reason: null },
  sms: { checked: true, disabled: false, reason: null },
  preview: { loading: false, error: null, subject: "Happy birthday, Mia: here's our present to you", summary: ["Happy birthday, Mia! Here's our present to you", 'Your VIP booth price: $200'], smsText: text, smsChars: seg.chars, smsSegments: seg.segments },
  step: 'form', confirmLine: 'Send $200 offer to Mia by email + text?', sending: false, sendError: null, results: null,
  canContinue: true, on: NOOP_HANDLERS,
}))
writeFileSync(join(out, 'dialog.html'), `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script></head><body style="background:#0b0b0f;color:#eee;font-family:sans-serif">${dialog}</body></html>`)
console.log(`dialog.html  (Tailwind CDN for a rough look; the app's own .card/.input/.btn-gold styles are not included)`)
console.log(`\nWritten to ${out}. Nothing was sent.`)
