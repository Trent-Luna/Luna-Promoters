#!/usr/bin/env bash
#
# Generate the Capacitor iOS project and apply the things Capacitor does not.
#
# Run by codemagic.yaml on every iOS build. The ios/ directory is deliberately
# not committed — see the note at the top of codemagic.yaml — so this script is
# the only place iOS-specific settings live. Anything changed by hand in Xcode
# is lost on the next run, by design.
#
# EVERY EDIT IS PYTHON, NOT PlistBuddy AND sed. Both of those are macOS-only,
# which meant the first time this script ran would have been on a Codemagic Mac
# with nobody watching. plistlib does the same job, handles a plist properly
# rather than by pattern, and runs on the Linux box where it was tested before
# it ever reached a build machine.

set -euo pipefail

BUNDLE_ID="${BUNDLE_ID:-au.com.lunagroup.promoters}"
APP_NAME="${APP_NAME:-Luna Promoters}"
SERVER_HOST="${SERVER_HOST:-promoter.lunagroup.com.au}"

command -v python3 >/dev/null || { echo "✗ python3 is required" >&2; exit 1; }

echo "→ Capacitor: $APP_NAME ($BUNDLE_ID)"

if [ ! -d "ios" ]; then
  # CocoaPods, not Swift Package Manager: Capacitor 8 defaults to SPM, but
  # codemagic.yaml runs `pod install` and builds App.xcworkspace.
  npx --yes cap add ios --packagemanager CocoaPods
else
  echo "  ios/ already present, syncing only"
fi
npx --yes cap sync ios

python3 - "$BUNDLE_ID" "$APP_NAME" "$SERVER_HOST" <<'PY'
import os, plistlib, re, shutil, sys

bundle_id, app_name, server_host = sys.argv[1], sys.argv[2], sys.argv[3]

PLIST  = "ios/App/App/Info.plist"
PBX    = "ios/App/App.xcodeproj/project.pbxproj"
ENT_SRC= "native/ios/App.entitlements"
ENT_DST= "ios/App/App/App.entitlements"
ICON_SRC = "native/ios/AppIcon-512@2x.png"
ICON_DST = "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
SPLASH_SRC = "native/ios/Splash-2732.png"
SPLASH_DIR = "ios/App/App/Assets.xcassets/Splash.imageset"
# The three files Capacitor's template names in Splash.imageset/Contents.json
# (1x, 2x and 3x of one 2732 square). The launch screen fills the phone with
# it, cropping the sides, so the mark sits in the middle third.
SPLASH_FILES = ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png")

for p in (PLIST, PBX):
    if not os.path.exists(p):
        sys.exit(f"✗ {p} missing — cap add ios did not produce an iOS project.")

# ── Info.plist ──────────────────────────────────────────────────────────
with open(PLIST, "rb") as f:
    plist = plistlib.load(f)

plist["CFBundleDisplayName"] = app_name
# Export compliance, answered in the build. The app has no encryption of its
# own (only Apple's HTTPS), which is App Store Connect's "None of the
# algorithms mentioned above", the same answer as Lunatix and Reservations.
# Without this key every upload stops at "Missing Compliance" in TestFlight
# until someone answers by hand.
plist["ITSAppUsesNonExemptEncryption"] = False

# Face ID. iOS ends the app at first use if this string is absent, and the
# string is what the promoter reads in the prompt, so it says why.
plist["NSFaceIDUsageDescription"] = (
    "Unlocks Luna Promoters so a phone left lying around cannot open your guest list and your earnings."
)

# Camera, photo library and microphone. Door staff signed in to the app scan
# guests' QR codes with the camera, and a file input in the web view offers
# "Take Photo or Video". iOS ends the app the moment the camera or microphone
# is touched without these strings in Info.plist (Luna DJ, 28 Oct 2026).
plist["NSCameraUsageDescription"] = (
    "Luna Promoters uses the camera to scan a guest's QR code at the door, and when you take a photo to upload."
)
plist["NSPhotoLibraryUsageDescription"] = (
    "Luna Promoters lets you choose a photo from your library when you upload one."
)
plist["NSMicrophoneUsageDescription"] = (
    "Luna Promoters uses the microphone only if you record a video to upload."
)
# Saving to Photos: "Save my QR" opens the share sheet, which offers "Save
# Image", and a long-press on any image offers "Save to Photos". Either ends
# the app without this string.
plist["NSPhotoLibraryAddUsageDescription"] = (
    "Luna Promoters adds an image to your photo library when you choose to save it, such as your QR code."
)

# Remote notifications, so a guest scanned in at the door reaches the promoter then.
modes = set(plist.get("UIBackgroundModes") or [])
modes.add("remote-notification")
plist["UIBackgroundModes"] = sorted(modes)

# App-bound domains: the web view may only open the promoter site. This is what
# makes limitsNavigationsToAppBoundDomains in capacitor.config.ts enforceable:
# a link to anywhere else opens outside the app, away from its sign-in.
domains = set(plist.get("WKAppBoundDomains") or [])
domains.add(server_host)
plist["WKAppBoundDomains"] = sorted(domains)

with open(PLIST, "wb") as f:
    plistlib.dump(plist, f)
print("  Info.plist: display name, export compliance, Face ID, camera, photos, save to photos, microphone, remote-notification, app-bound domains")

