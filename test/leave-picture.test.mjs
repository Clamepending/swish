import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync, crc32 } from "node:zlib";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { painter } from "../src/draw.ts";
import { FONT } from "../src/bingo-font.ts";
import { planTitle, totalOff, yearDrawer, YEAR_COLOURS } from "../src/leave-image.ts";
import { COUNTRIES, planLeave } from "../src/holidays.ts";

// /time-off as a picture: 12 months with the days to book. The tests read the colour of each day back out of the PNG.
const { tall, wide, dayAt } = yearDrawer(painter(FONT)), by = (slug) => COUNTRIES.find((c) => c.slug === slug);
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const png = async (path) => { const r = await fetch(BASE + path); return { status: r.status, headers: r.headers, bytes: Buffer.from(await r.arrayBuffer()) }; };
function readPng(b) {
  const parts = {};
  for (let i = 8; i < b.length;) { const len = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8), data = b.subarray(i + 8, i + 8 + len); assert.equal(b.readUInt32BE(i + 8 + len), crc32(b.subarray(i + 4, i + 8 + len)), type); parts[type] = data; i += len + 12; }
  const w = parts.IHDR.readUInt32BE(0), h = parts.IHDR.readUInt32BE(4), px = inflateSync(parts.IDAT);
  assert.equal(px.length, (w + 1) * h);
  return { w, h, at: (x, y) => { const c = px[y * (w + 1) + 1 + x]; return "#" + parts.PLTE.subarray(c * 3, c * 3 + 3).toString("hex"); } };
}
const every = Array.from({ length: 365 }, (_, i) => new Date(Date.parse("2027-01-01") + i * 864e5).toISOString().slice(0, 10));

test("each day of the year has the colour of what it is", async () => {
  for (const [slug, days] of [["uk", 10], ["us", 15], ["singapore", 1], ["india", 30]]) {
    const country = by(slug), plan = planLeave([{ country, days }], "2027-01-01", "best"), p = readPng(Buffer.from(await tall(country, plan)));
    assert.deepEqual([p.w, p.h], [1080, 1440]);
    const take = new Set(plan.breaks.flatMap((b) => b.take[0])), names = new Set(country.days.map((d) => d.date));
    for (const d of every) {
      const [x, y] = dayAt(country, d), want = take.has(d) ? "take" : names.has(d) ? "holiday" : [...plan.breaks, ...plan.free].some((b) => b.start <= d && d <= b.end) ? "off" : "plain";
      assert.equal(p.at(x, y), YEAR_COLOURS[want], `${slug} ${d} ${want}`);
    }
  }
});

test("the total counts each day off once, long weekends without leave too", () => {
  for (const country of COUNTRIES) for (const days of [1, 10, 15, 30]) {
    const plan = planLeave([{ country, days }], "2027-01-01", "best"), all = new Set();
    for (const b of [...plan.breaks, ...plan.free]) for (let t = Date.parse(b.start); t <= Date.parse(b.end); t += 864e5) all.add(t);
    assert.equal(totalOff(plan), all.size, `${country.slug} ${days}`);
  }
  const us = planLeave([{ country: by("us"), days: 15 }], "2027-01-01", "best");
  assert.equal(planTitle(by("us"), us), "15 days of PTO, 55 days off");
});

test("every country and every number of days can be drawn, tall and wide", async () => {
  for (const country of COUNTRIES) for (const days of [1, 10, 30]) {
    const plan = planLeave([{ country, days }], "2027-01-01", "best");
    assert.equal(readPng(Buffer.from(await tall(country, plan))).h, 1440);
    const w = readPng(Buffer.from(await wide(country, plan))); assert.deepEqual([w.w, w.h], [1200, 630]);
  }
});

test("in the wide one, no row's text reaches the edge", async () => {
  for (const country of COUNTRIES) for (const days of [5, 15, 20, 25]) for (const like of ["best", "weeks"]) {
    const plan = planLeave([{ country, days }], "2027-01-01", like), p = readPng(Buffer.from(await wide(country, plan)));
    const rows = Math.min(plan.breaks.length, plan.breaks.length > 7 ? 6 : 7);
    for (let i = 0; i < rows; i++) for (let x = 1130; x < 1150; x++) for (let y = 152 + i * 56; y < 202 + i * 56; y += 2) assert.equal(p.at(x, y), YEAR_COLOURS.off, `${country.slug} ${days} ${like} row ${i}`);
  }
});

test("the pictures over the web: this country, these days, and only the plain one for image search", async () => {
  const a = await png("/time-off/uk.png"), b = await png("/time-off/uk.png?days=20"), c = await png("/time-off/uk.png?wide=1");
  assert.deepEqual([a.status, a.headers.get("content-type"), readPng(a.bytes).h, readPng(c.bytes).w], [200, "image/png", 1440, 1200]);
  assert.ok(!a.bytes.equals(b.bytes));
  assert.ok(!/noindex/.test(a.headers.get("x-robots-tag") ?? "") && /noindex/.test(b.headers.get("x-robots-tag")) && /noindex/.test(c.headers.get("x-robots-tag")));
  assert.deepEqual([(await png("/time-off/atlantis.png")).status, (await png("/time-off/uk.png?days=99")).status], [404, 200], "odd days fall back to the usual ten");
});

test("the page shows it, offers it, and previews with it, in the words people search with", async () => {
  const uk = (await get("/time-off/uk")).body, us = (await get("/time-off/us")).body, twenty = (await get("/time-off/uk?days=20&like=weeks")).body;
  assert.match(uk, /<title>How to maximise your annual leave in 2027: UK/);
  assert.match(us, /<title>How to maximize your PTO in 2027: US/);
  assert.match(uk, /<img [^>]*src="\/time-off\/uk\.png"[^>]*alt="[^"]*UK[^"]*\d+ days off/);
  assert.equal(uk.match(/class="sum">([^<]+)</)[1], uk.match(/og:image:alt" content="(.*?) in the UK/)[1], "the page and the picture say the same");
  assert.match(uk, /download="[^"]+\.png"/);
  assert.match(uk, /og:image" content="[^"]*\/time-off\/uk\.png\?wide=1"/);
  assert.match(twenty, /og:image" content="[^"]*\/time-off\/uk\.png\?wide=1&amp;days=20&amp;like=weeks"/);
  assert.match(twenty, /src="\/time-off\/uk\.png\?days=20&amp;like=weeks"/);
  assert.ok((await get("/time-off/uk?days=10&with=us&their=10")).body.includes("/og-time-off.png"), "two people keep the usual preview");
  assert.ok(![uk, us].some((h) => h.includes("\u2014")));
  const short = await get("/leave"); assert.deepEqual([short.status, new URL(short.headers.get("location"), BASE).pathname + new URL(short.headers.get("location"), BASE).search], [302, "/time-off?ref=picture"]);
});

test("counted: pictures taken", () => countingAlone(async () => {
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: "timeoff", step: "picture", ref: "test-pic" } })).status, 204);
}));
