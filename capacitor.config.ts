import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The phone app around promoter.lunagroup.com.au (Trent, 14 Dec 2026: "how do
 * we get the promoter app live in the app store", then "yes" to building it,
 * iPhone first).
 *
 * THE APP IS THE WEBSITE. `server.url` points the shell at the live site
 * rather than bundling a copy, the same way Luna DJ, Atlas, Luna Proof and
 * Reservations are built: a change to a screen reaches a promoter's phone in
 * the two minutes Vercel takes, not the days Apple takes. Only the shell
 * itself (notifications, the Face ID lock, the icon) goes through review.
 *
 * It opens on /dashboard, which sends a signed-in promoter to their own
 * screens, staff to theirs, and anyone signed out to the sign-in page.
 *
 * APPLE'S 4.2. A shell that only loads a website is refused as "a repackaged
 * website". What this one adds is native notifications when a promoter's
 * guest is scanned in (a web page cannot hold an Apple push token) and the
 * Face ID lock. Both must be working in TestFlight before the first
 * submission. See docs/PROMOTER_APP.md.
 */
const config: CapacitorConfig = {
  appId: 'au.com.lunagroup.promoters',
  appName: 'Luna Promoters',
  // Required by the CLI even though the shell loads `server.url`. A real
  // folder with a holding page, so a build that loses its network config
  // shows words rather than a blank white screen.
  webDir: 'native/public',
  // Lets the site tell the app from a browser when it needs to.
  appendUserAgent: 'LunaPromotersApp/1',
  // Black behind the page while it loads, so opening the app goes from the
  // splash to the first screen without a white flash in between.
  backgroundColor: '#0a0a0c',
  server: {
    url: 'https://promoter.lunagroup.com.au/dashboard',
    cleartext: false,
    // Only the promoter site opens inside the app. Anything else (a WhatsApp
    // share, Instagram, a venue's website) opens outside it, where the
    // address bar is visible and the app's sign-in cannot be reached.
    allowNavigation: ['promoter.lunagroup.com.au'],
  },
  ios: {
    contentInset: 'always',
    limitsNavigationsToAppBoundDomains: true,
  },
  plugins: {
    // The opening splash (native/ios/Splash-2732.png, copied in by
    // scripts/ios-prepare.sh): up for 1.2 seconds while the site loads behind
    // it, then a quick fade into Sign in, or Tonight for someone signed in.
    // It hides itself, so nothing on the website has to remember to.
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: '#0a0a0c',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
