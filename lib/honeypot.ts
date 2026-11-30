/**
 * Honeypot trap — fake vulnerable surfaces for unauthenticated probes,
 * everything they do recorded to the ANALYTICS_KV rollup namespace.
 *
 * Conceptual port of rootwatch's server/routes/honeypot.ts (Express) to
 * the Workers runtime: the trap lives in worker/entry.ts and claims only
 * explicit trap paths BEFORE vinext.fetch sees the request.
 *
 * HARD invariants:
 *  - Only paths in matchHoneypotPath below are claimed — no prefix
 *    wildcards that could shadow a real route added later (/admin is a
 *    real page here; /admin/config is bait).
 *  - Nothing here executes, reads real data, or authenticates for real.
 *    "Log in" always succeeds; posted creds are recorded, never reflected.
 *  - Fail-safe: a trap error falls through to the real app (which 404s
 *    these paths anyway) — the trap must never 500 the site.
 */

import {
  adminLoginPage,
  backupSqlFile,
  envFile,
  errorLogFile,
  gitConfigFile,
  npmrcFile,
  phpinfoPage,
  pipConfFile,
  pluginEndpointJson,
  pluginReadme,
  secrets403Page,
  themeStyle,
  wpAdminPage,
  wpConfigSource,
  wpJsonUsers,
  wpLicenseTxt,
  wpLoginPage,
  wpReadmeHtml,
  xmlrpcResponse,
} from "./honeypot-pages";
import {
  buildForwardEvent,
  forwardHoneypotEvent,
  type HoneypotForwardEnv,
} from "./honeypot-forward";

type SurfaceKind =
  | "env"
  | "phpinfo"
  | "git"
  | "error_log"
  | "wp_config_src"
  | "secrets_403"
  | "npmrc"
  | "pipconf"
  | "backup_sql";

export type HoneypotSurface = "secrets" | "wordpress" | "admin";

export interface TrapMatch {
  surface: HoneypotSurface;
  kind?: SurfaceKind;
}

function safeDecode(p: string): string {
  try {
    return decodeURIComponent(p);
  } catch {
    return p;
  }
}

/**
 * Path → trap surface, or null to let the request fall through to the
 * real app. Checks the raw path AND up to two percent-decoded forms —
 * scanners request /%252eenv-style double-encoded paths specifically to
 * bypass single-decode blocklists.
 */
export function matchHoneypotPath(rawPath: string): TrapMatch | null {
  const candidates = [rawPath];
  let cur = rawPath;
  for (let i = 0; i < 2; i++) {
    const next = safeDecode(cur);
    if (next === cur) break;
    candidates.push(next);
    cur = next;
  }
  for (const path of candidates) {
    const m = matchDecoded(path);
    if (m) return m;
  }
  return null;
}

