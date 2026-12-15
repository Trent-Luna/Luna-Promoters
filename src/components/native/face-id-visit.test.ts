import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Trent, 15 Dec 2026, in the Luna Promoters app: "when switching between
// tabs, tonight, guests and booths etc it asks for face id again". The lock
// asked whenever it mounted, and every promoter screen mounts its own. What
// the phone has proved now belongs to the visit. These tests drive that visit
// the way the component does, with the iPhone shell's plugins faked on window.
// The same tests as Atlas's and Reservations' (lunaos and luna-bookings-app1
// tests/face-id-visit.test.ts), which had the same fault on 9 Dec 2026.

const MIN = 60 * 1000
const T0 = Date.UTC(2026, 11, 15, 11, 0, 0) // 9pm in Brisbane

type Lock = typeof import('./BiometricLock')

/** sessionStorage as the app's web view keeps it: for as long as the app runs. */
function webViewStorage(opts: { refuses?: boolean } = {}) {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      if (opts.refuses) throw new Error('QuotaExceededError')
      map.set(k, v)
    },
  }
}

/** A phone running the app. Pass the storage back in to stay in the same run of the app. */
function phone(opts: { native?: boolean; storage?: ReturnType<typeof webViewStorage>; cancelFace?: boolean } = {}) {
  const storage = opts.storage ?? webViewStorage()
  const prefs = new Map<string, string>()
  const w = new EventTarget() as EventTarget & { Capacitor?: unknown; sessionStorage?: unknown }
  w.sessionStorage = storage
  w.Capacitor = {
    isNativePlatform: () => opts.native ?? true,
    getPlatform: () => 'ios',
    Plugins: {
      Preferences: {
        get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
        set: async ({ key, value }: { key: string; value: string }) => void prefs.set(key, value),
      },
      BiometricAuthNative: {
        checkBiometry: async () => ({ isAvailable: true, deviceIsSecure: true, biometryType: 2 }),
        internalAuthenticate: async () => {
          if (opts.cancelFace) throw new Error('userCancel')
        },
      },
    },
  }
  ;(globalThis as unknown as { window: unknown }).window = w
  return { storage, prefs }
}

/** The page's own copy of the visit goes with the page: a full page load starts the module again. */
async function pageLoad(): Promise<Lock> {
  vi.resetModules()
  return import('./BiometricLock')
}

const original = (globalThis as unknown as { window?: unknown }).window
afterEach(() => {
  ;(globalThis as unknown as { window?: unknown }).window = original
})

describe('when the lock asks', () => {
  it('asks a visit that has proved nothing, and one that was away too long', async () => {
    phone()
    const { needsUnlock, awayTooLong } = await pageLoad()
    expect(needsUnlock({ unlockedAt: null, leftAt: null }, T0)).toBe(true)
    expect(needsUnlock({ unlockedAt: T0, leftAt: null }, T0 + 60 * MIN)).toBe(false)
    expect(needsUnlock({ unlockedAt: T0, leftAt: T0 + MIN }, T0 + 2 * MIN)).toBe(false)
    // Two minutes is still a flick to Messages and back; a moment more is not.
    expect(awayTooLong({ unlockedAt: T0, leftAt: T0 }, T0 + 2 * MIN)).toBe(false)
    expect(awayTooLong({ unlockedAt: T0, leftAt: T0 }, T0 + 2 * MIN + 1)).toBe(true)
    expect(needsUnlock({ unlockedAt: T0, leftAt: T0 }, T0 + 2 * MIN + 1)).toBe(true)
  })
})

