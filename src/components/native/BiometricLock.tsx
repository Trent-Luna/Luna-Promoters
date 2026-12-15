"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Face ID unlock, inside the iPhone app only.
 *
 * WHY. The app stays signed in for weeks, which is the point of an app, so a
 * phone left on the bar is a promoter's guest list and earnings (or, for
 * staff, the door and the back end) for whoever picks it up. Face ID or the
 * phone's passcode on the way back in closes that without anybody signing in
 * again.
 *
 * OPT-IN, PER DEVICE. Off until someone turns it on. A shared phone belongs to
 * nobody's face, and the person holding it decides.
 *
 * Same component as Atlas and Reservations (lunaos src/components/BiometricLock.tsx,
 * luna-bookings-app1 src/components/admin/BiometricLock.tsx) and Luna DJ; a
 * fix found in one belongs in all.
 *
 * WHEN IT ASKS. When the app opens, and when it comes back after more than
 * GRACE_MS in the background, not every time someone flicks to Messages and
 * back. The screen is covered the moment the app is backgrounded, so the iOS
 * app switcher shows a blank card rather than the list.
 *
 * ONCE PER VISIT, HOWEVER MANY TIMES THIS MOUNTS. Trent, 15 Dec 2026, in this
 * app: "when switching between tabs, tonight, guests and booths etc it asks
 * for face id again". It asked whenever it mounted, and it mounts on every
 * screen: each promoter page draws its own PromoterShell, and with it its own
 * lock, so every tab mounted a new one. So do the admin side's AppShell, any
 * full page load (switching sides is one) and the first screen after a
 * password sign-in. Atlas and Reservations had the same fault on 9 Dec 2026
 * (lunaos #224, luna-bookings-app1 #327); this is their fix. What the phone
 * has proved now belongs to the visit, not to the component: see LockVisit.
 *
 * Passcode is always allowed as the fallback (allowDeviceCredential): nobody
 * in gloves or a mask gets locked out of their own app.
 *
 * NO IMPORT of the native packages: like PushRegister, it reaches the
 * plugins on window.Capacitor.Plugins at runtime, so the web build carries
 * none of it. In a browser this renders nothing and does nothing.
 *
 * WHICH MEANS addListener IS NOT A PROMISE. With @capacitor/core bundled, a
 * plugin's addListener returns a Promise of its handle; the bare bridge that
 * the iPhone shell injects returns the handle itself (Capacitor 7,
 * native-bridge.js). This used to chain .then onto it, which threw on every
 * launch and took the whole app down with it: Atlas, Luna DJ and Reservations
 * alike, found in TestFlight on 27 Oct 2026. listenFor() takes either shape
 * and never throws, because a lock that breaks must not take the app with it.
 */

export const FACE_ID_KEY = "luna-faceid";
const CHANGE_EVENT = "luna-faceid-change";
const GRACE_MS = 2 * 60 * 1000;

interface Biometry {
  checkBiometry(): Promise<{ isAvailable: boolean; deviceIsSecure: boolean; biometryType: number }>;
  internalAuthenticate(o: {
    reason: string;
    cancelTitle?: string;
    allowDeviceCredential?: boolean;
    iosFallbackTitle?: string;
  }): Promise<void>;
}
interface Prefs {
  get(o: { key: string }): Promise<{ value: string | null }>;
  set(o: { key: string; value: string }): Promise<void>;
}
/** A listener handle. remove() is async from the bridge; nothing relies on that. */
type Handle = { remove: () => unknown };
interface AppPlugin {
  /** The handle itself inside the iPhone app; a Promise of it with @capacitor/core. */
  addListener(
    e: "appStateChange",
    fn: (s: { isActive: boolean }) => void
  ): Handle | Promise<Handle>;
}

/**
 * What this phone unlocks with, learned when canLock() first asks. An iPhone
 * SE and most of the venues' iPads have Touch ID, not Face ID, and a phone
 * with neither enrolled falls back to its passcode.
 */
let biometry: { available: boolean; type: number } | null = null;

/** The shell's bridge, as the iPhone and Android apps put it on window. */
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { BiometricAuthNative?: Biometry; Preferences?: Prefs; App?: AppPlugin };
}

function capacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor ?? null;
}