function matchDecoded(path: string): TrapMatch | null {
  // Collapse leading slashes — /%2f%2eenv decodes to //.env.
  const p = path.replace(/^\/+/, "/").toLowerCase();

  // Never claim anything under the real API surface.
  if (p === "/api" || p.startsWith("/api/")) return null;

  // --- secrets / files (bait content, no login flow) ---
  if (/^\/\.env(\.|~|$)/.test(p)) return { surface: "secrets", kind: "env" };
  if (p === "/.env" || p === "/env" || p === "/_environment")
    return { surface: "secrets", kind: "env" };
  if (/^\/[\w.-]+\.env$/.test(p) || p === "/env.bak" || p === "/env.old")
    return { surface: "secrets", kind: "env" };
  if (p === "/.git/config") return { surface: "secrets", kind: "git" };
  if (p === "/.git/head") return { surface: "secrets", kind: "git" };
  if (/phpinfo/.test(p) || p.startsWith("/_profiler"))
    return { surface: "secrets", kind: "phpinfo" };
  if (p === "/error_log" || p === "/error.log" || p.endsWith("/error_log"))
    return { surface: "secrets", kind: "error_log" };
  // wp-config.php itself executes (blank via the wp-*.php rule); only
  // leaked backup/source variants serve source.
  if (/^\/wp-config\.(txt|php\.(bak|old|save|orig|swp)|php~|zip|tar|gz)/.test(p))
    return { surface: "secrets", kind: "wp_config_src" };
  if (p === "/wp-config-sample.php")
    return { surface: "secrets", kind: "wp_config_src" };
  if (p === "/.npmrc") return { surface: "secrets", kind: "npmrc" };
  if (p === "/pip.conf" || p === "/.pypirc")
    return { surface: "secrets", kind: "pipconf" };
  if (/^\/(backup|dump|db|database)[-_\w]*\.sql(\.gz)?$/.test(p))
    return { surface: "secrets", kind: "backup_sql" };
  if (
    /^\/(backup|dump|db_backup|database|credentials|secrets|server-status|server-info|info|shell|console_jmx|\.ds_store|id_rsa|\.ssh|\.aws|\.docker|_ignition|_debugbar|telescope|horizon|vendor\/|service-account\.json|service_account\.json|serviceaccountkey\.json|firebase-adminsdk\.json|firebase-service-account\.json|\.firebaserc|key\.json|key\.pem|server\.key|\.gcloud\/|\.claude|\.cursor|\.codex\/|\.gemini\/|\.windsurfrules|\.continue\/|\.amp\/|mcp\.json|\.anthropic\/|\.config\/openai|\.circleci\/|\.travis\.yml|\.drone\.yml|bitbucket-pipelines\.yml|azure-pipelines\.yml|buildspec\.yml|buildspec\.yaml|jenkinsfile|terraform\.tfstate|\.netlify\/|netlify\.toml|vercel\.json|\.vercel\/|fly\.toml|railway\.toml|serverless\.yml|elmah\.axd|trace\.axd|v1\/secret\/data|nacos\/|litellm\/|flowise\/)/.test(
      p,
    )
  )
    return { surface: "secrets", kind: "secrets_403" };

  // --- wordpress ---
  if (p === "/xmlrpc.php" || /^\/[\w-]+\/xmlrpc\.php$/.test(p))
    return { surface: "wordpress" };
  // Subdirectory WP installs — scanners probe /blog/, /site/, /new/… prefixes.
  if (
    /^\/(blog|site|web|new|old|test|wp|cms|demo|shop)\/(wp-(login|admin|content|includes|json)|xmlrpc\.php|wp-[a-z-]+\.php|readme\.html|license\.txt)/.test(
      p,
    )
  )
    return { surface: "wordpress" };
  if (p === "/wp-login.php" || p === "/wp-login" || p.startsWith("/wordpress/wp-login"))
    return { surface: "wordpress" };
  if (p === "/wp-admin" || p.startsWith("/wp-admin/") || p.startsWith("/wordpress/wp-admin"))
    return { surface: "wordpress" };
  if (p.startsWith("/wp-json") || p.startsWith("/wordpress/wp-json"))
    return { surface: "wordpress" };
  if (
    p.startsWith("/wp-content") ||
    p.startsWith("/wp-includes") ||
    /^\/wp-[a-z-]+\.php/.test(p) ||
    p === "/readme.html" ||
    p === "/license.txt" ||
    p.startsWith("/wordpress/")
  )
    return { surface: "wordpress" };

  // --- phpMyAdmin → folded into generic admin login theatre ---
  if (
    p === "/phpmyadmin" ||
    p.startsWith("/phpmyadmin/") ||
    p.startsWith("/pma") ||
    p.startsWith("/myadmin") ||
    p.startsWith("/adminer") ||
    p.startsWith("/dbadmin") ||
    p.startsWith("/sqladmin") ||
    p.startsWith("/websql")
  )
    return { surface: "admin" };

  // --- generic admin console ---
  // NOTE: /admin itself is a real page on this site — only named probe
  // paths below are claimed, never the bare path or a prefix wildcard.
  if (
    p === "/administrator" ||
    p.startsWith("/administrator/") ||
    p === "/admin/config" ||
    p === "/admin/setup" ||
    p === "/admin/login" ||
    p === "/debug" ||
    p === "/uploads" ||
    p.startsWith("/uploads/") ||
    p.startsWith("/manager/") ||
    p.startsWith("/boaform") ||
    p.startsWith("/cgi-bin/") ||
    p.startsWith("/vendor/phpunit") ||
    p === "/jmx-console" ||
    p.startsWith("/jmx-console/") ||
    p === "/hudson" ||
    p.startsWith("/hudson/") ||
    p === "/console" ||
    p.startsWith("/dana-") ||
    p === "/hnap1" ||
    p === "/login.cgi" ||
    p.startsWith("/owa/") ||
    p.startsWith("/ecp/") ||
    p.startsWith("/remote/") ||
    p.startsWith("/global-protect/") ||
    p.startsWith("/vpn") ||
    p.startsWith("/sslvpn") ||
    p.startsWith("/grafana") ||
    p.startsWith("/prometheus") ||
    p.startsWith("/kibana") ||
    p.startsWith("/zabbix") ||
    p.startsWith("/nagios") ||
    p.startsWith("/jenkins") ||
    p.startsWith("/docker/") ||
    p.startsWith("/portainer") ||
    /\/(install|setup)\.php$/.test(p)
  )
    return { surface: "admin" };

  return null;
}

