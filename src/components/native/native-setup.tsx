"use client";

import { useEffect, useId, useRef, useState } from "react";
import { deviceWord, faceIdStatus, faceIdWord, setFaceId, type FaceIdStatus } from "./BiometricLock";

/**
 * "SET UP THIS PHONE" — Trent, 27 Oct 2026: "can we setup a popup too for
 * turning on notifications and FaceID login for all of these".
 *
 * Inside the Luna Promoters app only, after sign-in, a sheet offers what this phone
 * has not been asked about yet: notifications (where the app sends any) and
 * the Face ID lock. Each has its own Turn on; "Not now" closes it.
 *
 * WHY A SHEET BEFORE APPLE'S PROMPT. iOS lets an app ask for notifications
 * once. Asked the moment the app first opens — which is what all three apps
 * used to do — it is spent on somebody who has not read a word about why, and
 * a "Don't Allow" then can only be undone in the phone's Settings. Here the
 * person reads one line first, and Apple's prompt appears only when they tap
 * Turn on.
 *
 * ONCE PER THING, PER PHONE. What has been offered is remembered in the app's
 * own storage (Capacitor Preferences), so the sheet never comes back for
 * something already offered, whatever was answered. If an app gains something
 * new to offer later (Luna Proof notifications, say), the sheet appears once
 * more, with only that. The switches on the Account page do the rest.
 *
 * NO IMPORT OF THE NATIVE PACKAGES, as BiometricLock and NativePushRegister:
 * the plugins are reached on window.Capacitor.Plugins, so a browser carries
 * none of this and renders nothing.
 *
 * Same logic as Luna DJ's, Atlas's and Reservations' copies (DJ-Rosters
 * src/components/native-setup.tsx); each wears its own app's colours. The
 * colours here are written out, not theme classes, because the sheet shows
 * over both of this site's looks (the promoter screens and the back end).
 */

type PermissionState = "prompt" | "prompt-with-rationale" | "granted" | "denied";
interface PushPermissions {
  checkPermissions(): Promise<{ receive: PermissionState }>;
  requestPermissions(): Promise<{ receive: PermissionState }>;
}
interface Prefs {
  get(o: { key: string }): Promise<{ value: string | null }>;
  set(o: { key: string; value: string }): Promise<void>;
}
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { PushNotifications?: PushPermissions; Preferences?: Prefs };
}

/** Told when the person allows notifications, so PushRegister (push-register.tsx) registers at once. */
export const PUSH_ALLOWED_EVENT = "luna-push-allowed";
const ASKED_KEY = "luna-setup-asked";

type Offer = "push" | "faceid";

function capacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? cap : null;
}

/**
 * The push plugin, on an iPhone only: Android push needs Firebase, which does
 * not exist yet (see push-register.tsx), so Android is never offered it.
 */
function pushPlugin(): PushPermissions | null {
  const cap = capacitor();
  if (!cap || cap.getPlatform?.() !== "ios") return null;
  return cap.Plugins?.PushNotifications ?? null;
}

/** "ask" = iOS has not asked yet; "off" = asked and refused (Settings only). */
export type PushStatus = "unavailable" | "ask" | "on" | "off";

export async function pushStatus(): Promise<PushStatus> {
  const push = pushPlugin();
  if (!push) return "unavailable";
  try {
    const { receive } = await push.checkPermissions();
    return receive === "granted" ? "on" : receive === "denied" ? "off" : "ask";
  } catch {
    return "unavailable";
  }
}

/** Shows Apple's prompt. On a yes, PushRegister hands the token over straight away. */
export async function allowPush(): Promise<PushStatus> {
  const push = pushPlugin();
  if (!push) return "unavailable";
  try {
    const { receive } = await push.requestPermissions();
    if (receive === "granted") {
      window.dispatchEvent(new Event(PUSH_ALLOWED_EVENT));
      return "on";
    }
    return receive === "denied" ? "off" : "ask";
  } catch {
    return "unavailable";
  }
}

