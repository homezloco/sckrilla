import vinext from "vinext/server/fetch-handler";
import { recordHit } from "../lib/analytics";
import { handleHoneypot, matchHoneypotPath, type HoneypotKv } from "../lib/honeypot";

interface Env {
  ANALYTICS_KV?: HoneypotKv;
}

const ASSET_PREFIXES = ["/_next/", "/favicon", "/icon", "/opengraph", "/api/"];

/**
 * Baseline security headers for every response — the real app, its API,
 * and the honeypot trap alike. Trap responses additionally carry the
 * fake `x-powered-by: PHP/…` marker; everywhere else the header is
 * stripped (header hygiene — no reason to advertise the stack).
 */
function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  headers.set("content-security-policy", "frame-ancestors 'self'");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  if (headers.get("x-powered-by") !== "PHP/8.2.15") headers.delete("x-powered-by");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

/**
 * Worker entry wrapping the vinext handler:
 *  - honeypot trap claims its explicit path list first (lib/honeypot.ts)
 *  - every page request logs a hit to the KV rollup (bots welcome —
 *    that's the point)
 *  - POST /api/t is the client beacon marking "JS ran" for the
 *    humans-vs-bots split
 */
export default {
  ...vinext,
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    // The trap: explicit allowlisted probe paths only, claimed before the
    // real app. On any internal error we fall through to vinext (which
    // 404s these paths anyway) — the trap must never 500 the site.
    const trap = matchHoneypotPath(url.pathname);
    if (trap) {
      try {
        return withSecurityHeaders(await handleHoneypot(request, env, ctx, trap));
      } catch (err) {
        console.error("honeypot trap failed, falling through", err);
      }
    }

    if (request.method === "POST" && url.pathname === "/api/t") {
      try {
        const body = (await request.json()) as { path?: string };
        if (typeof body.path === "string" && body.path.startsWith("/")) {
          ctx.waitUntil(recordHit(env.ANALYTICS_KV, request, { path: body.path, js: true }));
        }
      } catch {
        /* malformed beacon — still 204 */
      }
      return withSecurityHeaders(new Response(null, { status: 204 }));
    }

    const isPageHit =
      (request.method === "GET" || request.method === "HEAD") &&
      !ASSET_PREFIXES.some((p) => url.pathname.startsWith(p)) &&
      !url.pathname.includes(".");
    if (isPageHit) {
      ctx.waitUntil(recordHit(env.ANALYTICS_KV, request, { path: url.pathname }));
    }

    return withSecurityHeaders(await vinext.fetch(request, env, ctx));
  },
};