/* ------------------------------------------------------------------ */
/* capture — bounded event records into ANALYTICS_KV                    */
/* ------------------------------------------------------------------ */

export interface HoneypotKv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

const EVENT_TTL_S = 60 * 60 * 24 * 14; // two weeks of probe history
const BODY_SAMPLE_MAX = 1500;
const BODY_READ_MAX = 64 * 1024; // don't materialize bigger bodies at all
const MAX_EVENTS_PER_IP_DAY = 200; // KV-write bound — a flood can't burn quota

function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function rand(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Headers worth keeping — never cookies or auth material. */
const CAPTURE_HEADERS = [
  "user-agent",
  "referer",
  "content-type",
  "accept",
  "accept-language",
  "x-forwarded-for",
  "via",
];

export interface HoneypotEvent {
  ts: string;
  ip: string;
  country: string;
  method: string;
  path: string;
  surface: HoneypotSurface;
  action: "view" | "login" | "submit" | "scan" | "bait";
  status: number;
  ua: string;
  referer: string;
  headers: Record<string, string>;
  /** posted creds/fields — recorded for the admin view, never reflected */
  body: string | null;
  creds?: { username?: string; password?: string };
}

/**
 * Write one trap event. Fire-and-forget via ctx.waitUntil at the call
 * site — failures are logged, never thrown, and never delay the trap
 * response. A per-IP-per-day cap keeps an endless flood from turning
 * into a KV bill; the trap itself answers regardless.
 */
export async function recordHoneypotHit(
  kv: HoneypotKv | undefined,
  request: Request,
  ev: Omit<HoneypotEvent, "ts" | "ip" | "country" | "ua" | "referer" | "headers">,
): Promise<void> {
  if (!kv) return;
  try {
    const ua = (request.headers.get("user-agent") ?? "").slice(0, 200);
    const referer = (request.headers.get("referer") ?? "").slice(0, 200);
    const cf = (request as unknown as { cf?: { country?: string } }).cf ?? {};
    const ip =
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "";

    const day = new Date().toISOString().slice(0, 10);
    const cntKey = `hp:cnt:${day}:${fnv(`${ip}|${ua}`)}`;
    const seen = Number(await kv.get(cntKey)) || 0;
    if (seen >= MAX_EVENTS_PER_IP_DAY) return;
    await kv.put(cntKey, String(seen + 1), { expirationTtl: 60 * 60 * 48 });

    const headers: Record<string, string> = {};
    for (const h of CAPTURE_HEADERS) {
      const v = request.headers.get(h);
      if (v) headers[h] = v.slice(0, 200);
    }

    const event: HoneypotEvent = {
      ts: new Date().toISOString(),
      ip: ip.slice(0, 60),
      country: cf.country ?? "??",
      ua,
      referer,
      headers,
      ...ev,
      path: ev.path.slice(0, 200),
      body: ev.body ? ev.body.slice(0, BODY_SAMPLE_MAX) : null,
    };
    await kv.put(`hp:evt:${event.ts}:${rand()}`, JSON.stringify(event), {
      expirationTtl: EVENT_TTL_S,
    });
  } catch {
    /* the trap must never break on a recording failure */
  }
}

/* ------------------------------------------------------------------ */
/* response helpers                                                     */
/* ------------------------------------------------------------------ */

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "x-powered-by": "PHP/8.2.15",
      "cache-control": "no-store",
    },
  });
}

function text(body: string, status = 200, type = "text/plain"): Response {
  return new Response(body, {
    status,
    headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" },
  });
}

/** Restrict post-login redirects to same-origin paths — no open redirects. */
function safeRedirectTarget(raw: string | null, fallback: string): string {
  const s = raw ?? "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  return fallback;
}

async function formBody(
  request: Request,
): Promise<{ fields: Record<string, string>; raw: string | null }> {
  try {
    const len = Number(request.headers.get("content-length") ?? "0");
    if (len > BODY_READ_MAX) return { fields: {}, raw: null };
    const raw = await request.text();
    const ct = request.headers.get("content-type") ?? "";
    if (ct.includes("application/x-www-form-urlencoded")) {
      const fields: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(raw)) fields[k] = v;
      return { fields, raw };
    }
    return { fields: {}, raw };
  } catch {
    return { fields: {}, raw: null };
  }
}

/* ------------------------------------------------------------------ */
/* dispatch                                                             */
/* ------------------------------------------------------------------ */

type WpClass = "xmlrpc" | "wp-json" | "wp-login" | "wp-admin" | "generic";