/** "Face ID", "Touch ID" or "passcode" on an iPhone or iPad, "fingerprint" on Android — say what the phone does. */
function lockWord(): string {
  if (capacitor()?.getPlatform?.() === "android") return "fingerprint";
  if (biometry && !biometry.available) return "passcode";
  return biometry?.type === 1 ? "Touch ID" : "Face ID";
}

/** "iPad" on an iPad (whose web view may call itself a Mac), otherwise "phone". */
export function deviceWord(): "phone" | "iPad" {
  if (typeof navigator === "undefined") return "phone";
  const ua = navigator.userAgent || "";
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) ? "iPad" : "phone";
}

function plugins(): { bio?: Biometry; prefs?: Prefs; app?: AppPlugin } {
  const cap = capacitor();
  if (!cap?.isNativePlatform?.()) return {};
  return {
    bio: cap.Plugins?.BiometricAuthNative,
    prefs: cap.Plugins?.Preferences,
    app: cap.Plugins?.App,
  };
}

async function isOn(prefs?: Prefs): Promise<boolean> {
  if (!prefs) return false;
  try {
    return (await prefs.get({ key: FACE_ID_KEY })).value === "on";
  } catch {
    return false;
  }
}

/** Can this device lock at all? Needs a passcode at minimum. */
async function canLock(bio?: Biometry): Promise<boolean> {
  if (!bio) return false;
  try {
    const result = await bio.checkBiometry();
    biometry = { available: !!result.isAvailable, type: Number(result.biometryType) || 0 };
    return result.deviceIsSecure;
  } catch {
    return false;
  }
}

/**
 * Register a Capacitor listener whichever shape addListener hands back (the
 * handle itself inside the iPhone app, or a Promise of it), resolving to null
 * rather than throwing if registering fails.
 */
export function listenFor<H extends Handle>(add: () => H | Promise<H>): Promise<H | null> {
  return Promise.resolve()
    .then(add)
    .then(
      (h) => h ?? null,
      () => null,
    );
}

/** Remove a listener without caring whether remove() is async, sync or broken. */
export function removeQuietly(h: Handle | null | undefined): void {
  if (!h) return;
  void Promise.resolve()
    .then(() => h.remove())
    .catch(() => {});
}

/**
 * What this visit to the app has proved: when the phone last unlocked it (with
 * Face ID, its passcode, or a password sign-in), and when the app was last
 * put in the background and has not come back.
 *
 * Kept for the page, and mirrored to sessionStorage so a full page load inside
 * the app reads it back instead of asking again. sessionStorage belongs to the
 * app's web view and starts empty each time the app is started, so a fresh
 * start still asks. Coming back after more than GRACE_MS forgets the unlock,
 * whichever screen, side or page load notices it.
 */
export interface LockVisit {
  unlockedAt: number | null;
  leftAt: number | null;
}

const VISIT_KEY = "luna-faceid-visit";
let visit: LockVisit | null = null;

/** Was the app left for longer than a flick to Messages and back? */
export function awayTooLong(v: LockVisit, now: number): boolean {
  return v.leftAt !== null && now - v.leftAt > GRACE_MS;
}

/** When the lock mounts: ask, unless this visit has unlocked and has not been away too long since. */
export function needsUnlock(v: LockVisit, now: number): boolean {
  return v.unlockedAt === null || awayTooLong(v, now);
}

/** This visit, from the page's own copy or, after a page load, from sessionStorage. */
export function currentVisit(): LockVisit {
  if (visit) return visit;
  let stored: LockVisit = { unlockedAt: null, leftAt: null };
  try {
    const raw = window.sessionStorage.getItem(VISIT_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<LockVisit> | null;
      stored = {
        unlockedAt: typeof p?.unlockedAt === "number" ? p.unlockedAt : null,
        leftAt: typeof p?.leftAt === "number" ? p.leftAt : null,
      };
    }
  } catch {
    // No storage, or nonsense in it: a visit that has proved nothing, which asks.
  }
  visit = stored;
  return stored;
}

function keepVisit(next: LockVisit): void {
  visit = next;
  try {
    window.sessionStorage.setItem(VISIT_KEY, JSON.stringify(next));
  } catch {
    // Kept for this page only. A page load then asks again, which is the safe side.
  }
}

