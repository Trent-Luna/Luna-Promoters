# Custom-price VIP booth offers

Trent, 3 Dec 2026: on the Guest lists screen the **Booth offer** button is for
managers (or Trent) only. It opens a pop-up where they type the VIP booth price
(say $200 instead of the listed $350) and send the guest a **one-off link
locked to that price**, by email and by text.

Reservations (luna-bookings-app1) owns booths, payment, the offer row
(amount, token, expiry, `used_at`, `sent_by`; its migration 0138) and single
use. This app mints the offer through Reservations' server-to-server API, then
sends the link.

## Who can send

Enforced on the server in `listBoothOfferBooths`, `previewBoothOffer` and
`sendBoothOffer` (`src/lib/booth-offer-access.ts`):

| Session | May send |
|---|---|
| Trent | Yes, any venue. Matched by login email. The only Promoters login that is clearly his is `trent@lunagroup.com.au` (any case). Being an admin is not enough. |
| `venue_manager` | Yes, for venues they manage only. |
| Other admins (reception@, marketing@, the lawyer, the hotmail address, …), `reception`, `promoter`, signed out | No. |

The button is hidden for anyone who can't send (the page passes `canOffer`),
but hiding it is only a courtesy. Offers are only for **birthday, hens and
bucks** (including "hen's night", "buck's party"); engagement, anniversary
and graduation are refused on the server, not just hidden in the UI.

## Environment variables

| Variable | Where | Meaning |
|---|---|---|
| `BOOTH_OFFERS_ENABLED` | server | `1` turns the feature on. Anything else: the button shows disabled ("Booth offers aren't switched on yet") and every action refuses. |
| `BOOTH_OFFER_SMS_ENABLED` | server | `1` lets offers go by text. Otherwise the email still goes and the text is reported as "Text not sent: SMS not configured". |
| `RESERVATIONS_BASE_URL` | server | e.g. `https://reservations.lunagroup.com.au`. No trailing slash needed. |
| `BOOTH_OFFER_API_SECRET` | server | Shared bearer secret, the same value on Reservations. Never logged, never sent to the browser, and scrubbed from any error text. |
| `BOOTH_OFFER_OWNER_EMAILS` | server | Optional extra owner logins (comma-separated, any case) in addition to `trent@lunagroup.com.au`. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (or `TWILIO_FROM`) | server | Existing Twilio settings (`src/lib/sms.ts`). The sender can be a number or a Messaging Service SID (`MG…`). |
| `RESEND_API_KEY` | server | Existing email sender. |

**Reply STOP:** the text ends "Reply STOP to opt out." That only works when
the sender is a phone number or a Twilio Messaging Service with opt-out
handling. From an **alphanumeric sender ID** the guest cannot reply, so the
opt-out line would be false. Use a number or a Messaging Service for booth
offers.

Point the number or Messaging Service "A MESSAGE COMES IN" webhook (HTTP POST)
at `{NEXT_PUBLIC_SITE_URL}/api/webhooks/twilio/sms`. The route checks the
Twilio signature and, for STOP / STOPALL / UNSUBSCRIBE / CANCEL / END / QUIT,
sets `guests.marketing_optout` via `guest_sms_optout` (migration 0062). Set
`TWILIO_SMS_WEBHOOK_URL` if the public URL Twilio calls is not exactly
`${NEXT_PUBLIC_SITE_URL}/api/webhooks/twilio/sms`.

## The API contract (Reservations)

```
GET  /api/booth-offers/booths?venueSlug=&date=YYYY-MM-DD
     -> { booths: [{ id, name, area, capacityMax, listedCents, available }] }
POST /api/booth-offers
     { venueSlug, eventDate, boothId, amountCents, payInFull?, guest: { name, email?, mobile? },
       guestCount?, expiresInHours?, sentBy, sourceRef?, channels? }
     -> { offerId, url, token, expiresAt, amountCents }
Errors: { error: string } with 4xx/5xx. 503 = feature off in Reservations.
```

