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

## Files

- `capacitor.config.ts`: the shell.
- `scripts/ios-prepare.sh`: generates the iOS project on each build and applies what Capacitor does not: purpose strings, the push entitlement, the two AppDelegate methods that hand Apple's token to the app, the icon.
- `codemagic.yaml`: builds and sends to TestFlight. Never submits to the App Store by itself.
- `native/ios/AppIcon-512@2x.png`: the icon, a first version for Trent to react to.
- `src/components/native/`: the lock, the set-up sheet, phone registration.
- `src/lib/push/`, `src/app/api/push/`: notifications.
- `src/app/account/`: the Account page.
- `supabase/migrations/0065_promoter_push.sql`: the two tables. Not applied by the build.

## Still to do before Apple will take it

- **Delete my account.** Apple requires it in any app where people can create an account, and promoters can. Not built yet: it needs Trent's decisions on what happens to a deleted promoter's unpaid earnings, their guest list history and their CRM record.
- **A reviewer login.** A demo promoter with made-up guests, created at submission time.
- **The new promoter screens switched on** (Admin > Payouts), so the app opens on them and not the old dashboard.

## What only Trent can do

1. **Apple Developer** (signed in as the lunagroup address): Certificates, IDs & Profiles > Identifiers > add `au.com.lunagroup.promoters` with Push Notifications ticked. Claude can fill the form in his Chrome.
2. **App Store Connect:** create the app record "Luna Promoters". Its numeric id goes into `APP_STORE_APP_ID` in `codemagic.yaml`. This is also the real test of whether the name is free.
3. **Codemagic:** add the Luna-Promoters repo. The App Store Connect key is already there under the name `Codemagic`.
4. **Vercel, project luna-promoters:** `APNS_KEY_ID` (T48HLS4B8U, the existing "Luna APNs" key), `APNS_TEAM_ID` (9BNS5CY6F6), `APNS_BUNDLE_ID` (`au.com.lunagroup.promoters`) and `APNS_PRIVATE_KEY` (the .p8's contents; Trent only).
5. **Say "apply"** for migration 0065.
6. **Submit for Review**, and answer Apple's export and privacy questions.

## Not verified

Nothing has run on a real iPhone. The iOS project was generated on Linux and read back, and the screens were driven with a stand-in for the app's bridge. Three things can only be proven in TestFlight: that sign-in works inside the shell with navigation limited to the promoter site, that a notification arrives, and that "Save my QR" opens the share sheet.

## Worth checking in the other Luna apps

`scripts/ios-prepare.sh` here adds the two AppDelegate methods Capacitor's push plugin needs to receive Apple's device token. The copy in DJ-Rosters this was ported from does not have them, and on 14 Dec 2026 Luna Reservations' `push_subscriptions` table was empty. If the other apps' scripts are the same, their notifications may never have registered a phone.