/**
 * The phone has just proved who is holding it: Face ID, its passcode, or a
 * password typed into the sign-in screen. Nothing asks again until the app
 * has been away for more than GRACE_MS, or is started afresh. Inside the app
 * only: a browser has no lock and is left with nothing in its storage.
 */
export function markUnlocked(now: number = Date.now()): void {
  if (!capacitor()?.isNativePlatform?.()) return;
  keepVisit({ unlockedAt: now, leftAt: null });
}

/** Back from a short trip. */
function markBack(): void {
  const v = currentVisit();
  if (v.leftAt !== null) keepVisit({ ...v, leftAt: null });
}

/** Away too long, or never unlocked: this visit has to prove itself again. */
function forgetUnlock(): void {
  keepVisit({ unlockedAt: null, leftAt: null });
}

/**
 * The lock has mounted. That is not the app opening: every tab, the other
 * side and any page load land here too. "ask" only when this visit still has
 * to prove itself; otherwise "show", and if the page is on screen the trip
 * that a late page load never heard the end of is over.
 */
export function visitOnMount(now: number, onScreen: boolean): "ask" | "show" {
  if (needsUnlock(currentVisit(), now)) {
    forgetUnlock();
    return "ask";
  }
  if (onScreen) markBack();
  return "show";
}

/**
 * The app went to the background ("cover" the screen and note the time) or
 * came back: "ask" after more than GRACE_MS away, "show" after less.
 */
export function visitOnAppState(isActive: boolean, now: number): "cover" | "ask" | "show" {
  if (!isActive) {
    keepVisit({ ...currentVisit(), leftAt: now });
    return "cover";
  }
  if (awayTooLong(currentVisit(), now)) {
    forgetUnlock();
    return "ask";
  }
  markBack();
  return "show";
}

export function BiometricLock({ appName }: { appName: string }) {
  // "covered" hides the screen; "locked" additionally means it will not
  // uncover without Face ID. Covered without locked = a short trip away.
  const [covered, setCovered] = useState(false);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const enabled = useRef(false);
  const lockedRef = useRef(false);
  const lock = (v: boolean) => {
    lockedRef.current = v;
    setLocked(v);
  };

  const unlock = useCallback(async () => {
    const { bio } = plugins();
    if (!bio || busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      await bio.internalAuthenticate({
        reason: `Unlock ${appName}`,
        cancelTitle: "Cancel",
        allowDeviceCredential: true,
      });
      markUnlocked();
      lock(false);
      setCovered(false);
    } catch {
      setFailed(true);
    } finally {
      // The Face ID sheet itself makes iOS report the app inactive and active
      // again; give that a moment to settle before listening for real trips.
      setTimeout(() => {
        busy.current = false;
      }, 800);
    }
  }, [appName]);

  useEffect(() => {
    const { bio, prefs, app } = plugins();
    if (!bio || !prefs) return;
    let handle: Handle | null = null;
    let alive = true;

    const refresh = async (mounting: boolean) => {
      enabled.current = (await isOn(prefs)) && (await canLock(bio));
      if (!alive || !enabled.current || !mounting) return;
      // Once per visit, not once per mount: see ONCE PER VISIT above.
      if (visitOnMount(Date.now(), document.visibilityState !== "hidden") === "ask") {
        setCovered(true);
        lock(true);
        unlock();
      }
    };
    refresh(true).catch(() => {});

    const onChange = () => {
      refresh(false).catch(() => {});
    };
    window.addEventListener(CHANGE_EVENT, onChange);

    if (app) {
      // Never .then on addListener itself: see WHICH MEANS above.
      void listenFor(() =>
        app.addListener("appStateChange", ({ isActive }) => {
          if (!enabled.current || busy.current) return;
          const next = visitOnAppState(isActive, Date.now());
          if (next === "cover") {
            setCovered(true);
          } else if (next === "ask") {
            // Covered already if this page saw the app leave; a page that
            // loaded while it was away did not.
            setCovered(true);
            lock(true);
            unlock();
          } else if (!lockedRef.current) {
            setCovered(false);
          }
        }),
      ).then((h) => {
        if (alive) handle = h;
        else removeQuietly(h);
      });
    }

    return () => {
      alive = false;
      window.removeEventListener(CHANGE_EVENT, onChange);
      removeQuietly(handle);
    };
  }, [unlock]);

  if (!covered) return null;
  return (
    <div
      className="fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-5 bg-[#0a0a0c] px-6 text-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${appName} is locked`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/luna-group-white.png" alt="Luna Group" className="w-36 max-w-full opacity-90" />
      {locked && (
        <>
          <p className="max-w-[30ch] text-[14px] text-[#a1a1a6]">
            {failed ? "Not unlocked. Try again, or use the phone's passcode." : `Unlock ${appName} with ${lockWord()}.`}
          </p>
          <button
            type="button"
            onClick={unlock}
            className="min-h-[44px] rounded-xl bg-[#c6f432] px-6 text-[15px] font-semibold text-[#0a0a0c]"
          >
            Unlock
          </button>
        </>
      )}
    </div>
  );
}