function wpPathClass(path: string): WpClass {
  if (/(^|\/)xmlrpc\.php$/.test(path)) return "xmlrpc";
  if (/(^|\/)wp-json(\/|$)/.test(path)) return "wp-json";
  if (/(^|\/)wp-login(\.php)?$/.test(path)) return "wp-login";
  if (/(^|\/)wp-admin(\/|$)/.test(path)) return "wp-admin";
  return "generic";
}

function isAuthedSession(request: Request): boolean {
  return (request.headers.get("cookie") ?? "").includes("hp_auth=1");
}

export interface HoneypotEnv extends HoneypotForwardEnv {
  ANALYTICS_KV?: HoneypotKv;
}

/**
 * Serve one trap request end-to-end: fake response now, bounded capture
 * queued via ctx.waitUntil. Callers wrap this in try/catch — on any
 * internal error the request falls through to the real app, never a 500.
 */
export async function handleHoneypot(
  request: Request,
  env: HoneypotEnv,
  ctx: ExecutionContext,
  match: TrapMatch,
): Promise<Response> {
  const url = new URL(request.url);
  const path = safeDecode(url.pathname);
  const kv = env.ANALYTICS_KV;
  const record: RecordFn = (ev) => {
    ctx.waitUntil(
      recordHoneypotHit(kv, request, {
        method: request.method,
        surface: match.surface,
        ...ev,
        body: ev.body ?? null,
      }),
    );
    // Fire-and-forget mirror to the rootwatch federation endpoint —
    // ctx.waitUntil, own timeout, errors swallowed inside; a rootwatch
    // outage can never break or delay the trap. No-op unless the
    // HONEYPOT_FORWARD_* bindings are set.
    ctx.waitUntil(
      forwardHoneypotEvent(env, buildForwardEvent(request, match.surface, ev)),
    );
  };

  switch (match.surface) {
    case "secrets":
      return handleSecrets(request, match.kind ?? "secrets_403", path, record);
    case "wordpress":
      return handleWordpress(request, path, record, url);
    case "admin":
      return handleAdmin(request, path, record);
  }
}

type RecordFn = (ev: {
  path: string;
  action: HoneypotEvent["action"];
  status: number;
  body?: string | null;
  creds?: HoneypotEvent["creds"];
}) => void;

async function handleSecrets(
  _request: Request,
  kind: SurfaceKind,
  path: string,
  record: RecordFn,
): Promise<Response> {
  record({ path, action: "bait", status: kind === "secrets_403" ? 403 : 200 });
  switch (kind) {
    case "env":
      return text(envFile());
    case "npmrc":
      return text(npmrcFile());
    case "pipconf":
      return text(pipConfFile());
    case "backup_sql":
      return new Response(backupSqlFile(), {
        status: 200,
        headers: {
          "content-type": "application/sql",
          "content-disposition": 'attachment; filename="backup.sql"',
          "cache-control": "no-store",
        },
      });
    case "git":
      return text(
        path.endsWith("/head") || path.endsWith("/HEAD")
          ? "ref: refs/heads/main\n"
          : gitConfigFile(),
      );
    case "phpinfo":
      return html(phpinfoPage());
    case "error_log":
      return text(errorLogFile());
    case "wp_config_src":
      return text(wpConfigSource());
    case "secrets_403":
      return html(secrets403Page(), 403);
  }
}

