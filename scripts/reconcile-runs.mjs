#!/usr/bin/env node
/**
 * reconcile-runs.mjs — every growth run gets a public, replayable receipt.
 *
 * The ledger's "runs on record" counts distinct runIds, and /runs embeds
 * render only entries carrying runId + shareToken. Runs were happening but
 * never being ledgered (the stat said "1" while the meter said 44) — this
 * script closes the gap: list the graph's runs, find ids missing from
 * data/ledger.jsonl, mint a durable share token (POST /runs/:id/share,
 * ttlDays — ≤90d), and append one receipt line per run. Runs in createdAt
 * order so the book reads chronologically; idempotent — a run already in
 * the ledger is skipped, so re-runs are safe.
 *
 * Receipt lines carry NO spendUsd — spend stays the meter reconcile's job
 * (reconcile-spend.mjs), so the two never double-book.
 *
 * Usage: LIVEGRAPH_API_KEY=lgk_… node scripts/reconcile-runs.mjs [--dry-run]
 * Key scopes needed: runs:read (list + detail) and runs:share (token mint)
 * on the Sckrilla Growth graph — the same scoped key the spend reconcile
 * uses.
 */

const GRAPH_ID = "c99dec17-cee3-41a8-b1a7-f193237ad912";
const API = process.env.LIVEGRAPH_API_URL ?? "https://api.livegraph.ai";
const KEY = process.env.LIVEGRAPH_API_KEY;
const LEDGER = new URL("../data/ledger.jsonl", import.meta.url);
const DRY = process.argv.includes("--dry-run");
const SHARE_TTL_DAYS = 90;
const PAGE = 100;

if (!KEY) {
  console.error("LIVEGRAPH_API_KEY unset");
  process.exit(1);
}

const hdrs = { "X-Api-Key": KEY, "Content-Type": "application/json" };

async function listRuns() {
  const runs = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(
      `${API}/graphs/${GRAPH_ID}/runs?limit=${PAGE}&offset=${offset}`,
      { headers: hdrs },
    );
    if (!res.ok) throw new Error(`list runs: ${res.status}`);
    const page = await res.json();
    const list = Array.isArray(page) ? page : page.runs ?? [];
    runs.push(...list);
    if (list.length < PAGE) break;
  }
  return runs;
}

async function mintShareToken(runId) {
  const res = await fetch(`${API}/runs/${runId}/share`, {
    method: "POST",
    headers: hdrs,
    body: JSON.stringify({ ttlDays: SHARE_TTL_DAYS }),
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body.token ?? null;
}

const fs = await import("node:fs");
const ledgerRunIds = new Set(
  fs
    .readFileSync(LEDGER, "utf8")
    .split("\n")
    .flatMap((line) => {
      try {
        const e = JSON.parse(line);
        return e.runId ? [e.runId] : [];
      } catch {
        return [];
      }
    }),
);

const runs = await listRuns();
const missing = runs
  .filter((r) => r.id && !ledgerRunIds.has(r.id))
  .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

console.log(
  `graph has ${runs.length} runs; ${ledgerRunIds.size} already ledgered; ${missing.length} to receipt`,
);

const appended = [];
for (const run of missing) {
  const token = await mintShareToken(run.id);
  if (!token) {
    console.warn(`share mint failed for ${run.id} — skipping (key needs runs:share on this graph)`);
    continue;
  }
  const say = (run.say ?? "").replace(/\s+/g, " ").trim().slice(0, 180);
  const line = {
    ts: run.completedAt ?? run.createdAt,
    kind: "research",
    node: "growth-loop",
    summary:
      `growth round ${run.status === "completed" ? "completed" : run.status}` +
      (say ? ` — ${say}` : ""),
    runId: run.id,
    shareToken: token,
    note: "auto-receipt",
  };
  appended.push(line);
  console.log(`receipt: ${run.id} (${run.status}, ${line.ts})`);
}

if (DRY) {
  console.log(`dry-run — would append ${appended.length} lines`);
  process.exit(0);
}

if (appended.length) {
  fs.appendFileSync(LEDGER, appended.map((l) => JSON.stringify(l)).join("\n") + "\n");
  console.log(`appended ${appended.length} receipt line(s)`);
}