/** "unavailable" outside the app, or on a phone with no passcode to lock with. */
export type FaceIdStatus = "unavailable" | "on" | "off";

/** Whether this phone's Face ID lock is on, for the switch and the set-up popup. */
export async function faceIdStatus(): Promise<FaceIdStatus> {
  const { bio, prefs } = plugins();
  if (!prefs || !(await canLock(bio))) return "unavailable";
  return (await isOn(prefs)) ? "on" : "off";
}

/**
 * Turn the lock on or off for this phone. Asks for the face (or passcode)
 * either way: on, to prove it works before relying on it; off, because
 * otherwise anyone holding the phone could switch it off. Resolves to whether
 * it changed — false when cancelled, which changes nothing.
 */
export async function setFaceId(appName: string, on: boolean): Promise<boolean> {
  const { bio, prefs } = plugins();
  if (!prefs || !bio) return false;
  try {
    await bio.internalAuthenticate({
      reason: on ? `Turn on ${lockWord()} for ${appName}` : `Turn off ${lockWord()} for ${appName}`,
      cancelTitle: "Cancel",
      allowDeviceCredential: true,
    });
    // That was the face, so a lock just turned on has nothing left to ask
    // this visit: without this, the next screen to mount it would.
    markUnlocked();
    await prefs.set({ key: FACE_ID_KEY, value: on ? "on" : "off" });
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** "Face ID" on an iPhone, "fingerprint" on Android, for copy outside this file. */
export function faceIdWord(): string {
  return lockWord();
}

/**
 * The Settings switch. Renders only inside the app, and only on a phone that
 * can lock (has a passcode), so nobody is offered a switch that does nothing.
 */
export function FaceIdToggle({ appName }: { appName: string }) {
  const [state, setState] = useState<"hidden" | "on" | "off">("hidden");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    const read = () => {
      faceIdStatus()
        .then((s) => {
          if (alive) setState(s === "unavailable" ? "hidden" : s);
        })
        .catch(() => {});
    };
    read();
    // Turned on from the set-up popup while this screen was open.
    window.addEventListener(CHANGE_EVENT, read);
    return () => {
      alive = false;
      window.removeEventListener(CHANGE_EVENT, read);
    };
  }, []);

  if (state === "hidden") return null;

  const flip = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const next = state === "on" ? "off" : "on";
      if (await setFaceId(appName, next === "on")) setState(next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-5">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-[#f4f4f0]">Lock with {lockWord()}</div>
        <p className="mt-1 text-[13px] leading-relaxed text-[#a6a6b0]">
          This {deviceWord()} only. Asks when the app opens, or after two minutes away.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={state === "on"}
        onClick={flip}
        disabled={saving}
        // 44px to tap, the track inside it: a 28px switch is a fiddle with a thumb.
        className="-my-2 -mr-1 flex h-11 w-14 shrink-0 items-center justify-center rounded-full"
      >
        <span
          aria-hidden="true"
          className={`relative h-7 w-12 rounded-full transition-colors ${
            state === "on" ? "bg-[#c6f432]" : "bg-white/[0.12]"
          }`}
        >
          <span
            className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white transition-transform ${
              state === "on" ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </span>
        <span className="sr-only">Lock with {lockWord()}</span>
      </button>
    </div>
  );
}
