# Promoter pay

Trent, 13 Dec 2026: a live count of each promoter's guests checked in, $1 a
head (then: plus night milestones, and a rate that climbs with tier), 5% of
prepaid booths, the promoter's choice of cash or credit, and credit paid as
points in the Luna VIP app.

## What a promoter earns

- **Per guest checked in**, at their tier's rate: Bronze $1.00, Silver $1.50,
  Gold $2.00 (Elite by invitation). The tier is the guests counted over the
  last 30 days, tonight's included, so passing a line mid-night lifts the rate
  for the guests after it.
- **Night milestones**: +$10 at 10 in, +$30 at 25, +$75 at 50, per night.
- **Booths**: 5% of what a booth prepays, once the booth arrives. Nothing for
  a cancelled or refunded booth.
- A guest counts when they signed up with the promoter's link, at least 30
  minutes before door staff scanned them in, once per night, and they are not
  the promoter. On a party night every person let in on a pass counts.
- Promoters and DJs earn. Staff links are counted, not paid. The house links
  never earn.
- **Paid weekly** (Monday to Sunday, paid Monday): cash to the bank, with
  under $20 rolling into the next week, or credit worth 50% more. Credit is
  added to the promoter's Luna VIP app as points (100 points per $1).

Every number above is a setting: Admin > Payouts > Rates and rules. A change
starts the following Monday; a week under way keeps the rates it started on.

## How it is built

Nothing is written when a guest is scanned. What a promoter earned is worked
out on read from the check-ins the door already records
(`src/lib/pay/logic.ts`, pure and tested), by the same code for the promoter's
screens and the admin's week. The database only holds the rates, each
promoter's cash-or-credit choice, and the weeks an admin has approved
(`supabase/migrations/0063_promoter_pay.sql`).

- `src/lib/pay/data.ts` reads with the service-role client, because check-in
  times are admin-only under RLS. The gate is `src/app/promoter/viewer.ts`: a
  promoter is only ever themselves; an admin may look at one promoter with
  "View as".
- Booths come from Reservations over the existing booth-offer link
  (`GET /api/booth-offers/promoter-bookings`). If it can't be read the screens
  say so, and a week is only approved without booth commission when the admin
  says so outright.
- Luna VIP points: `src/lib/pay/vip.ts` signs a call to the VIP app's server
  (`POST /api/promoter-pay/credit`). The promoter is matched by email, the
  email must be confirmed in the VIP app, and each week's credit has its own
  key so it can only ever be added once.

## Switching it on

1. Apply migration `0063_promoter_pay.sql`. Until then the app behaves exactly
   as before and Admin > Payouts shows what a week would come to.
2. Reservations: merge its side (booth list by promoter code, `?promo=` links).
3. Luna VIP link (optional, for credit as points): set `LUNA_VIP_API_URL` and
   `PROMOTER_PAY_VIP_KEY` here (Vercel), and `PROMOTER_PAY_VIP_KEY` with the
   same value on the VIP app's server (Railway).
4. Admin > Payouts: check the rates, use "View as" to see the new app as a
   promoter, then "Switch on". Promoters see the new app from that moment.
   "Switch off" puts the old dashboard back.

## Each Monday

Admin > Payouts > last week > **Approve this week** (final: it freezes what
each promoter earned and how they chose to be paid). Then **Export CSV** for
the bank run and **Mark all cash paid**, and **Send all points** for the
credit. A promoter with no Luna VIP account under their email stays "to pay"
until they join; press Send points again then.

## Not built yet

- Bank details are not collected in the app.
- No email or text goes to promoters or guests from any of this.
- Tax (ABN, GST, super on promoter payments) is a question for the accountant.
