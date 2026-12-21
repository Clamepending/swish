import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, uniq } from "./helpers.mjs";

const html = { headers: { accept: "text/html" } };
let n = 0;
const ip = () => `10.77.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const post = (path, body, base = BASE, addr = ip()) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": addr }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, data: await r.json() }));

test("one tap records page and reason; the same visitor can add a note and an email once", async () => {
  const tap = await post("/api/feedback", { page: "try", reason: "unclear" });
  assert.equal(tap.status, 201, JSON.stringify(tap.data));
  assert.ok(Number.isInteger(tap.data.id) && /^[0-9a-f]{32}$/.test(tap.data.secret));
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: "0".repeat(32), note: "x" })).status, 404, "wrong secret");
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: tap.data.secret })).status, 400, "nothing to add");
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: tap.data.secret, email: "nope" })).status, 400, "bad email");
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: tap.data.secret, note: "What is an agent?", email: "a@b.co" })).status, 200);
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: tap.data.secret, note: "again" })).status, 404, "only once");
});

test("feedback rejects unknown pages, reasons and oversized context, and is rate limited per IP", async () => {
  assert.equal((await post("/api/feedback", { page: "admin", reason: "unclear" })).status, 400);
  assert.equal((await post("/api/feedback", { page: "try", reason: "<script>" })).status, 400);
  assert.equal((await post("/api/feedback", { page: "plan", context: "x".repeat(81), reason: "other" })).status, 400);
  const addr = ip();
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await post("/api/feedback", { page: "guest", reason: "other" }, BASE, addr)).status);
  assert.deepEqual([codes.slice(0, 20).every((c) => c === 201), codes[20]], [true, 429]);
});

test("the prompt is on /try, guest links, /plan pages and the MCP consent page, tagged by page", async () => {
  const tryHtml = (await api("GET", "/try", html)).data;
  assert.ok(tryHtml.includes('id="fb"') && tryHtml.includes('"page":"try"'));
  const plan = (await api("GET", "/plan/group-dinner", html)).data;
  assert.ok(plan.includes('"page":"plan","context":"group-dinner"'));
  // Guest link: make a plan, open its link.
  const reg = await api("POST", "/api/register", { body: { owner: { name: "Fb Host" } } });
  const slot = new Date(Date.now() + 3 * 86400000).toISOString();
  const g = await api("POST", "/api/group-plans", { key: reg.data.api_key, body: { title: "Dinner", timezone: "UTC", slots: [slot] } });
  const guest = await (await fetch(BASE + new URL(g.data.group_plan.guest_link).pathname, html)).text();
  assert.ok(guest.includes('"page":"guest","context":null'), "guest feedback never carries the link token");
  // Consent page: the app's name is the context, escaped for the script.
  const appName = `Evil</script><b>App ${uniq()}`;
  const client = await post("/oauth/register", { client_name: appName, redirect_uris: ["http://127.0.0.1:33418/callback"] });
  const q = new URLSearchParams({ response_type: "code", client_id: client.data.client_id, redirect_uri: "http://127.0.0.1:33418/callback",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", state: "s", resource: BASE + "/mcp", scope: "swish" });
  const consent = await (await fetch(BASE + "/oauth/authorize?" + q, { headers: { "cf-connecting-ip": ip() } })).text();
  assert.ok(consent.includes('"page":"consent"'));
  assert.ok(!consent.includes("Evil</script><b>"), "the app name can't break out of the page");
  for (const page of [tryHtml, plan, guest, consent]) {
    const fb = page.slice(page.indexOf('<aside class="fb"'));
    assert.ok(!fb.slice(0, fb.indexOf("</script>")).includes("`"), "no backticks in the feedback script");
    assert.ok(!fb.includes("\u2014"), "no em-dashes");
  }
});

test("stats list feedback counts and the latest notes", async () => {
  const marker = `stats note ${uniq()}`;
  const tap = await post("/api/feedback", { page: "consent", context: "TAO", reason: "no-account" }, STATS_BASE);
  assert.equal(tap.status, 201);
  assert.equal((await post(`/api/feedback/${tap.data.id}`, { secret: tap.data.secret, note: marker, email: "x@y.co" }, STATS_BASE)).status, 200);
  const stats = await (await fetch(STATS_BASE + "/api/admin/stats", { headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).json();
  const row = stats.feedback.by_page_reason.find((r) => r.page === "consent" && r.reason === "no-account");
  assert.ok(row && row.count >= 1 && row.last_7d >= 1);
  const recent = stats.feedback.recent.find((r) => r.note === marker);
  assert.deepEqual({ page: recent.page, context: recent.context, reason: recent.reason, email: recent.email }, { page: "consent", context: "TAO", reason: "no-account", email: "x@y.co" });
});
