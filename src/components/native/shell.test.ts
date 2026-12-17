import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import config from '../../../capacitor.config'
import { listenFor, removeQuietly } from './BiometricLock'
import { pathFromNotification } from './push-register'

// The Luna Promoters iPhone app is this site in a native shell. These are the
// settings that, when wrong, are only found out on a phone: a missing purpose
// string ends the app on the spot, a missing entitlement or push method means
// no notification ever arrives, and none of them shows in a browser.

const root = path.resolve(__dirname, '../../..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const script = read('scripts/ios-prepare.sh')

describe('the shell', () => {
  it('is the promoter site and nothing else', () => {
    expect(config.appId).toBe('au.com.lunagroup.promoters')
    expect(config.appName).toBe('Luna Promoters')
    expect(config.server?.url).toBe('https://promoter.lunagroup.com.au/dashboard')
    expect(config.server?.allowNavigation).toEqual(['promoter.lunagroup.com.au'])
    expect(config.server?.cleartext).toBe(false)
    expect(config.ios?.limitsNavigationsToAppBoundDomains).toBe(true)
  })
  it('has a holding page for when the site cannot be reached', () => {
    expect(read('native/public/index.html')).toMatch(/Check your connection/)
  })
  it('builds with the same bundle id everywhere', () => {
    const yaml = read('codemagic.yaml')
    expect(yaml).toMatch(/bundle_identifier: au\.com\.lunagroup\.promoters/)
    expect(yaml).toMatch(/BUNDLE_ID: "au\.com\.lunagroup\.promoters"/)
    expect(script).toMatch(/BUNDLE_ID="\$\{BUNDLE_ID:-au\.com\.lunagroup\.promoters\}"/)
    // Nobody outside Luna sees a build without a person deciding so.
    expect(yaml).toMatch(/submit_to_app_store: false/)
  })
  it("answers export compliance in the build, so TestFlight doesn't stop at Missing Compliance", () => {
    expect(script).toMatch(/^plist\["ITSAppUsesNonExemptEncryption"\] = False$/m)
  })
  it('builds with a named Xcode, never whatever is latest', () => {
    // A named version only changes when someone changes it. 27.2 is the
    // first with iPhone Duo's SDK; built with 26.x the app is shown at
    // ordinary iPhone size in the middle of the Duo's open display.
    const yaml = read('codemagic.yaml')
    expect(yaml).toMatch(/^\s*xcode: 27\.2\s*$/m)
    expect(yaml).not.toMatch(/^\s*xcode: latest\s*$/m)
  })
  it('uses a Capacitor that generates scenes, which the iOS 27 SDK requires', () => {
    // A Capacitor 7 shell failed to archive in eleven seconds under Xcode
    // 27.2 (Lunatix, 1 Dec 2026). Capacitor 8.5 adopted the UIScene lifecycle.
    const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
    const all = { ...pkg.dependencies, ...pkg.devDependencies }
    const [major, minor] = (all['@capacitor/ios'] ?? '').replace(/^[\^~]/, '').split('.').map(Number)
    expect(major > 8 || (major === 8 && minor >= 5)).toBe(true)
    // Every Capacitor package on the same major, or cap sync mixes bridges.
    for (const [name, range] of Object.entries(all)) {
      if (name.startsWith('@capacitor/')) expect(range.replace(/^[\^~]/, '').split('.')[0], name).toBe(String(major))
    }
  })
  it('generates a CocoaPods project, because the build runs pod install', () => {
    // Capacitor 8 defaults to Swift Package Manager, which makes no Podfile
    // and no App.xcworkspace for codemagic.yaml to build.
    expect(read('scripts/ios-prepare.sh')).toMatch(/cap add ios --packagemanager CocoaPods/)
    expect(read('codemagic.yaml')).toMatch(/pod install/)
  })
})

// The chunk types in a PNG, in order: IHDR first, then e.g. tRNS, IDAT, IEND.
function pngChunkTypes(png: Buffer): string[] {
  const types: string[] = []
  for (let at = 8; at + 8 <= png.length; ) {
    const length = png.readUInt32BE(at)
    types.push(png.subarray(at + 4, at + 8).toString('latin1'))
    at += 12 + length
  }
  return types
}

describe('the app icon', () => {
  // App Store Connect turns a build away when its icon has any transparency
  // (ITMS-90717), and only says so after a whole build and upload. A PNG of
  // colour type 2 (RGB) has no alpha channel, and without a tRNS chunk no
  // colour in it is see-through either.
  it('is a 1024 square with nothing see-through, as the App Store asks', () => {
    const png = fs.readFileSync(path.join(root, 'native/ios/AppIcon-512@2x.png'))
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(1024)
    expect(png.readUInt32BE(20)).toBe(1024)
    expect(png[24]).toBe(8)
    expect(png[25]).toBe(2)
    expect(pngChunkTypes(png)).not.toContain('tRNS')
  })
  it("goes over Capacitor's placeholder icon on every build", () => {
    expect(script).toMatch(/ICON_SRC = "native\/ios\/AppIcon-512@2x\.png"/)
    expect(script).toMatch(/AppIcon\.appiconset\/AppIcon-512@2x\.png/)
  })
})

describe('the opening splash', () => {
  it('is a 2732 square, the size the launch screen expects', () => {
    const png = fs.readFileSync(path.join(root, 'native/ios/Splash-2732.png'))
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(2732)
    expect(png.readUInt32BE(20)).toBe(2732)
  })
  it("replaces every one of Capacitor's placeholder splash files", () => {
    for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      expect(script).toContain(`"${f}"`)
    }
    expect(script).toMatch(/SPLASH_SRC = "native\/ios\/Splash-2732\.png"/)
  })
  it('stays up while the site loads, hides itself, and never flashes white after', () => {
    const s = config.plugins?.SplashScreen as Record<string, unknown> | undefined
    expect(s?.launchAutoHide).toBe(true)
    expect(s?.launchShowDuration).toBeGreaterThanOrEqual(500)
    expect(s?.launchShowDuration).toBeLessThanOrEqual(3000)
    expect(s?.showSpinner).toBe(false)
    expect(s?.backgroundColor).toBe('#0a0a0c')
    expect(config.backgroundColor).toBe('#0a0a0c')
  })
  it('has the plugin installed, so the setting above does something', () => {
    const pkg = JSON.parse(read('package.json')) as { devDependencies?: Record<string, string> }
    expect(pkg.devDependencies?.['@capacitor/splash-screen']).toMatch(/^\^?8\./)
  })
})