`Authorization: Bearer <BOOTH_OFFER_API_SECRET>`, 10 second timeout.
`sourceRef` is the guest registration id, so a re-send ("Send new offer")
voids the guest's old link in Reservations. `sentBy` is the sender's email.

Venue slugs (Promoters → Reservations): `pump-nightclub`→`pump-nc`,
`mamacita-nightclub`→`mamacita-nc`, `eclipse`→`eclipse`, `sonda`→`eclipse`,
`eclipse-afterdark`→`eclipse-afterdark`, `su-casa-brisbane`→`su-casa`. Any
other venue (Silk) shows "Booth offers aren't available for this venue."

**Link length:** the agreed text fits one SMS segment (160 characters) when
the offer URL is about 56 characters or shorter, e.g.
`https://reservations.lunagroup.com.au/o/<16-character token>`. A longer URL,
or a long name with a four-figure price, makes it two segments. That still
works but costs twice as much. The pop-up shows the count.

## What happens on Send

1. Session is a manager or admin. Feature is on. Input is valid: whole cents,
   at least $150, a booth uuid, 24/48/72 hours, email and/or text.
2. The registration is loaded with the service client, and
   `canSendBoothOffer` checks its venue.
3. Channel checks, **before anything is minted**: email needs an address. A
   text needs a mobile, and the guest not opted out. Marketing consent is not
   required: the offer is a gift, not a marketing message.
4. The booth must still be listed and free, and the price no higher than its
   listed price.
5. The offer is minted in Reservations. **If that fails nothing is sent or
   stamped.** If Reservations records a different price, nothing is sent.
6. Email (Resend), then text (Twilio), each reported on its own.
7. If at least one went, `guest_registrations` is stamped
   (`booth_offer_sent_at` plus the 0062 columns) and `log_action('booth_offer_sent')`
   records `{ amountCents, boothId, channels, offerId }`. **The link and token
   are never logged, stored here, or returned to the browser.** If neither
   went, `booth_offer_undelivered` is logged with the same safe fields.

## Copy rules (Queensland liquor promotion)

The subject, headline and lead are built around "Here's our present to you,
{first}", adapted to birthday, hens or bucks. The present is the VIP booth at
the stated price ("Your VIP booth price: $200"). It has no original or
comparison price and nothing struck through. It never says free,
complimentary, on us, deal, discount or special. Nothing is about bottles,
bar access, drink quantities or spend-to-get. "present" is allowed.
`emails.test.ts` checks every venue × occasion for the banned words.

## Deploy order

The code tolerates any order:

1. **Migration 0062** (`supabase/migrations/0062_booth_offer_custom.sql`):
   additive, nullable, safe to run twice. Until it runs, the stamp falls back to
   `booth_offer_sent_at` only. The row shows "Offer sent" without the amount.
   Texts are held back because the opt-out column can't be read yet. Email
   works.
2. **Reservations** with its booth-offer API and migration 0138, and the same
   `BOOTH_OFFER_API_SECRET`.
3. **This app** with `RESERVATIONS_BASE_URL` and `BOOTH_OFFER_API_SECRET`, then
   `BOOTH_OFFERS_ENABLED=1`. Add `BOOTH_OFFER_SMS_ENABLED=1` once the text
   wording and the sender are approved.

## Rollback

Set `BOOTH_OFFERS_ENABLED` to anything but `1` (or remove it) and redeploy.
The button goes disabled and every action refuses. Links already sent stay
valid until they expire, unless Reservations voids them. To stop texts only,
unset `BOOTH_OFFER_SMS_ENABLED`. Migration 0062 never needs reversing (its
columns are nullable and unused when the feature is off).

## Previews

`npx tsx scripts/booth-offer-preview.ts [outDir]` writes the email for Pump
and Eclipse, the exact text, and a static pop-up to `/tmp/booth-offer-preview/`
using fake data. Nothing is sent.