describe('one unlock per visit, however many times the lock mounts', () => {
  it('asks when the app opens, then not again as the tabs each mount their own lock', async () => {
    phone()
    const lock = await pageLoad()
    // The app opens on Tonight: the lock mounts and asks.
    expect(lock.visitOnMount(T0, true)).toBe('ask')
    lock.markUnlocked(T0 + 2000)
    // Guests, Booths, Earnings, Share and back to Tonight: each screen draws
    // its own shell, so each tap unmounts one lock and mounts another.
    expect(lock.visitOnMount(T0 + 10 * 1000, true)).toBe('show')
    expect(lock.visitOnMount(T0 + 20 * 1000, true)).toBe('show')
    expect(lock.visitOnMount(T0 + 5 * MIN, true)).toBe('show')
    expect(lock.visitOnMount(T0 + 4 * 60 * MIN, true)).toBe('show')
  })

  it('does not ask again after a full page load inside the app, as switching sides is', async () => {
    const { storage } = phone()
    const before = await pageLoad()
    expect(before.visitOnMount(T0, true)).toBe('ask')
    before.markUnlocked(T0 + 2000)

    // "Switch to admin" is a plain link: the page loads afresh.
    const after = await pageLoad()
    expect(after).not.toBe(before)
    expect(storage.map.size).toBe(1)
    expect(after.visitOnMount(T0 + 10 * MIN, true)).toBe('show')
  })

  it('asks again when the app is started afresh', async () => {
    phone()
    const first = await pageLoad()
    first.markUnlocked(T0)
    expect(first.visitOnMount(T0 + MIN, true)).toBe('show')

    // Closed and opened again: a new web view, with nothing in its sessionStorage.
    phone()
    const second = await pageLoad()
    expect(second.visitOnMount(T0 + 2 * MIN, true)).toBe('ask')
  })

  it('keeps asking until the phone has actually unlocked', async () => {
    phone()
    const lock = await pageLoad()
    expect(lock.visitOnMount(T0, true)).toBe('ask')
    // Face ID was cancelled, and another tab mounts the lock.
    expect(lock.visitOnMount(T0 + 1000, true)).toBe('ask')
    const reloaded = await pageLoad()
    expect(reloaded.visitOnMount(T0 + 2000, true)).toBe('ask')
  })
})

describe('leaving the app and coming back', () => {
  it('covers on the way out, and shows again after a short trip', async () => {
    phone()
    const lock = await pageLoad()
    lock.markUnlocked(T0)
    expect(lock.visitOnAppState(false, T0 + MIN)).toBe('cover')
    expect(lock.visitOnAppState(true, T0 + 2 * MIN)).toBe('show')
    expect(lock.currentVisit()).toEqual({ unlockedAt: T0, leftAt: null })
    // And the short trip is forgotten: an hour on, another tab still does not ask.
    expect(lock.visitOnMount(T0 + 60 * MIN, true)).toBe('show')
  })

  it('asks after more than two minutes away, and every screen asks until it is unlocked', async () => {
    phone()
    const lock = await pageLoad()
    lock.markUnlocked(T0)
    expect(lock.visitOnAppState(false, T0 + MIN)).toBe('cover')
    expect(lock.visitOnAppState(true, T0 + 4 * MIN)).toBe('ask')
    // Not unlocked yet: neither another tab's lock nor a reloaded page lets it through.
    expect(lock.visitOnMount(T0 + 4 * MIN + 500, true)).toBe('ask')
    expect((await pageLoad()).visitOnMount(T0 + 4 * MIN + 900, true)).toBe('ask')
  })

  it('asks a page that loaded while the app was away, once the trip has run too long', async () => {
    phone()
    const before = await pageLoad()
    before.markUnlocked(T0)
    expect(before.visitOnAppState(false, T0 + MIN)).toBe('cover')

    // iOS dropped the page in the background and reloads it on the way back.
    const after = await pageLoad()
    expect(after.visitOnMount(T0 + 30 * MIN, false)).toBe('ask')
  })

  it('a page that loaded in the background keeps the trip open, and the return decides', async () => {
    phone()
    const before = await pageLoad()
    before.markUnlocked(T0)
    before.visitOnAppState(false, T0 + MIN)

    const after = await pageLoad()
    // Reloaded a few seconds after leaving, still in the background: nothing to ask yet…
    expect(after.visitOnMount(T0 + MIN + 5000, false)).toBe('show')
    expect(after.currentVisit().leftAt).toBe(T0 + MIN)
    // …but the trip is still counted from when the app was left.
    expect(after.visitOnAppState(true, T0 + 10 * MIN)).toBe('ask')
  })

  it('a page that loaded on screen within the two minutes closes the trip it never heard the end of', async () => {
    phone()
    const before = await pageLoad()
    before.markUnlocked(T0)
    before.visitOnAppState(false, T0 + MIN)

    const after = await pageLoad()
    expect(after.visitOnMount(T0 + MIN + 30 * 1000, true)).toBe('show')
    // Without that, the stale leaving time would make the next tab ask an hour later.
    expect(after.visitOnMount(T0 + 60 * MIN, true)).toBe('show')
  })
})