describe('iOS purpose strings', () => {
  for (const key of [
    'NSFaceIDUsageDescription',
    'NSCameraUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSPhotoLibraryAddUsageDescription',
    'NSMicrophoneUsageDescription',
  ]) {
    it(`writes ${key}`, () => {
      expect(script).toMatch(new RegExp(`plist\\["${key}"\\] = \\(\\s*"[^"]{20,}"`))
    })
  }
})

describe('notifications can arrive', () => {
  it('ships the push entitlement', () => {
    expect(read('native/ios/App.entitlements')).toMatch(/<key>aps-environment<\/key>\s*<string>production<\/string>/)
    expect(script).toMatch(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/)
  })
  it("hands Apple's device token to the app", () => {
    expect(script).toMatch(/didRegisterForRemoteNotificationsWithDeviceToken/)
    expect(script).toMatch(/capacitorDidRegisterForRemoteNotifications/)
    expect(script).toMatch(/didFailToRegisterForRemoteNotificationsWithError/)
  })
  it('asks iOS for remote notifications in the background modes', () => {
    expect(script).toMatch(/modes\.add\("remote-notification"\)/)
  })
})

describe('pressing a notification', () => {
  it('opens a path on this site', () => {
    expect(pathFromNotification('/promoter')).toBe('/promoter')
    expect(pathFromNotification('/promoter/guests?x=1')).toBe('/promoter/guests?x=1')
  })
  it('never follows anything else', () => {
    for (const bad of ['https://evil.example/', '//evil.example', 'javascript:alert(1)', 'promoter', '/\\evil.example', '', null, undefined, 7, {}]) {
      expect(pathFromNotification(bad)).toBeNull()
    }
  })
})

describe('listening to the app (Capacitor 7 hands back a handle, or a Promise of one)', () => {
  it('takes either shape', async () => {
    const handle = { remove: () => {} }
    expect(await listenFor(() => handle)).toBe(handle)
    expect(await listenFor(() => Promise.resolve(handle))).toBe(handle)
  })
  it('answers null instead of throwing, so a broken lock cannot take the app down', async () => {
    expect(await listenFor(() => { throw new Error('bridge') })).toBeNull()
    expect(await listenFor(() => Promise.reject(new Error('bridge')))).toBeNull()
  })
  it('removes without caring how remove behaves', () => {
    expect(() => removeQuietly(null)).not.toThrow()
    expect(() => removeQuietly({ remove: () => { throw new Error('x') } })).not.toThrow()
    expect(() => removeQuietly({ remove: () => Promise.reject(new Error('x')) })).not.toThrow()
  })
})
