import http2 from 'node:http2'
import { createSign } from 'node:crypto'

/**
 * Sending a notification to an iPhone, straight to Apple.
 *
 * PORTED FROM LUNA DJ AND RESERVATIONS (src/lib/push-apns.ts in each), not
 * rewritten: the JOSE signature, the cached provider token and what a 410
 * means each cost something to learn once.
 *
 * APNs is an HTTP/2 POST with a signed token; that is the whole protocol, and
 * it is below. No Firebase, no third party holding a copy of a notification
 * that names a guest.
 *
 * THE KEY IS NOT IN THIS FILE AND NEVER WILL BE. Apple's .p8 signing key can
 * notify every Luna app on every device and does not expire. Trent pastes it
 * into Vercel himself (APNS_PRIVATE_KEY). Nothing here reads it except at
 * send time and nothing logs it.
 *
 * A MISSING KEY IS NOT AN ERROR: until the four APNS_ values are set, every
 * send is a no-op that says so.
 */

export interface ApnsResult {
  sent: number;
  failed: number;
  /** Tokens Apple says are gone. The caller marks them dead. */
  dead: string[];
  skipped?: "no_keys";
}

export function apnsConfigured(): boolean {
  return Boolean(
    process.env.APNS_KEY_ID &&
      process.env.APNS_TEAM_ID &&
      process.env.APNS_BUNDLE_ID &&
      process.env.APNS_PRIVATE_KEY
  );
}

/**
 * Apple's provider token: an ES256 JWT, good for an hour.
 *
 * Cached, because Apple rejects a provider that mints a fresh token on every
 * push — "TooManyProviderTokenUpdates". Refreshed at fifty minutes, comfortably inside the
 * sixty Apple allows and outside the twenty they require between updates.
 */
let cachedToken: { jwt: string; madeAt: number } | null = null;
const TOKEN_LIFETIME_MS = 50 * 60 * 1000;

function providerToken(): string {
  const now = Date.now();
  if (cachedToken && now - cachedToken.madeAt < TOKEN_LIFETIME_MS) {
    return cachedToken.jwt;
  }

  const keyId = process.env.APNS_KEY_ID as string;
  const teamId = process.env.APNS_TEAM_ID as string;
  // Vercel's env editor turns real newlines into "\n", and a PEM without its
  // line breaks is not a PEM. Accept either, so a correct paste and a
  // convenient paste both work.
  const key = (process.env.APNS_PRIVATE_KEY as string).replace(/\\n/g, "\n");

  const header = { alg: "ES256", kid: keyId };
  const claims = { iss: teamId, iat: Math.floor(now / 1000) };
  const b64 = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64(header)}.${b64(claims)}`;

  const signer = createSign("SHA256");
  signer.update(unsigned);
  // APNs wants a JOSE signature (r||s), not the DER encoding Node produces by
  // default. Getting this wrong is a 403 with no explanation.
  const signature = signer.sign({ key, dsaEncoding: "ieee-p1363" }).toString("base64url");

  const jwt = `${unsigned}.${signature}`;
  cachedToken = { jwt, madeAt: now };
  return jwt;
}

export interface ApnsAlert {
  title: string;
  body: string;
  /** Where pressing it lands, read by the app's notification handler. */
  url: string;
  /** Notifications sharing a thread replace each other rather than stacking. */
  threadId?: string;
  /** The number on the app icon. Omit to leave it alone. */
  badge?: number;
  /** How long Apple keeps trying a phone that is off. Two hours unless said. */
  ttlSeconds?: number;
}

/**
 * Send one alert to a set of device tokens.
 *
 * Failures are counted, not thrown: one wiped phone must not stop a
 * promoter's other phone hearing that a guest is in.
 */
export async function sendApns(
  alert: ApnsAlert,
  tokens: string[]
): Promise<ApnsResult> {
  if (!apnsConfigured()) return { sent: 0, failed: 0, dead: [], skipped: "no_keys" };
  if (tokens.length === 0) return { sent: 0, failed: 0, dead: [] };

  const bundleId = process.env.APNS_BUNDLE_ID as string;
  // Apple runs two entirely separate networks and a token from one is
  // meaningless on the other. A TestFlight build talks to production; only a
  // build run from Xcode against a debug profile uses sandbox.
  const host =
    process.env.APNS_SANDBOX === "1"
      ? "https://api.sandbox.push.apple.com"
      : "https://api.push.apple.com";

  const payload = JSON.stringify({
    aps: {
      alert: { title: alert.title, body: alert.body },
      sound: "default",
      "thread-id": alert.threadId,
      ...(alert.badge != null ? { badge: alert.badge } : {}),
    },
    // Our own keys, read by the app when the notification is opened.
    url: alert.url,
  });

  const jwt = providerToken();
  const client = http2.connect(host);
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];

  try {
    await Promise.all(
      tokens.map(
        (token) =>
          new Promise<void>((resolve) => {
            const req = client.request({
              ":method": "POST",
              ":path": `/3/device/${token}`,
              authorization: `bearer ${jwt}`,
              "apns-topic": bundleId,
              "apns-push-type": "alert",
              // High, but not critical: this may wake a phone in a pocket. It
              // is never time-sensitive in Apple's sense, which would let it
              // through a Focus mode, because none of these is worth that.
              "apns-priority": "10",
              // Two hours unless said. "Sam is in" is news tonight and noise
              // tomorrow; an offer from Luna (offers.ts) asks for a day.
              "apns-expiration": String(Math.floor(Date.now() / 1000) + (alert.ttlSeconds ?? 60 * 60 * 2)),
              "content-type": "application/json",
              "content-length": Buffer.byteLength(payload),
            });

            let status = 0;
            let body = "";
            req.on("response", (headers) => {
              status = Number(headers[":status"] ?? 0);
            });
            req.setEncoding("utf8");
            req.on("data", (chunk) => {
              body += chunk;
            });
            req.on("end", () => {
              if (status === 200) {
                sent += 1;
              } else {
                failed += 1;
                // 410 is Apple saying this device is gone for good — the app
                // was deleted, or the token was reissued. Anything else may be
                // transient and the token is left alone.
                let reason = "";
                try {
                  reason = (JSON.parse(body) as { reason?: string }).reason ?? "";
                } catch {
                  /* Apple sometimes answers with nothing at all */
                }
                if (status === 410 || reason === "BadDeviceToken" || reason === "Unregistered") {
                  dead.push(token);
                } else {
                  console.error("[apns] send failed", status, reason);
                }
              }
              resolve();
            });
            req.on("error", (err) => {
              failed += 1;
              console.error("[apns] request error", err.message);
              resolve();
            });
            req.end(payload);
          })
      )
    );
  } finally {
    client.close();
  }

  return { sent, failed, dead };
}