describe('where the visit is kept', () => {
  it('survives storage that refuses, in the page\'s own copy, and a page load then asks', async () => {
    phone({ storage: webViewStorage({ refuses: true }) })
    const lock = await pageLoad()
    expect(() => lock.markUnlocked(T0)).not.toThrow()
    expect(lock.visitOnMount(T0 + MIN, true)).toBe('show')
    expect((await pageLoad()).visitOnMount(T0 + 2 * MIN, true)).toBe('ask')
  })

  it('reads nonsense in storage as a visit that has proved nothing', async () => {
    for (const junk of ['{', 'null', '"on"', '{"unlockedAt":"yesterday","leftAt":null}', '[]']) {
      const storage = webViewStorage()
      storage.map.set('luna-faceid-visit', junk)
      phone({ storage })
      const lock = await pageLoad()
      expect(lock.currentVisit(), junk).toEqual({ unlockedAt: null, leftAt: null })
      expect(lock.visitOnMount(T0, true), junk).toBe('ask')
    }
  })

  it('copes with no sessionStorage at all', async () => {
    phone()
    delete (globalThis as unknown as { window: { sessionStorage?: unknown } }).window.sessionStorage
    const lock = await pageLoad()
    expect(lock.visitOnMount(T0, true)).toBe('ask')
    lock.markUnlocked(T0)
    expect(lock.visitOnMount(T0 + MIN, true)).toBe('show')
  })

  it("leaves a browser's storage alone: there is no lock there", async () => {
    const { storage } = phone({ native: false })
    const lock = await pageLoad()
    lock.markUnlocked(T0)
    expect(storage.map.size).toBe(0)
  })
})

describe('what counts as unlocking', () => {
  it('turning the lock on with Face ID is an unlock, so the next screen does not ask', async () => {
    const { prefs } = phone()
    const lock = await pageLoad()
    expect(lock.currentVisit().unlockedAt).toBeNull()
    expect(await lock.setFaceId('Luna Promoters', true)).toBe(true)
    expect(prefs.get(lock.FACE_ID_KEY)).toBe('on')
    expect(lock.visitOnMount(Date.now() + MIN, true)).toBe('show')
  })

  it('a cancelled Face ID is not', async () => {
    phone({ cancelFace: true })
    const lock = await pageLoad()
    expect(await lock.setFaceId('Luna Promoters', true)).toBe(false)
    expect(lock.visitOnMount(Date.now(), true)).toBe('ask')
  })
})

describe('the wiring', () => {
  const root = path.resolve(__dirname, '../../..')
  const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8')

  it('the lock asks through the visit, never just because it mounted', () => {
    const src = read('src/components/native/BiometricLock.tsx')
    expect(src).toMatch(/if \(visitOnMount\(Date\.now\(\), document\.visibilityState !== "hidden"\) === "ask"\)/)
    expect(src).toMatch(/const next = visitOnAppState\(isActive, Date\.now\(\)\);/)
    // The unlock that counts is recorded on the visit, before the screen is uncovered.
    expect(src).toMatch(/markUnlocked\(\);\s+lock\(false\);\s+setCovered\(false\);/)
    // No copy of "when did the app leave" held by one mounted lock.
    expect(src).not.toMatch(/leftAt = useRef/)
  })

  it('every promoter screen and the admin side mount the lock, which is why it cannot ask on mount', () => {
    expect(read('src/components/native/NativeApp.tsx')).toMatch(/<BiometricLock appName=\{APP_NAME\} \/>/)
    expect(read('src/app/promoter/shell.tsx')).toMatch(/<NativeApp push \/>/)
    expect(read('src/components/AppShell.tsx')).toMatch(/<NativeApp /)
  })

  it('a password sign-in counts as an unlock, before the first screen mounts the lock', () => {
    const src = read('src/app/login/login-form.tsx')
    const signedIn = src.indexOf('signInWithPassword')
    const marked = src.indexOf('markUnlocked()')
    const leaves = src.indexOf('router.push(safeNextPath')
    expect(signedIn).toBeGreaterThan(-1)
    expect(marked).toBeGreaterThan(signedIn)
    expect(leaves).toBeGreaterThan(marked)
  })
})
