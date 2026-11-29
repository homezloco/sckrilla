import { env } from "cloudflare:workers";
import { adminKeyOk } from "../../../../lib/admin";
import type { HoneypotEvent } from "../../../../lib/honeypot";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/honeypot — read-back for the trap in lib/honeypot.ts.
 * Newest events first (KV list is lexicographic; keys are ts-prefixed so
 * a reversed page = newest first). Posted creds DO show here — they're
 * attacker-supplied bait data, and this route is behind the admin key.
 *
 *   ?limit=<n>  cap at 200 (default 50)
 *   ?cursor=<c> continuation from the previous page
 */

interface ListKv {
  get(key: string): Promise<string | null>;
  list(opts: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

interface KvEnv {
  ANALYTICS_KV?: ListKv;
}

export async function GET(request: Request): Promise<Response> {
  if (!adminKeyOk(request))
    return Response.json({ error: "unauthorized" }, { status: 401 });

  const kv = (env as unknown as KvEnv).ANALYTICS_KV;
  if (!kv) return Response.json({ error: "kv not bound" }, { status: 503 });

  const url = new URL(request.url);
  const limit = Math.min(
    Math.max(Number(url.searchParams.get("limit")) || 50, 1),
    200,
  );
  const cursor = url.searchParams.get("cursor") ?? undefined;

  try {
    const page = await kv.list({ prefix: "hp:evt:", limit, cursor });
    const events = (
      await Promise.all(
        page.keys.map(async (k) => {
          try {
            return JSON.parse((await kv.get(k.name)) ?? "null") as HoneypotEvent | null;
          } catch {
            return null;
          }
        }),
      )
    )
      .filter((e): e is HoneypotEvent => e !== null)
      .reverse();

    return Response.json({
      events,
      cursor: page.list_complete ? null : (page.cursor ?? null),
      count: events.length,
    });
  } catch {
    return Response.json({ error: "kv list failed" }, { status: 502 });
  }
}

const methodNotAllowed = (): Response =>
  Response.json({ error: "get only" }, { status: 405, headers: { Allow: "GET" } });

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