# ── Entitlements ────────────────────────────────────────────────────────
# WITHOUT THIS THE APP NEVER RECEIVES A NOTIFICATION. Capacitor ships no
# entitlements file and wires none into the target; the push plugin adds none.
# A build without aps-environment installs, runs, looks healthy, and never
# gets a device token.
if not os.path.exists(ENT_SRC):
    sys.exit(f"✗ {ENT_SRC} missing — push would silently never work.")
os.makedirs(os.path.dirname(ENT_DST), exist_ok=True)
shutil.copyfile(ENT_SRC, ENT_DST)

with open(ENT_DST, "rb") as f:
    ent = plistlib.load(f)
if ent.get("aps-environment") not in ("production", "development"):
    sys.exit("✗ App.entitlements has no usable aps-environment.")

pbx = open(PBX, encoding="utf-8").read()
anchor  = f"PRODUCT_BUNDLE_IDENTIFIER = {bundle_id};"
setting = "CODE_SIGN_ENTITLEMENTS = App/App.entitlements;"

found = pbx.count(anchor)
if found == 0:
    sys.exit(f"✗ no build config carries {anchor} — cannot wire entitlements.")

if setting not in pbx:
    def add(m):
        line = m.group(0)
        indent = re.match(r"[\t ]*", line).group(0)
        return line + "\n" + indent + setting
    pbx = re.sub(r"[\t ]*" + re.escape(anchor), add, pbx)
    open(PBX, "w", encoding="utf-8").write(pbx)

wired = open(PBX, encoding="utf-8").read().count(setting)
if wired != found:
    sys.exit(f"✗ entitlements wired into {wired} of {found} build configs.")
print(f"  Entitlements: aps-environment={ent['aps-environment']}, wired into {wired} build configs")

# ── AppDelegate: hand Apple's push token to the app ─────────────────────
# WITHOUT THIS THE APP NEVER LEARNS ITS OWN PUSH ADDRESS. iOS gives the device
# token to the AppDelegate, and Capacitor's template has no method to receive
# it; the push plugin waits for a notification that these two methods post
# (Capacitor's push-notifications docs, "iOS"). Without them register() never
# answers, no token reaches /api/push/subscribe, and every push goes nowhere
# while the app looks healthy. Found 14 Dec 2026 by reading the generated
# project on Linux before the first Mac build.
DELEGATE = "ios/App/App/AppDelegate.swift"
if not os.path.exists(DELEGATE):
    sys.exit(f"✗ {DELEGATE} missing — cannot wire the push token.")
swift = open(DELEGATE, encoding="utf-8").read()
MARK = "capacitorDidRegisterForRemoteNotifications"
if MARK not in swift:
    methods = """
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

"""
    end = swift.rstrip().rfind("}")
    if end < 0 or "class AppDelegate" not in swift:
        sys.exit("✗ AppDelegate.swift is not the shape expected — push token not wired.")
    swift = swift[:end].rstrip("\n") + "\n" + methods + "}\n"
    open(DELEGATE, "w", encoding="utf-8").write(swift)
swift = open(DELEGATE, encoding="utf-8").read()
if swift.count("didRegisterForRemoteNotificationsWithDeviceToken") != 1 or swift.count("didFailToRegisterForRemoteNotificationsWithError") != 1:
    sys.exit("✗ AppDelegate.swift push methods are missing or doubled.")
print("  AppDelegate: push token handed to the app")

# ── Icon ────────────────────────────────────────────────────────────────
# Capacitor's placeholder is its own logo. App Store Connect refuses it.
if not os.path.exists(ICON_SRC):
    sys.exit(f"✗ {ICON_SRC} missing — the build would ship Capacitor's logo.")
os.makedirs(os.path.dirname(ICON_DST), exist_ok=True)
shutil.copyfile(ICON_SRC, ICON_DST)
print("  Icon: Luna Promoters mark copied over the Capacitor placeholder")

# ── Splash ──────────────────────────────────────────────────────────────
# Capacitor's placeholder splash is its blue logo on white: the first thing a
# promoter would see on opening the app (Trent, 15 Dec 2026: "can we add a
# startup splash page before the sign in page?"). The splash plugin keeps the
# same picture up while the site loads (capacitor.config.ts, SplashScreen).
if not os.path.exists(SPLASH_SRC):
    sys.exit(f"✗ {SPLASH_SRC} missing — the app would open on Capacitor's logo.")
if not os.path.isdir(SPLASH_DIR):
    sys.exit(f"✗ {SPLASH_DIR} missing — Capacitor's template has changed; check the launch screen.")
for name in SPLASH_FILES:
    shutil.copyfile(SPLASH_SRC, os.path.join(SPLASH_DIR, name))
print("  Splash: Luna Promoters splash copied over the Capacitor placeholder")

# ── Bundle identifier ───────────────────────────────────────────────────
# Belt and braces: Capacitor sets this from appId, but a mismatch here is a
# signing failure forty minutes into the build with a misleading message.
pbx = open(PBX, encoding="utf-8").read()
pbx2 = re.sub(r"PRODUCT_BUNDLE_IDENTIFIER = [^;]+;",
              f"PRODUCT_BUNDLE_IDENTIFIER = {bundle_id};", pbx)
if pbx2 != pbx:
    open(PBX, "w", encoding="utf-8").write(pbx2)
print(f"  Bundle identifier: {bundle_id}")
PY

echo "✓ iOS project ready"
