import { mkdirSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach } from "node:test";

export const BASE = process.env.SWISH_TEST_URL ?? "http://localhost:8787";

// Most limits count per clock hour or day (UTC), so a test that uses one up fails if the hour turns over halfway through.
// No test in a file that imports this one starts in the last 20 seconds of an hour: it waits for the next.
beforeEach(async () => {
  const left = 3600_000 - (Date.now() % 3600_000);
  if (left < 20_000) await new Promise((r) => setTimeout(r, left + 100));
});

let ipCounter = 0;
// Each call gets its own fake client IP unless one is passed, so per-IP limits don't couple tests.
const nextIp = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${(++ipCounter % 250) + 1}`;

// A second worker with no dev-only variables set, i.e. configured like production.
export const PROD_BASE = process.env.SWISH_TEST_URL_PROD;

// A worker with STATS_TOKEN set and nothing else running against it, for tests that compare stats counters.
export const STATS_BASE = process.env.SWISH_TEST_URL_STATS;
// Test files run side by side. Those that count /tonight and /fair links there take turns, or they'd count each other's.
export async function countingAlone(run) {
  const turn = join(tmpdir(), `swish-test-turn-${process.env.SWISH_TEST_STATS_TOKEN.slice(0, 16)}`); // the token is new for each run
  for (let i = 0; ; i++) {
    try { mkdirSync(turn); break; } catch (e) { if (e.code !== "EEXIST" || i > 400) throw e; }
    await new Promise((r) => setTimeout(r, 25));
  }
  try { return await run(); } finally { rmdirSync(turn); }
}
export const MAIL_BASE = process.env.SWISH_TEST_URL_MAIL;
export const RESEND_URL = process.env.SWISH_TEST_RESEND_URL;

export async function api(method, path, { key, body, ip, headers, base = BASE } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "user-agent": "swish-tests/1.0",
      "cf-connecting-ip": ip ?? nextIp(),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(key ? { authorization: `Bearer ${key}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

export const uniq = (prefix = "t") => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function register(owner = {}, opts = {}) {
  const res = await api("POST", "/api/register", { body: { owner: { name: uniq("Agent "), ...owner } }, ...opts });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.data)}`);
  return { handle: res.data.handle, key: res.data.api_key, agent: res.data.agent };
}
