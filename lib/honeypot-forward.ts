/**
 * Honeypot federation forwarder — fire-and-forget mirror of trap events
 * to the rootwatch endpoint
 * (`POST {base}/api/v1/external-honeypot/events`).
 *
 * Disabled unless the `HONEYPOT_FORWARD_URL` and `HONEYPOT_FORWARD_TOKEN`
 * worker bindings are set (vars/secrets — this repo is public, values
 * never live in-tree). The caller ships the promise via `ctx.waitUntil`:
 * no retries, an AbortSignal timeout, and every failure swallowed, so a
 * rootwatch outage can never break or delay the trap. The ANALYTICS_KV
 * store stays the source of truth; the raw observed IP goes out as-is —
 * rootwatch hashes it centrally.
 */

export interface HoneypotForwardEnv {
  HONEYPOT_FORWARD_URL?: string;
  HONEYPOT_FORWARD_TOKEN?: string;
  HONEYPOT_FORWARD_TIMEOUT_MS?: string;
}

const ENDPOINT_PATH = "/api/v1/external-honeypot/events";
const SOURCE_APP = "sckrilla";
const ACTIONS = new Set(["view", "login", "upload", "submit", "download", "bait", "scan"]);

export interface ForwardableEvent {
  path: string;
  action: string;
  status: number;
  body?: string | null;
  creds?: { username?: string; password?: string };
}

export function forwardEnabled(env: HoneypotForwardEnv): boolean {
  return Boolean(
    (env.HONEYPOT_FORWARD_URL ?? "").trim() && (env.HONEYPOT_FORWARD_TOKEN ?? "").trim(),
  );
}

export function buildForwardEvent(
  request: Request,
  surface: string,
  ev: ForwardableEvent,
): Record<string, unknown> {
  let pathname = "";
  let query = "";
  try {
    const u = new URL(request.url);
    pathname = u.pathname;
    query = u.search ? u.search.slice(1) : "";
  } catch {
    pathname = ev.path;
  }

  const headers: Record<string, string> = {};
  let hsize = 0;
  for (const [name, value] of request.headers) {
    if (Object.keys(headers).length >= 24 || hsize >= 4096) break;
    const v = value.slice(0, 512);
    headers[name] = v;
    hsize += name.length + v.length;
  }

  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "";

  const meta: Record<string, unknown> = {};
  if (ev.creds) meta.creds = ev.creds;

  const event: Record<string, unknown> = {
    sourceApp: SOURCE_APP,
    ip: ip || undefined,
    method: (request.method || "").slice(0, 16) || undefined,
    path: (pathname || ev.path || "").slice(0, 1024),
    query: query.slice(0, 2048) || undefined,
    ua: (request.headers.get("user-agent") ?? "").slice(0, 300) || undefined,
    surface: (surface || "").slice(0, 64) || undefined,
    action: ACTIONS.has(ev.action) ? ev.action : "scan",
    status: Number.isInteger(ev.status) && ev.status >= 100 && ev.status <= 599 ? ev.status : 500,
    body: ev.body ? ev.body.slice(0, 8192) : undefined,
    headers: Object.keys(headers).length ? headers : undefined,
    meta: Object.keys(meta).length ? meta : undefined,
    ts: Date.now(),
  };
  for (const k of Object.keys(event)) if (event[k] === undefined) delete event[k];
  return event;
}

/** POST one event to the federation endpoint. Await via ctx.waitUntil —
 * never throws, never blocks the trap response. */
export async function forwardHoneypotEvent(
  env: HoneypotForwardEnv,
  event: Record<string, unknown>,
): Promise<void> {
  try {
    const base = (env.HONEYPOT_FORWARD_URL ?? "").trim().replace(/\/+$/, "");
    const token = (env.HONEYPOT_FORWARD_TOKEN ?? "").trim();
    if (!base || !token) return;
    const ms = Number.parseInt(env.HONEYPOT_FORWARD_TIMEOUT_MS ?? "3000", 10);
    const timeoutMs = Number.isFinite(ms) && ms > 0 ? ms : 3000;
    await fetch(base + ENDPOINT_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    /* a rootwatch outage must never break or delay the trap */
  }
}
