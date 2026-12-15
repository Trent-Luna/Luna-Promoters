# Luna Promoters: the iPhone app

Trent, 14 Dec 2026: "how do we get the promoter app live in the app store", then "yes" to building the phone app, iPhone first.

## What it is

The app is promoter.lunagroup.com.au inside a native shell (Capacitor), the same way Luna DJ, Luna Atlas, Luna Proof and Luna Reservations are built. A change to a screen ships through Vercel as it does today, with no Apple review. Only the shell goes through Apple: the icon, notifications and the Face ID lock.

- Bundle ID: `au.com.lunagroup.promoters`, name "Luna Promoters", Apple team TPR (9BNS5CY6F6).
- It opens on `/dashboard`, which sends a promoter to their screens, staff to theirs, and anyone signed out to sign in.
- Only promoter.lunagroup.com.au opens inside the app. Any other link opens outside it.

## What the app adds over the website

1. **Notifications.** When one of a promoter's guests is scanned in at the door, their phone says so: "Jess M. is in at Eclipse" and how many are in tonight. Short names only, no money, because it sits on a lock screen. One notification per guest pass, and only for a scan in the last fifteen minutes.
2. **Face ID lock.** Off until the person turns it on, per phone. Asks when the app opens or after two minutes away. The phone's passcode always works.
3. **Set up this phone.** A one-time sheet after sign-in offers both, each with its own Turn on, so Apple's one-shot notification prompt is only shown to someone who asked for it. The switches live afterwards on the Account page, reached from "This phone" (a link that shows inside the app only).

In a browser none of this shows: every piece looks for the app's bridge and stops when it is not there.

## How a notification gets there

1. The app gets a device token from Apple and posts it to `/api/push/subscribe`, filed against the signed-in promoter (`promoter_push_devices`).
2. The door screen, after a check-in has succeeded, fires `/api/push/checked-in` with the pass's id and does not wait for it.
3. The server (`src/lib/push/door.ts`) checks the pass really was just scanned in, that it belongs to a promoter (not a house link) with a phone registered, and that they have not been told about it already (`promoter_push_sent`), then sends through Apple (`src/lib/push/apns.ts`).

The door sends nothing extra until the Apple keys are in Vercel, and the server treats a missing table as "no phones". Nothing here can fail a check-in.

## Offers from Luna (notifications Trent sends)

Trent, 15 Dec 2026: "build out push notifications in the Luna promoter app so I can sent them incentives".

**Admin > People > Notifications** (`/admin/notifications`, admins only). Write a title (50 characters) and a message (170), choose who gets it, and send:

- **Who:** everyone (staff links left out unless ticked), one or more tiers, promoters who have had a guest on the list at a club in the last 30 days, or people picked by name. Only promoters with a login are ever addressed.
- **Send a test to my phone** goes to the admin's own promoter login and nobody else, and stays out of the history.
- The page shows how many promoters and how many phones before Send, asks once more, and the server works the list out again when Send is pressed. If the list changed in between, nothing goes and the page says so. A second press of Send is the same message and goes out once (the message's id is made by the page).
- **Sent** lists what went out, to whom, and how many phones were reached.

**What a promoter gets.** The message sits on their Tonight tab ("From Luna") for 1, 3 or 7 days, whoever they are. It is also sent to their phone as a notification, but only if they have switched **Offers from Luna** on.

**Why it is opt-in.** Apple allows a promotional notification only to somebody who opted in through words shown in the app, and who can opt out in the app (App Review 4.5.4). So Offers from Luna is its own switch, apart from "a guest of yours is in", and it starts off:

- Inside the iPhone app, a promoter who has not answered yet sees one card on the Tonight tab: what offers are, Turn on, No thanks. Either answer puts it away for good.
- The switch lives afterwards on the Account page, under This phone.
- In a browser there is no phone to notify, so nothing is asked.

**Pieces.** `src/lib/push/offers-logic.ts` (who it goes to, the limits, the words: pure and tested), `src/lib/push/offers.ts` (reading and sending), `src/app/admin/notifications/` (the page, its form, its action), `src/app/promoter/offers.tsx` and `offers-actions.ts` (the Tonight card, the promoter's own switch), `src/components/native/offers-setting.tsx` (the ask and the Account switch), `supabase/migrations/0067_promoter_offers.sql` (three tables, server only, **not applied by the build**).

**Until it is set up.** Without migration 0067 the Notifications page says so and sends nothing, and the promoter screens are as they were. Without `APNS_PRIVATE_KEY` in Vercel a message still goes on the Tonight tab and no phone is notified; the page says that too.

**Not verified.** No offer has been delivered to a real iPhone: that needs the migration applied, the key in Vercel and a phone with Offers from Luna on. The first one to send is the test to your own phone.

## Files

- `capacitor.config.ts`: the shell.
- `scripts/ios-prepare.sh`: generates the iOS project on each build and applies what Capacitor does not: purpose strings, export compliance, the push entitlement, the two AppDelegate methods that hand Apple's token to the app, the icon and the splash.
- `codemagic.yaml`: builds and sends to TestFlight. Never submits to the App Store by itself. Xcode is named (26.6), never "latest".
- `native/ios/AppIcon-512@2x.png`: the icon Trent picked on 15 Dec 2026 (option C of three on the design canvas): LUNA in white, the green pulse under it, PROMOTERS in green, on black. 1024 square and nothing see-through, or App Store Connect turns the build away; the shell test checks both.
- `native/ios/Splash-2732.png`: the opening splash (Trent, 15 Dec 2026: "a startup splash page before the sign in page"). Black, the green mark, LUNA PROMOTERS. The splash plugin keeps it up for 1.2 seconds while the site loads, and the app's background is the same black, so there is no white flash before Sign in.
- `src/components/native/`: the lock, the set-up sheet, phone registration.
- `src/lib/push/`, `src/app/api/push/`: notifications.
- `src/app/account/`: the Account page.
- `supabase/migrations/0065_promoter_push.sql`: the two tables. Not applied by the build.

## Delete my account

Apple requires it in any app where people can create an account. A promoter (never a staff login) finds it on the Account page, on the website and in the app, and confirms with their password. `src/lib/account-deletion.ts` holds the rules:

- The promoter's row is kept, because the door's records and payouts hang off it, with everything personal overwritten: name, email, mobile, date of birth, socials, suburb, their promoter code (so their link and QR stop working) and the link to their login.
- Their phones, cash-or-credit choices and Luna's notes about them are removed. Bank details and ABN are removed, unless cash is approved and unpaid: then they are kept until it is paid and removed straight after.
- The login is deleted, or emptied and banned for good where the database will not let it go.
- Approved cash is still paid. Credit approved but not yet added to their Luna VIP account, and anything not yet approved, is given up; the screen says so, with the amounts, before they confirm.
- It is switched on by applying migration 0066. Until then there is no Delete card.

**Not automatic yet: the Luna CRM.** Migration 0066 stops the CRM being sent the emptied row. The person's existing CRM contact is still there until it is removed in the CRM, where it is found by the promoter's id (source `promoter_os`). Each deletion writes an audit entry (`promoter_account_deleted`), which is the list to work from.

## Sign-up, Login and after-apply in the same look

Trent, 14 Dec 2026, on the mock-up: "yes put mamacita in the venue. go ahead and build it". The pages a new promoter sees before they are in (apply, Login, "Application received", "You're in") wear the app's green and black once **promoter pay is switched on** in Admin > Payouts. That is the same switch that turns on the new promoter screens, so the page never promises money that is not being paid yet. Until then every one of them renders exactly as before.

- `src/lib/join.ts` works out what the page says from the pay settings: the per-guest range, the biggest one-night bonus, the booth share, the credit bonus and the cash minimum. Change a rate in Admin > Payouts and the page says the new one. A rule that is off has no tile. `src/lib/join-look.ts` reads the switch.
- Promoters and DJs see the pay pitch. Staff sign up through the same form and see a plain page with no money on it, because staff do not earn per guest.
- The venues named are Eclipse, AfterDark, Su Casa, Pump and Mamacita (`JOIN_VENUES`).
- The form sends the same application through the same database function as before. The two agreement ticks keep their existing wording.
- Looking before it is on: signed in as an admin, add `?preview=1`, for example `/memberships/promoter?preview=1`, `/login?preview=1` or `/signup/success?c=promoter&preview=1`. Nobody else gets the new look from that link.
- Left as they are: Close Friends sign-up, a promoter-run night's own pages (`?v=`), the memberships picker, the University page, the guest list pages and the password-reset page.

## Still to do before Apple will take it

- **A reviewer login.** A demo promoter with made-up guests, created at submission time.
- **The new promoter screens switched on** (Admin > Payouts), so the app opens on them and not the old dashboard.

## What only Trent can do

1. **Apple Developer** (signed in as the lunagroup address): Certificates, IDs & Profiles > Identifiers > add `au.com.lunagroup.promoters` with Push Notifications ticked. Claude can fill the form in his Chrome.
2. **App Store Connect:** create the app record "Luna Promoters". Its numeric id goes into `APP_STORE_APP_ID` in `codemagic.yaml`. This is also the real test of whether the name is free.
3. **Codemagic:** add the Luna-Promoters repo. The App Store Connect key is already there under the name `Codemagic`.
4. **Vercel, project luna-promoters:** `APNS_KEY_ID` (T48HLS4B8U, the existing "Luna APNs" key), `APNS_TEAM_ID` (9BNS5CY6F6), `APNS_BUNDLE_ID` (`au.com.lunagroup.promoters`) and `APNS_PRIVATE_KEY` (the .p8's contents; Trent only).
5. **Say "apply"** for migration 0066 (Delete my account). 0063 to 0065 were applied on 14 Dec 2026.
6. **Submit for Review**, and answer Apple's export and privacy questions.

## Not verified

Nothing has run on a real iPhone. The iOS project was generated on Linux and read back, and the screens were driven with a stand-in for the app's bridge. Three things can only be proven in TestFlight: that sign-in works inside the shell with navigation limited to the promoter site, that a notification arrives, and that "Save my QR" opens the share sheet.

## Worth checking in the other Luna apps

Checked 14 Dec 2026. `scripts/ios-prepare.sh` here adds the two AppDelegate methods Capacitor's push plugin needs to receive Apple's device token. Luna Atlas (which Luna Proof shares) and Luna Reservations have them too; **Luna DJ does not** (DJ-Rosters `origin/main`), so a Luna DJ phone can never register for notifications until its script gains them and the app is rebuilt.

Separately, no phone is registered in any of the three: `push_subscriptions` is empty for Atlas, Luna DJ and Reservations. For Atlas and Reservations the cause is not known. It needs a phone in hand: allow notifications in the app, then see whether a row appears and what the app logs if it does not. The same check is the first thing to do with this app in TestFlight.
