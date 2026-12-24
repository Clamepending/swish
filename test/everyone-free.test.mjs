import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api } from "./helpers.mjs";

// /when-is-everyone-free: the page around the reader (test/read-chat.test.mjs) and its counts.
let n = 0;
const ip = () => `10.95.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const page = async (path) => (await fetch(BASE + path, { headers: { accept: "text/html" } })).text();

test("the page works in the browser, can be found, and says the chat isn't sent", async () => {
  const html = await page("/when-is-everyone-free");
  assert.match(html, /<h1>When is everyone free\? Paste the chat\.<\/h1>/);
  assert.match(html, /og-free\.png/);
  assert.ok(!html.includes("\u2014") && !/noindex/.test(html));
  const script = html.match(/<script>\n\(\(\) => \{\nfunction readChat[\s\S]*?<\/script>/)[0].replace(/<\/?script>/g, "");
  assert.doesNotThrow(() => new Function(script), "the served script parses");
  assert.deepEqual([...script.matchAll(/fetch\(([^,]+),/g)].map((m) => m[1]), ['"/api/count"'], "the only thing it sends");
  assert.ok(!/JSON\.stringify\(\{[^}]*(?:text|chat)/.test(script), "and nothing from the chat is in it");
  assert.equal((await fetch(BASE + "/og-free.png")).headers.get("content-type"), "image/png");
  assert.ok((await page("/sitemap.xml")).includes("/when-is-everyone-free</loc>"));
  assert.match(await page("/privacy"), /when-is-everyone-free is read by your browser/);
  assert.ok((await page("/")).includes("/when-is-everyone-free?ref=home"));
});

test("counts: steps and sources, and nothing else", async () => {
  const s = { base: STATS_BASE }, count = (body, from = ip()) => api("POST", "/api/count", { ...s, ip: from, body });
  const stats = async () => (await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools;
  const of = (t, step, ref) => t.find((r) => r.tool === "paste" && r.step === step && r.ref === ref)?.n ?? 0, before = await stats();
  for (const body of [{ step: "home", ref: "Test-Src" }, { step: "home", ref: "test-src" }, { step: "home", ref: "<b>" }, { step: "read" }]) assert.equal((await count({ tool: "paste", ...body })).status, 204);
  const after = await stats();
  assert.deepEqual([["home", "test-src"], ["home", ""], ["read", ""]].map(([a, b]) => of(after, a, b) - of(before, a, b)), [2, 1, 1]);
  for (const body of [{ tool: "paste", step: "x" }, { tool: "toString", step: "home" }, { step: "home" }, { tool: "paste", step: "read", chat: "Sam: tues" }]) assert.equal((await count(body)).status, 400, JSON.stringify(body));
  const from = ip(), got = [];
  for (let i = 0; i < 121; i++) got.push((await count({ tool: "paste", step: "shared" }, from)).status);
  assert.equal(got.at(-1), 429);
});
