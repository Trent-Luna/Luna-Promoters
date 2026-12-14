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
 * Same component as Luna DJ, Atlas and Reservations (DJ-Rosters
 * src/components/BiometricLock.tsx); a fix found in one belongs in all.
 *
 * WHEN IT ASKS. When the app opens, and when it comes back after more than
 * GRACE_MS in the background, not every time someone flicks to Messages and
 * back. The screen is covered the moment the app is backgrounded, so the iOS
 * app switcher shows a blank card rather than the list.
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

export function BiometricLock({ appName }: { appName: string }) {
  // "covered" hides the screen; "locked" additionally means it will not
  // uncover without Face ID. Covered without locked = a short trip away.
  const [covered, setCovered] = useState(false);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const leftAt = useRef<number | null>(null);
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

    const refresh = async (lockNow: boolean) => {
      enabled.current = (await isOn(prefs)) && (await canLock(bio));
      if (alive && enabled.current && lockNow) {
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
          if (!isActive) {
            leftAt.current = Date.now();
            setCovered(true);
            return;
          }
          const away = leftAt.current ? Date.now() - leftAt.current : 0;
          leftAt.current = null;
          if (away > GRACE_MS) {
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
