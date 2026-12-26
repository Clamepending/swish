import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES } from "../src/holidays.ts";

// /public-holidays-2027: the dates behind /days-off as a file, marked up so that dataset searches can find it.
const PAGE = "/public-holidays-2027";
const get = async (path, headers = { accept: "text/html" }, base = BASE) => { const r = await fetch(base + path, { headers, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const blocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
const every = COUNTRIES.flatMap((c) => c.days.map((d) => ({ ...d, country: c.short }))), total = every.length;

// Reads CSV the way a spreadsheet does.
function readCsv(text) {
  const rows = [[""]];
  for (let i = 0, quoted = false; i < text.length; i++) {
    const ch = text[i], row = rows.at(-1);
    if (quoted) { if (ch !== '"') row[row.length - 1] += ch; else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false; }
    else if (ch === '"') quoted = true; else if (ch === ",") row.push(""); else if (ch === "\n") rows.push([""]); else if (ch !== "\r") row[row.length - 1] += ch;
  }
  if (rows.at(-1).join("") === "") rows.pop();
  const [head, ...rest] = rows;
  return rest.map((r) => { assert.equal(r.length, head.length, r.join("|")); return Object.fromEntries(head.map((h, i) => [h, r[i]])); });
}

test("the CSV has every holiday on the site once, in order, with the right weekday", async () => {
  const r = await get(`${PAGE}.csv`), rows = readCsv(r.body);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /^text\/csv; ?charset=utf-8/);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("link"), /\/public-holidays-2027>; rel="canonical"/);
  assert.deepEqual(Object.keys(rows[0]), ["date", "weekday", "country_code", "country", "holiday", "note"]);
  const key = (d, c, h, n) => [d, c, h, n].join("|");
  assert.deepEqual(rows.map((x) => key(x.date, x.country, x.holiday, x.note)).sort(), every.map((d) => key(d.date, d.country, d.name, d.note ?? "")).sort());
  assert.deepEqual(rows.map((x) => x.date), rows.map((x) => x.date).sort());
  for (const x of rows) assert.equal(x.weekday, new Date(`${x.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }), x.date);
  assert.deepEqual([...new Set(rows.map((x) => x.country_code))].sort(), ["AU", "CA", "DE", "FR", "GB", "HK", "IE", "IN", "MX", "NL", "NZ", "PH", "SG", "TR", "US", "ZA"]);
  assert.equal(rows.find((x) => x.country_code === "GB" && x.date === "2027-05-31").holiday, "Spring bank holiday");
});

test("the JSON has the same days, and says where each list came from and what it leaves out", async () => {
  const r = await get(`${PAGE}.json`), d = JSON.parse(r.body);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal(d.holidays.length, total);
  assert.equal(d.year, 2027);
  assert.equal(d.checked, "2026-12-26");
  assert.equal(d.license, "https://creativecommons.org/licenses/by/4.0/");
  assert.match(d.credit, /\/public-holidays-2027$/);
  assert.deepEqual(d.countries.map((c) => [c.country, c.about, c.source]), COUNTRIES.map((c) => [c.short, c.about, c.source[1]]));
});

test("the page shows the table and is marked up as a dataset, with nothing invented", async () => {
  const { status, body, headers } = await get(PAGE), found = blocks(body), set = found.find((b) => b["@type"] === "Dataset");
  assert.equal(status, 200);
  assert.ok(!/noindex/.test(headers.get("x-robots-tag") ?? "") && !body.includes("\u2014"));
  assert.equal((body.match(/<tr>/g) || []).length, total + 1, "a row for each, and the heading");
  for (const c of COUNTRIES) assert.ok(body.includes(c.source[1]), c.slug);
  assert.ok(set.name && set.description.length >= 50 && set.description.length <= 5000);
  assert.equal(set.isAccessibleForFree, true);
  assert.equal(set.temporalCoverage, "2027-01-01/2027-12-31");
  assert.equal(set.license, "https://creativecommons.org/licenses/by/4.0/");
  assert.ok(body.includes(`href="${set.license}"`), "and people can see it");
  assert.ok(body.includes("&lt;a href=&quot;") && body.includes("Public holidays 2027 by Swish&lt;/a&gt;"), "a credit to copy, shown as text");
  assert.ok(!("aggregateRating" in set), "nobody has rated it");
  for (const f of set.distribution) { const at = new URL(f.contentUrl); assert.equal((await get(at.pathname)).status, 200, at.pathname); }
  assert.deepEqual(set.distribution.map((f) => f.encodingFormat), ["text/csv", "application/json"]);
  assert.ok((await get("/sitemap.xml")).body.includes(`${PAGE}</loc>`));
  assert.ok((await get("/days-off")).body.includes(`href="${PAGE}"`));
  assert.equal((await get(`${PAGE}.xml`)).status, 404);
});

test("breadcrumbs: on the page, and the same in the markup", async () => {
  for (const [path, names] of [[PAGE, ["Swish", "Days off", "2027 public holidays"]], ["/days-off/uk-and-us", ["Swish", "Days off", "UK and US"]], ["/time-off/uk", ["Swish", "Time off", "UK"]]]) {
    const { body } = await get(path), list = blocks(body).find((b) => b["@type"] === "BreadcrumbList").itemListElement;
    assert.deepEqual(list.map((x) => x.name), names, path);
    assert.deepEqual(list.map((x) => x.position), [1, 2, 3]);
    assert.equal(new URL(list[2].item).pathname, path);
    const nav = body.match(/<nav class="trail"[^>]*>(.*?)<\/nav>/s)[1];
    for (const x of list.slice(0, 2)) assert.ok(nav.includes(`href="${new URL(x.item).pathname}"`), `${path} ${x.name}`);
    assert.ok(nav.includes(names[2]));
  }
});

test("an assistant reading llms.txt learns which page to give a person", async () => {
  const { body } = await get("/llms.txt", {});
  for (const p of ["/whos-off", "/which-days", "/bingo", "/birthdays", "/snack-schedule", "/sealed", "/club", "/notice", "/when-is-everyone-free", PAGE]) assert.ok(body.includes(`${p}`), p);
});

test("counted: the page and each file, our own checks apart, and never one a crawler took", () => countingAlone(async () => {
  const read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), up = (is, k) => (is[k] ?? 0) - (was[k] ?? 0);
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: "holidays", step: "home", ref: "" } })).status, 204);
  await get(`${PAGE}.csv`, {}, STATS_BASE);
  await get(`${PAGE}.json`, { "user-agent": "swish-check/1" }, STATS_BASE);
  await get(`${PAGE}.csv`, { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }, STATS_BASE);
  await get(`${PAGE}.csv`, { "user-agent": "GPTBot/1.2" }, STATS_BASE);
  const is = await read();
  assert.deepEqual(["holidays home ", "holidays csv ", "holidays json walkthrough", "holidays json "].map((k) => up(is, k)), [1, 1, 1, 0]);
}));
