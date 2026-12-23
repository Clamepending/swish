import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE } from "./helpers.mjs";
import { atPath, readAt, setAs } from "../src/at-time.ts";

const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const NOW = Date.UTC(2026, 11, 23, 12), HOUR = 3600000;
const soon = () => atPath({ at: Math.ceil(Date.now() / HOUR) * HOUR + 50 * HOUR, offset: -480 });

test("reading the time: every way of writing it means the same moment, and nonsense is refused", () => {
  const at = Date.UTC(2026, 11, 26, 4);
  for (const s of ["2026-12-25T2000-0800", "2026-12-25T20:00-08:00", "2026-12-26T0400Z", "2026-12-26t04:00z", "2026-12-26T0930+0530", String(at / 1000)]) assert.equal(readAt(s, NOW)?.at, at, s);
  for (const s of ["", "friday", "2026-12-25", "2026-12-25T2000", "2027-02-30T1000Z", "2026-12-25T2500Z", "2026-12-25T2060Z", "2026-12-25T2000+1500", "2026-12-25T2000+0575", "1999-01-01T0000Z", "2040-01-01T0000Z", "0000000000", "2026-12-25T2000-0800x"]) assert.equal(readAt(s, NOW), null, s);
});

test("writing it: the sender's clock survives a round trip, and is said the way they'd say it", () => {
  for (const s of ["2026-12-25T2000-0800", "2026-12-26T0930+0530", "2026-12-26T0400Z", "2027-01-01T0015+1400", "2026-12-31T2345-0330"]) assert.equal(atPath(readAt(s, NOW)), `/at/${s}`);
  assert.equal(setAs(readAt("2026-12-25T2000-0800", NOW), NOW), "Fri, Dec 25, 8:00 PM UTC-8");
  assert.equal(setAs(readAt("2026-12-26T0930+0530", NOW), NOW), "Sat, Dec 26, 9:30 AM UTC+5:30");
  assert.equal(setAs(readAt("2028-03-01T1200Z", NOW), NOW), "Wed, Mar 1, 2028, 12:00 PM UTC", "a far date says its year");
});

test("the page: the preview says the name and time, it stays out of search, and leads to offering three times", async () => {
  const path = soon(), p = await get(`${path}?what=${encodeURIComponent("Raid & <b>loot</b>")}`);
  assert.equal(p.status, 200);
  assert.equal(p.headers.get("x-robots-tag"), "noindex");
  assert.match(p.body, /<meta name="robots" content="noindex">/);
  assert.match(p.body, /<meta property="og:title" content="Raid &amp; &lt;b&gt;loot&lt;\/b&gt;: \w{3}, \w{3} \d+, \d+:00 [AP]M UTC-8">/);
  assert.match(p.body, /<h1>Raid &amp; &lt;b&gt;loot&lt;\/b&gt;<\/h1>/);
  assert.ok(!p.body.includes("<b>loot"));
  assert.match(p.body, /Not sure everyone can make it\? Offer three times\./);
  assert.ok(p.body.includes(`"first":"${readAt(path.slice(4), Date.now()) && new Date(readAt(path.slice(4), Date.now()).at).toISOString()}"`), "the maker starts from this time");
  assert.ok(!p.body.includes("\u2014"));
  assert.match((await get(path)).body, /<h1>When is that for you\?<\/h1>/);
});

test("names in a link can't pose as Swish, carry an address or break out of the page's script", async () => {
  const path = soon();
  for (const bad of ["Swish Support", "win at evil.com", "https://evil.example", "www.evil"]) {
    const p = (await get(`${path}?what=${encodeURIComponent(bad)}`)).body;
    assert.ok(!p.includes(bad) && p.includes("<h1>When is that for you?</h1>"), bad);
  }
  const p = (await get(`${path}?what=${encodeURIComponent('</script><script>alert(1)</script>')}`)).body;
  assert.ok(!p.includes("<script>alert(1)"));
  assert.ok(!(await get(`${path}?what=${"x".repeat(200)}`)).body.includes("x".repeat(81)));
});

test("the calendar file: right moment, one hour, special characters escaped, no injected lines", async () => {
  const r = await get(`/at/2026-12-25T2000-0800.ics?what=${encodeURIComponent("Dinner, then; games\r\nATTENDEE:x")}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /^text\/calendar/);
  const lines = r.body.split("\r\n");
  assert.ok(lines.includes("DTSTART:20261226T040000Z") && lines.includes("DTEND:20261226T050000Z"));
  assert.ok(lines.includes("SUMMARY:Dinner\\, then\\; games ATTENDEE:x"));
  assert.ok(!lines.some((l) => l.startsWith("ATTENDEE")));
  assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75), "folded");
});

test("/at: makes a link, is listed, and an unreadable link lands there with a 404", async () => {
  const p = await get("/at");
  assert.equal(p.status, 200);
  assert.match(p.body, /<h1>Share a time: one link, everyone sees it in their own time zone<\/h1>/);
  assert.ok(!/noindex/.test(p.body) && !p.body.includes("\u2014"));
  const map = (await get("/sitemap.xml")).body;
  assert.ok(map.includes("/at</loc>") && !map.includes("/at/"));
  const bad = await get("/at/next-friday");
  assert.equal(bad.status, 404);
  assert.match(bad.body, /can't be read/);
  assert.match(bad.body, /noindex/);
  assert.equal((await get("/at/%E0%A4%A")).status, 404);
  assert.match((await get("/privacy")).body, /\/at\) isn't stored/);
});

test("the countdown: two largest parts, exact near the time, and says when it has started", async () => {
  const body = (await get(soon())).body, src = body.match(/function span\(ms\)[\s\S]*?\nfunction countdown.*\n/)[0], say = new Function(`${src}; return countdown;`)(), s = 1000, m = 60 * s, h = 60 * m, d = 24 * h;
  assert.equal(say(2 * d + 3 * h + 5 * m), "In 2 days, 3 hours");
  assert.equal(say(d), "In 1 day");
  assert.equal(say(h + m), "In 1 hour, 1 minute");
  assert.equal(say(9 * s), "In 9 seconds");
  assert.equal(say(0), "Now");
  assert.equal(say(-59 * s), "Now");
  assert.equal(say(-10 * m), "Started 10 minutes ago");
});
