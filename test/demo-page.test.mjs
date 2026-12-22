import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api } from "./helpers.mjs";

const page = async (path = "/demo", base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
let n = 0;
const step = (s, base = BASE, ip = `10.66.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`) => api("POST", "/api/demo", { base, ip, body: { step: s } });
const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;

test("/demo is a public page at a fixed address, linked from the homepage, with one field at the end", async () => {
  const { status, headers, body } = await page();
  assert.equal(status, 200);
  assert.equal((await page("/demo/")).status, 200);
  assert.ok(!/name="robots"/.test(body), "indexable");
  assert.match(body, /<meta property="og:image" content="[^"]+\/og-plan\.png">/);
  assert.match(headers.get("content-security-policy"), /form-action 'none'/);
  assert.ok((await page("/")).body.includes('href="/demo"'));
  assert.ok((await page("/sitemap.xml")).body.includes("/demo</loc>"));
  assert.match(body, /<noscript><p>The demo needs JavaScript/);
  assert.ok(!body.includes("\u2014"), "no em-dashes");
  // The maker shows the name field only: the plan and times are folded away, filled in, and tagged.
  const form = body.slice(body.indexOf('id="w-form"'), body.indexOf('id="w-made"'));
  const open = form.replace(/<details[\s\S]*?<\/details>/, "");
  assert.deepEqual([...open.matchAll(/<input[^>]*id="([^"]+)"/g)].map((m) => m[1]), ["w-name"]);
  assert.match(form, /<details class="w-more">[\s\S]*id="w-title"[^>]*value="Board games"[\s\S]*id="w-times"/);
  assert.ok(body.includes('"ref":"demo"'));
  // The page's scripts can share it: none leaks a name another one declares.
  const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.doesNotThrow(() => new Function(scripts.join("\n;\n")));
  assert.ok(scripts.every((s) => !s.includes("`")));
});

test("/demo never asks who you are and sends only a step name", async () => {
  const { body } = await page();
  const demo = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('"swish_demo"'));
  const sends = [...demo.matchAll(/fetch\(([^;]+);/g)].map((m) => m[1]);
  assert.equal(sends.length, 1);
  assert.match(sends[0], /^"\/api\/demo".*body: JSON\.stringify\(\{ step \}\)/);
  assert.ok(!/\/api\/g\//.test(demo), "it isn't a real plan");
  // Everyone gets the same page: it can't carry another visitor's name or answer.
  await step("answered");
  assert.equal((await page()).body, body);
});

test("demo steps are counted on their own and change no real number", async () => {
  const before = await stats();
  for (const s of ["opened", "opened", "answered", "confirmed", "made_link"]) assert.equal((await step(s, STATS_BASE)).status, 204, s);
  const after = await stats();
  const d = Object.fromEntries(Object.keys(before.demo_page).map((k) => [k, after.demo_page[k] - before.demo_page[k]]));
  assert.deepEqual(d, { opened: 2, answered: 1, confirmed: 1, made_link: 1, opened_7d: 2, made_link_7d: 1 });
  // Other tests share this server, so compare the things a demo step could touch by name rather than whole numbers.
  assert.deepEqual(after.demo, before.demo, "the demo agent's numbers are something else");
  assert.ok(!after.playground.by_ref.some((r) => r.ref === "demo"), "nobody signed up");
});

test("demo steps: only the four names, and limited per address", async () => {
  for (const s of ["", "opened = 99", "day", null, ["opened"]]) assert.equal((await step(s)).status, 400, String(s));
  assert.equal((await api("POST", "/api/demo", { body: { step: "opened", name: "Mark" } })).status, 400, "nothing else is accepted");
  const codes = [];
  for (let i = 0; i < 125; i++) codes.push((await step("opened", BASE, "10.67.0.1")).status);
  assert.ok(codes.slice(0, 100).every((c) => c === 204));
  if (new Date().getMinutes() > 0) assert.equal(codes.at(-1), 429); // the hour can turn over midway
});