async function readAsked(prefs: Prefs): Promise<Set<string>> {
  try {
    const { value } = await prefs.get({ key: ASKED_KEY });
    return new Set((value ?? "").split(",").filter(Boolean));
  } catch {
    // Unreadable storage: treat everything as asked rather than nag every launch.
    return new Set(["push", "faceid"]);
  }
}

const TURN_ON =
  "inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#c6f432]/50 px-4 text-[15px] font-semibold text-[#c6f432] hover:bg-[#c6f432]/10 disabled:opacity-60";

export function NativeSetupPrompt({
  appName,
  push,
  where,
  faceIdOnIpad = true,
}: {
  appName: string;
  /** What notifications from this app are for, in one line; null when it sends none. */
  push: string | null;
  /** Where the switches live afterwards: "under This phone". */
  where: string;
  /**
   * False where iPads are shared by the whole team (Reservations' host
   * stands): a lock there puts a passcode between the host and the door.
   */
  faceIdOnIpad?: boolean;
}) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [pushState, setPushState] = useState<PushStatus>("unavailable");
  const [faceState, setFaceState] = useState<FaceIdStatus>("unavailable");
  const [busy, setBusy] = useState<Offer | null>(null);
  const titleId = useId();
  const firstButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    // A moment after the screen settles, not on top of it as it loads.
    const timer = setTimeout(async () => {
      const prefs = capacitor()?.Plugins?.Preferences;
      if (!prefs) return;
      try {
        const [asked, p, f] = await Promise.all([
          readAsked(prefs),
          push ? pushStatus() : Promise.resolve<PushStatus>("unavailable"),
          faceIdStatus(),
        ]);
        const next: Offer[] = [];
        if (p === "ask" && !asked.has("push")) next.push("push");
        if (f === "off" && !asked.has("faceid") && (faceIdOnIpad || deviceWord() !== "iPad")) next.push("faceid");
        if (!alive || next.length === 0) return;
        setPushState(p);
        setFaceState(f);
        setOffers(next);
      } catch {
        /* nothing offered rather than a broken sheet */
      }
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [push, faceIdOnIpad]);

  useEffect(() => {
    if (offers.length > 0) firstButton.current?.focus();
  }, [offers.length]);

  if (offers.length === 0) return null;

  const close = async () => {
    const shown = offers;
    setOffers([]);
    const prefs = capacitor()?.Plugins?.Preferences;
    if (!prefs) return;
    const asked = await readAsked(prefs);
    for (const o of shown) asked.add(o);
    await prefs.set({ key: ASKED_KEY, value: Array.from(asked).join(",") }).catch(() => {});
  };

  const turnOnPush = async () => {
    if (busy) return;
    setBusy("push");
    try {
      setPushState(await allowPush());
    } finally {
      setBusy(null);
    }
  };

  const turnOnFaceId = async () => {
    if (busy) return;
    setBusy("faceid");
    try {
      if (await setFaceId(appName, true)) setFaceState("on");
    } finally {
      setBusy(null);
    }
  };

  const anyOn = pushState === "on" || faceState === "on";
  const word = faceIdWord();
  const device = deviceWord();

  return (
    <div className="fixed inset-0 z-[900] flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="absolute inset-0 bg-black/70" aria-hidden="true" />
      <div className="relative w-full max-w-md rounded-t-[20px] border-t border-white/10 bg-[#0a0a0c] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-[#f4f4f0] md:rounded-[20px] md:border md:pb-5">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 md:hidden" aria-hidden="true" />
        <h2 id={titleId} className="text-[20px] font-bold leading-tight tracking-[-0.01em] text-[#f4f4f0]">
          Set up {appName} on this {device}
        </h2>

        <ul className="mt-4 flex flex-col gap-3">
          {offers.includes("push") && push && (
            <SetupRow
              title="Notifications"
              body={push}
              status={pushState === "on" ? "on" : pushState === "off" ? "off" : null}
              offNote={`Turned off. To turn them on later: Settings → ${appName} → Notifications.`}
            >
              <button ref={offers[0] === "push" ? firstButton : undefined} type="button" onClick={turnOnPush} disabled={busy !== null} className={TURN_ON}>
                {busy === "push" ? "Asking…" : "Turn on"}
              </button>
            </SetupRow>
          )}
          {offers.includes("faceid") && (
            <SetupRow
              title={word === "passcode" ? "Passcode lock" : word}
              body={`Unlock ${appName} with ${word === "passcode" ? "your passcode" : word} when you come back to it, so ${
                device === "iPad" ? "an iPad" : "a phone"
              } left lying around shows nothing.${device === "iPad" ? " Leave it off if the whole team shares this iPad." : ""}`}
              status={faceState === "on" ? "on" : null}
              offNote=""
            >
              <button ref={offers[0] === "faceid" ? firstButton : undefined} type="button" onClick={turnOnFaceId} disabled={busy !== null} className={TURN_ON}>
                {busy === "faceid" ? "Checking…" : "Turn on"}
              </button>
            </SetupRow>
          )}
        </ul>

        <div className="mt-5 flex items-center justify-between gap-4">
          <p className="text-[13px] leading-snug text-[#a6a6b0]">You can change these any time {where}.</p>
          <button
            type="button"
            onClick={() => void close()}
            disabled={busy !== null}
            className="min-h-[44px] shrink-0 rounded-xl border border-white/15 px-5 text-[15px] font-semibold text-[#f4f4f0] hover:bg-white/[0.04] disabled:opacity-60"
          >
            {anyOn ? "Done" : "Not now"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SetupRow({
  title,
  body,
  status,
  offNote,
  children,
}: {
  title: string;
  body: string;
  status: "on" | "off" | null;
  offNote: string;
  children: React.ReactNode;
}) {
  return (
    <li className="rounded-2xl border border-white/10 bg-[#141418] px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[16px] font-semibold text-[#f4f4f0]">{title}</p>
          <p className="mt-0.5 text-[14px] leading-relaxed text-[#c9c9cf]">{body}</p>
        </div>
        <div className="shrink-0 pt-0.5">
          {status === "on" ? (
            <p className="flex min-h-[44px] items-center text-[15px] font-semibold text-[#c6f432]">On</p>
          ) : status === "off" ? (
            <p className="flex min-h-[44px] items-center text-[15px] font-semibold text-[#a6a6b0]">Off</p>
          ) : (
            children
          )}
        </div>
      </div>
      {status === "off" && offNote && <p className="mt-2 text-[13px] leading-relaxed text-[#a6a6b0]">{offNote}</p>}
    </li>
  );
}

/**
 * The notifications line in an app's settings, inside the iPhone app only.
 * iOS asks once, so this can only offer Turn on while it has not asked yet;
 * after that it says where the phone's own switch is. Re-reads when the app
 * comes back, in case it was changed in Settings meanwhile.
 */
export function PushSetting({ appName, reason }: { appName: string; reason: string }) {
  const [state, setState] = useState<PushStatus>("unavailable");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const read = () => {
      pushStatus()
        .then((s) => {
          if (alive) setState(s);
        })
        .catch(() => {});
    };
    read();
    const onVisible = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(PUSH_ALLOWED_EVENT, read);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(PUSH_ALLOWED_EVENT, read);
    };
  }, []);

  if (state === "unavailable") return null;

  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setState(await allowPush());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-5">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-[#f4f4f0]">Notifications</div>
        <p className="mt-1 text-[13px] leading-relaxed text-[#a6a6b0]">
          {state === "on"
            ? `On for this ${deviceWord()}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)} To turn them off: Settings → ${appName} → Notifications.`
            : state === "off"
              ? `Off for this ${deviceWord()}. To turn them on: Settings → ${appName} → Notifications.`
              : reason}
        </p>
      </div>
      {state === "ask" ? (
        <button type="button" onClick={turnOn} disabled={busy} className={`${TURN_ON} shrink-0 text-[14px]`}>
          {busy ? "Asking…" : "Turn on"}
        </button>
      ) : (
        <span className={`shrink-0 text-[14px] font-semibold ${state === "on" ? "text-[#c6f432]" : "text-[#a6a6b0]"}`}>
          {state === "on" ? "On" : "Off"}
        </span>
      )}
    </div>
  );
}
