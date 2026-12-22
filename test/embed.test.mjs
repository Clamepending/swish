import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, uniq } from "./helpers.mjs";

const html = { headers: { accept: "text/html" } };
const get = async (path) => { const r = await fetch(BASE + path, html); return { status: r.status, headers: r.headers, body: await r.text() }; };
const scripts = (page) => [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test("/embed: the snippet generator is a public page in the sitemap, with plain-link snippets and no backticks", async () => {
  const r = await get("/embed");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /script-src 'unsafe-inline'.*connect-src 'self'/);
  assert.ok(!/name="robots"/.test(r.body), "indexable");
  for (const id of ["e-group", "e-what", "e-label", "e-preview", "s-html", "s-badge", "s-md", "s-link"]) assert.ok(r.body.includes(`id="${id}"`), id);
  assert.ok(scripts(r.body).every((s) => !s.includes("`")));
  assert.ok(!r.body.includes("\u2014"), "no em-dashes");
  assert.ok((await get("/sitemap.xml")).body.includes("/embed</loc>"));
});

test("/pick: prefilled from the snippet, tagged embed-<group>, safe with any input", async () => {
  const r = await get("/pick?" + new URLSearchParams({ what: "Book club", for: "Tuesday Book Club", ref: "embed-tuesday-book-club" }));
  assert.equal(r.status, 200);
  assert.match(r.body, /<meta name="robots" content="noindex">/);
  assert.match(r.body, /<h1>Pick a time: Book club<\/h1>/);
  assert.match(r.body, /Tuesday Book Club uses Swish to find a time\./);
  assert.match(r.body, /id="w-title" maxlength="120" value="Book club"/);
  assert.ok(scripts(r.body).some((s) => s.includes('"ref":"embed-tuesday-book-club"')));
  assert.match(r.body, /<link rel="canonical" href="https?:\/\/[^"]+\/pick">/);
  // Anything that isn't an embed tag falls back to plain "embed"; hostile text is escaped and cut short.
  for (const bad of ["plan-group-dinner", "embed-<x>", "EMBED-" + "a".repeat(40), "founder-chat"]) {
    assert.ok(scripts((await get("/pick?ref=" + encodeURIComponent(bad))).body).some((s) => s.includes('"ref":"embed"')), bad);
  }
  const evil = await get("/pick?" + new URLSearchParams({ what: '"><script>alert(1)</script>' + "x".repeat(200), for: "<b>Club</b>" }));
  assert.ok(!evil.body.includes("<script>alert(1)"), "no injection");
  assert.ok(!evil.body.includes("<b>Club</b>"));
  assert.ok(!evil.body.includes("x".repeat(100)), "what is capped at 80 characters");
  assert.match((await get("/pick")).body, /<h1>Pick a time: Our next meetup<\/h1>/);
});

test("signups from a button are tagged with the group and show up in stats", async () => {
  const tag = `embed-club-${uniq("").slice(-8)}`;
  const reg = await api("POST", "/api/register", { base: STATS_BASE, body: { owner: { name: "Embed User" }, via: "try", ref: tag } });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const g = await api("POST", "/api/group-plans", { base: STATS_BASE, key: reg.data.api_key, body: { title: "Book club", timezone: "UTC", slots: [new Date(Date.now() + 3 * 86400000).toISOString()], duration_minutes: 120 } });
  assert.equal(g.status, 201);
  const stats = await (await fetch(STATS_BASE + "/api/admin/stats", { headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).json();
  const row = stats.playground.by_ref.find((r) => r.ref === tag);
  assert.ok(row, "listed by tag");
  assert.equal(row.signups, 1);
  assert.equal(row.made_group_plan, 1);
});

test("the Markdown image button is a fixed, safe SVG", async () => {
  const r = await fetch(BASE + "/embed/button.svg");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/svg+xml; charset=utf-8");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
  const svg = await r.text();
  assert.match(svg, /^<svg [^>]*aria-label="Pick a time with us"/);
  assert.ok(!/<script|on\w+=/i.test(svg));
  assert.equal(await (await fetch(BASE + "/embed/button.svg?label=<script>")).text(), svg, "nothing from the request goes in it");
});
