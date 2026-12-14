"use client";

import { useEffect } from "react";
import { PUSH_ALLOWED_EVENT } from "./native-setup";

/**
 * Handing this phone's address to the promoter site (the Luna Promoters
 * iPhone app). Ported from Luna DJ (DJ-Rosters src/app/dj/push-register.tsx).
 *
 * WHY THERE IS NO IMPORT OF @capacitor/push-notifications HERE. Capacitor
 * exposes its plugins on `window.Capacitor.Plugins` at runtime inside the
 * native shell. Reaching them that way means the WEB build has no knowledge of
 * the plugin at all — nothing to resolve, nothing bundled, no native package
 * shipped to a browser that could never use it. An import would have put a
 * native-only dependency in the path of promoter.lunagroup.com.au, the site
 * every promoter and every door uses today.
 *
 * So on the web this component mounts, finds no Capacitor, and does nothing.
 * That is the common case and it must stay free.
 *
 * WHY IT RE-REGISTERS EVERY LAUNCH. iOS reissues a device token after a
 * restore, a reinstall, or occasionally for its own reasons, and tells nobody.
 * A token registered once at install quietly goes stale and the promoter
 * stops getting notifications without ever seeing anything change. Registering on
 * every launch is one upsert keyed on the endpoint, so it costs a row write and
 * buys a token that is always current.
 *
 * WHY IT NEVER ASKS ON ITS OWN. iOS gives an app one go at the notifications
 * prompt. Spent the moment the app opens, it goes on someone who has not read
 * a word about why, and a "Don't Allow" can then only be undone in Settings.
 * So the asking is the "Set up this phone" sheet and the switch on the
 * Account page (native-setup.tsx), after one line on what the notifications
 * are for; this registers a phone that has said yes, on every launch and the
 * moment the yes arrives.
 *
 * addListener IS NOT A PROMISE inside the app (Capacitor 7's bare bridge
 * returns the handle itself; see BiometricLock). `await` takes either shape,
 * and removal never assumes remove() returns a Promise.
 */

type PermissionState = "prompt" | "prompt-with-rationale" | "granted" | "denied";

type Remover = { remove: () => unknown };

interface PushPlugin {
  checkPermissions(): Promise<{ receive: PermissionState }>;
  register(): Promise<void>;
  addListener(event: "registration", fn: (token: { value: string }) => void): Remover | Promise<Remover>;
  addListener(event: "registrationError", fn: (err: unknown) => void): Remover | Promise<Remover>;
  addListener(
    event: "pushNotificationActionPerformed",
    fn: (action: { notification?: { data?: { url?: unknown } } }) => void,
  ): Remover | Promise<Remover>;
}

/**
 * Where a pressed notification lands: only ever a path on this site. Anything
 * else in the payload is ignored and the app simply opens where it was.
 */
export function pathFromNotification(url: unknown): string | null {
  if (typeof url !== "string") return null;
  if (!url.startsWith("/") || url.startsWith("//") || url.includes("\\")) return null;
  return url;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: { PushNotifications?: PushPlugin };
}

const TOKEN_KEY = "luna-push-token";

function rememberToken(token: string) {
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* private mode: sign-out simply leaves the row for the next sign-in to move */
  }
}

/**
 * On sign-out: stop notifying this phone for the promoter who is leaving it.
 * Does nothing in a browser or on a phone that never registered, and gives up
 * after two seconds so signing out never hangs on it.
 */
export async function forgetThisPhone(): Promise<void> {
  let token: string | null = null;
  try {
    token = window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return;
  }
  if (!token) return;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2000);
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: token }),
      signal: ctl.signal,
    }).catch(() => {});
    clearTimeout(timer);
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* signing out matters more */
  }
}

export function PushRegister() {
  useEffect(() => {
    let cancelled = false;
    const removers: Array<() => unknown> = [];

    (async () => {
      const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
      if (!cap?.isNativePlatform?.()) return; // the browser, which is fine
      const push = cap.Plugins?.PushNotifications;
      if (!push) return;

      // Android push needs Firebase (google-services.json) and an FCM sender,
      // neither of which exists yet. Registering without them throws inside
      // the plugin, so the Android app simply has no push for now.
      if (cap.getPlatform?.() !== "ios") return;
      const platform = "ios";

      /** Hand the token over. Once per launch, whenever the yes arrives. */
      let registering = false;
      const registerIfAllowed = async () => {
        const perm = await push.checkPermissions();
        if (perm.receive !== "granted" || cancelled || registering) return;
        registering = true;

        const onToken = await push.addListener("registration", (token) => {
          if (cancelled || !token?.value) return;
          // Fire and forget: a failed registration must not interrupt a
          // promoter opening their night. The next launch tries again.
          rememberToken(token.value);
          void fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: token.value, platform }),
          }).catch(() => {});
        });
        removers.push(onToken.remove);

        const onError = await push.addListener("registrationError", (err) => {
          // Worth a console line: this is exactly the failure that used to be
          // invisible when the aps-environment entitlement was missing.
          console.error("[push] APNs registration failed", err);
        });
        removers.push(onError.remove);

        await push.register();
      };

      // Pressing a notification opens the screen it is about. Registered
      // whether or not this launch has permission yet; never allowed to throw.
      try {
        const onOpen = await push.addListener("pushNotificationActionPerformed", (action) => {
          const path = pathFromNotification(action?.notification?.data?.url);
          if (path && !cancelled) window.location.assign(path);
        });
        if (onOpen?.remove) removers.push(onOpen.remove);
      } catch {
        /* the notification still opens the app, on whatever screen it was on */
      }

      try {
        // Allowed later, from the set-up sheet or the Account page.
        const onAllowed = () => {
          registerIfAllowed().catch((err) => console.error("[push] could not register this device", err));
        };
        window.addEventListener(PUSH_ALLOWED_EVENT, onAllowed);
        removers.push(() => window.removeEventListener(PUSH_ALLOWED_EVENT, onAllowed));

        await registerIfAllowed();
      } catch (err) {
        console.error("[push] could not register this device", err);
      }
    })();

    return () => {
      cancelled = true;
      // remove() is async from the bridge, but a sync one must not throw here either.
      for (const remove of removers) void Promise.resolve().then(remove).catch(() => {});
    };
  }, []);

  return null;
}