async function handleWordpress(
  request: Request,
  path: string,
  record: RecordFn,
  url: URL,
): Promise<Response> {
  const cls = wpPathClass(path);

  if (cls === "xmlrpc") {
    const { raw } = await formBody(request);
    record({ path, action: "submit", status: 200, body: raw });
    return text(xmlrpcResponse(), 200, "application/xml");
  }

  if (cls === "wp-json") {
    record({ path, action: "view", status: 200 });
    if (path.includes("/wp/v2/users")) {
      return text(wpJsonUsers(), 200, "application/json");
    }
    return text(
      JSON.stringify({
        name: "Sckrilla",
        description: "Just another WordPress site",
        url: "https://sckrilla.com",
        gmt_offset: "0",
      }),
      200,
      "application/json",
    );
  }

  if (cls === "wp-login") {
    if (request.method === "GET" || request.method === "HEAD") {
      record({ path, action: "view", status: 200 });
      return new Response(wpLoginPage(), {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "x-powered-by": "PHP/8.2.15",
          "cache-control": "no-store",
          "set-cookie": "wordpress_test_cookie=WP%20Cookie%20check; path=/",
        },
      });
    }
    const { fields, raw } = await formBody(request);
    // "Log in" always succeeds — creds recorded, never reflected.
    record({
      path,
      action: "login",
      status: 302,
      body: raw,
      creds: {
        username: fields.log?.slice(0, 120),
        password: fields.pwd?.slice(0, 120),
      },
    });
    return new Response(null, {
      status: 302,
      headers: {
        location: safeRedirectTarget(
          fields.redirect_to ?? url.searchParams.get("redirect_to"),
          "/wp-admin/",
        ),
        "x-powered-by": "PHP/8.2.15",
        "set-cookie": "hp_auth=1; Path=/; HttpOnly; SameSite=Lax",
        "cache-control": "no-store",
      },
    });
  }

  // admin-ajax.php is THE auth-bypass surface — real WP exposes it
  // unauthenticated; unknown actions die with `0` exactly like core.
  if (/admin-ajax\.php$/.test(path)) {
    const { fields, raw } = await formBody(request);
    const action = fields.action ?? url.searchParams.get("action") ?? "";
    record({ path, action: "submit", status: 200, body: raw });
    if (action === "heartbeat") {
      return text(JSON.stringify({ success: true, "wp-auth-check": true }), 200, "application/json");
    }
    return text("0");
  }

  if (cls === "wp-admin") {
    // Real WordPress redirects unauthenticated /wp-admin to wp-login.php.
    if (!isAuthedSession(request)) {
      record({ path, action: "scan", status: 302 });
      return new Response(null, {
        status: 302,
        headers: {
          location:
            "/wp-login.php?redirect_to=" + encodeURIComponent(path || "/wp-admin/"),
          "x-powered-by": "PHP/8.2.15",
          "cache-control": "no-store",
        },
      });
    }
    if (request.method === "POST") {
      const { raw } = await formBody(request);
      record({ path, action: "submit", status: 302, body: raw });
      let back = "/wp-admin/";
      const ref = request.headers.get("referer");
      try {
        if (ref) back = new URL(ref, "http://x").pathname;
      } catch {
        /* malformed referer — keep the wp-admin fallback */
      }
      return new Response(null, {
        status: 302,
        headers: {
          location: safeRedirectTarget(back, "/wp-admin/"),
          "x-powered-by": "PHP/8.2.15",
          "cache-control": "no-store",
        },
      });
    }
    record({ path, action: "view", status: 200 });
    return html(wpAdminPage());
  }

  // Fingerprint bait before the bare 404 — readme/license/style.css/.php
  // endpoints keep an exploit scanner engaged; a 404 says "nothing here".
  if (/(^|\/)readme\.html$/.test(path)) {
    record({ path, action: "bait", status: 200 });
    return html(wpReadmeHtml());
  }
  if (/(^|\/)license\.txt$/.test(path)) {
    record({ path, action: "bait", status: 200 });
    return text(wpLicenseTxt());
  }
  const fp = path.match(
    /(?:^|\/)wp-content\/(plugins|themes)\/([\w][\w.-]{0,80})\/([\w.~\/-]{1,200})$/,
  );
  if (fp) {
    const [, kind, slug, tail] = fp;
    const base = (tail.split("/").pop() ?? tail).toLowerCase();
    if (kind === "plugins" && /^(readme|changelog)\.(txt|md)$/.test(base)) {
      record({ path, action: "bait", status: 200 });
      return text(pluginReadme(slug));
    }
    if (kind === "themes" && base === "style.css") {
      record({ path, action: "bait", status: 200 });
      return text(themeStyle(slug), 200, "text/css");
    }
    if (/\.php$/.test(base)) {
      record({ path, action: "bait", status: 200 });
      return text(pluginEndpointJson(slug), 200, "application/json");
    }
  }

  // wp-content / wp-includes / misc wp-*.php — plausible bare 404, recorded.
  record({ path, action: "scan", status: 404 });
  return text("Not Found\n", 404);
}

async function handleAdmin(
  request: Request,
  path: string,
  record: RecordFn,
): Promise<Response> {
  if (request.method === "POST") {
    const { fields, raw } = await formBody(request);
    record({
      path,
      action: "login",
      status: 200,
      body: raw,
      creds: {
        username: (fields.username ?? fields.user)?.slice(0, 120),
        password: (fields.password ?? fields.pass)?.slice(0, 120),
      },
    });
    // login "succeeds" into another login page — the theatre never ends
    return html(adminLoginPage());
  }
  record({ path, action: "view", status: 200 });
  const isPma = /phpmyadmin|pma|myadmin|adminer|dbadmin|sqladmin|websql/.test(path);
  return html(adminLoginPage(isPma ? "phpMyAdmin" : "Administration Login"));
}
