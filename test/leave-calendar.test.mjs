import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, ownList, planLeave } from "../src/holidays.ts";

// The plan in your own calendar: each break, and a day to ask for the leave. It's the one thing a video of the dates can't give.
const get = async (path) => { const r = await fetch(BASE + path, { redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const LIVE = new Date(Date.now() + 864e5).toISOString().slice(0, 10), DAY = 864e5, plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10), plain = (d) => d.replaceAll("-", "");
const events = (body) => body.replace(/\r\n /g, "").split("BEGIN:VEVENT").slice(1).map((e) => { const one = (k) => e.match(new RegExp(`^${k}[^:\\r\\n]*:(.*)\\r$`, "m"))?.[1]; return { uid: one("UID"), start: one("DTSTART"), end: one("DTEND"), title: one("SUMMARY"), text: one("DESCRIPTION"), alarm: /BEGIN:VALARM/.test(e) }; });
const by = (slug) => COUNTRIES.find((c) => c.slug === slug);

test("every break and long weekend is there on its own days, as whole days", async () => {
  for (const [slug, days, like] of [["us", 15, "best"], ["india", 10, "weekends"], ["turkey", 8, "best"], ["uk", 25, "weeks"]]) {
    const r = await get(`/time-off/${slug}.ics?days=${days}&like=${like}`), plan = planLeave([{ country: by(slug), days }], LIVE, like), l = events(r.body), off = l.filter((e) => e.uid.includes("-off-"));
    assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /^text\/calendar/); assert.match(r.headers.get("x-robots-tag"), /noindex/);
    assert.deepEqual(off.map((e) => [e.start, e.end]).sort(), [...plan.breaks, ...plan.free].map((b) => [plain(b.start), plain(plus(b.end, 1))]).sort(), slug);
    assert.equal(new Set(l.map((e) => e.uid)).size, l.length, "no entry twice");
    assert.ok(r.body.endsWith("END:VCALENDAR\r\n") && !r.body.includes("\u2014"));
    for (const line of r.body.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  }
});

test("a reminder to ask comes about six weeks before, on a working day, and only where leave is needed", async () => {
  const r = await get("/time-off/us.ics?days=15"), plan = planLeave([{ country: by("us"), days: 15 }], LIVE, "best"), asks = events(r.body).filter((e) => e.uid.includes("-ask-"));
  const wanted = plan.breaks.filter((b) => b.start > plus(LIVE, 0));
  assert.equal(asks.length, wanted.length);
  for (const b of wanted) {
    const e = asks.find((x) => x.uid.includes(b.start)), at = `${e.start.slice(0, 4)}-${e.start.slice(4, 6)}-${e.start.slice(6)}`, ahead = (Date.parse(b.start) - Date.parse(at)) / DAY;
    assert.ok(e.alarm, "it makes a sound"); assert.match(e.title, /^Ask for .+ off$/);
    assert.ok(at >= LIVE && ahead > 0 && ahead <= 44, `${b.start}: ${ahead} days ahead`);
    if (at !== LIVE) { assert.ok(ahead >= 42); assert.ok(![0, 6].includes(new Date(at).getUTCDay()), at); }
  }
  assert.ok(events(r.body).filter((e) => e.uid.includes("-off-")).every((e) => !e.alarm));
});

test("the holidays you changed count here too, and the entries lead back to your plan", async () => {
  const r = await get("/time-off/india.ics?days=10&also=0115.0219"), plan = planLeave([{ country: ownList(by("india"), null, "0115.0219"), days: 10 }], LIVE, "best"), l = events(r.body).filter((e) => e.uid.includes("-off-"));
  assert.equal(l.length, plan.breaks.length + plan.free.length);
  for (const e of l) assert.ok(e.text.includes("/time-off/india?days=10&like=best&also=0115.0219&ref=calendar"), e.text);
  assert.equal((await get("/time-off/atlantis.ics")).status, 404);
  assert.equal((await get("/time-off/us.ics?days=999")).status, 200, "odd days fall back, as on the page");
});

test("the page offers it above the breaks, with links for Google's app", async () => {
  const { body } = await get("/time-off/us?days=15&like=weekends&not=1111&ref=ytleave"), at = (s) => { const i = body.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('id="k-file"') < at('class="list"'));
  assert.match(body, /id="k-file"[^>]*href="\/time-off\/us\.ics\?days=15&amp;like=weekends&amp;not=1111"/);
  assert.match(body, /id="k-file"[^>]*rel="nofollow"|rel="nofollow"[^>]*id="k-file"/);
  const plan = planLeave([{ country: ownList(by("us"), "1111", null), days: 15 }], LIVE, "weekends"), links = [...body.matchAll(/href="(https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE[^"]+)"/g)].map((m) => new URL(m[1].replaceAll("&amp;", "&")));
  assert.deepEqual(links.map((u) => u.searchParams.get("dates")), [...plan.breaks, ...plan.free].sort((a, b) => (a.start < b.start ? -1 : 1)).map((b) => `${plain(b.start)}/${plain(plus(b.end, 1))}`));
  for (const [, s] of body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.ok(!(await get("/time-off/us?days=15&with=uk&their=20")).body.includes('id="k-file"'));
});

test("counted: put in a calendar", () => countingAlone(async () => {
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: "10.99.7.7", body: { tool: "timeoff", step: "calendar", ref: "ytleave" } })).status, 204);
}));
