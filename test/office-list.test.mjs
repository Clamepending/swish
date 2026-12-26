import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, ownList, planLeave } from "../src/holidays.ts";
import { planTitle, totalOff } from "../src/leave-image.ts";

// "Check your office's list": /time-off with the holidays someone's employer really gives. What they changed is only in the address.
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const by = (slug) => COUNTRIES.find((c) => c.slug === slug), best = (country, days) => planLeave([{ country, days }], "2027-01-01", "best");
const LIST = "not=0415.0616&also=0322.1028";

test("a list of your own: days go and come, in order, and what makes no sense is left out", () => {
  const india = by("india"), mine = ownList(india, "0415.0616", "1028.0322");
  assert.equal(mine.own, LIST, "one address per list");
  const has = (c, d) => c.days.some((x) => x.date === d);
  for (const d of ["2027-04-15", "2027-06-16"]) assert.ok(has(india, d) && !has(mine, d));
  for (const d of ["2027-03-22", "2027-10-28"]) assert.ok(!has(india, d) && has(mine, d));
  assert.deepEqual(mine.days.map((d) => d.date), mine.days.map((d) => d.date).sort());
  assert.equal(india.days.length, 16, "the country itself is untouched");
  assert.equal(ownList(india, null, null), india); assert.equal(ownList(india, "", "x"), india);
  // Not a holiday there; a date that doesn't exist; already a holiday; a Saturday; twice; other junk.
  assert.equal(ownList(india, "0704.9999", "0230.0126.0206.<b>"), india);
  assert.equal(ownList(india, "0415.0415", "1028.1028").own, "not=0415&also=1028");
  const many = ownList(india, null, Array.from({ length: 28 }, (_, i) => `07${String(i + 1).padStart(2, "0")}`).join("."));
  assert.equal(many.days.length, 16 + 10, "ten days of your own at most");
});

test("the plan follows the list: 7 leaves and two optional days in India give 31 days off, counted by hand", () => {
  // Jan 23 to 26 (4), Mar 20 to 28 (9), Apr 15 to 19 (5), May 15 to 23 (9), Oct 28 to 31 (4).
  const p = best(ownList(by("india"), null, "0322.1028"), 7);
  assert.deepEqual([totalOff(p), p.used[0]], [31, 7]);
  assert.deepEqual([...p.breaks, ...p.free].map((b) => b.start.slice(5)).sort(), ["01-23", "03-20", "04-15", "05-15", "10-28"]);
  assert.equal(planTitle(by("india"), p), "7 leaves, 31 days off");
  assert.ok(totalOff(best(ownList(by("us"), "0118.0215.0618.1011.1111", null), 10)) < totalOff(best(by("us"), 10)));
});

test("the page: change the list without a script, and everything on it follows", async () => {
  const plain = await get("/time-off/india"), form = plain.body.match(/<form[^>]*id="own"[\s\S]*?<\/form>/)[0];
  assert.match(plain.body, /<title>Long weekends 2027 in India, and which leaves to take/);
  assert.equal((form.match(/name="has"[^>]* checked/g) ?? []).length, by("india").days.filter((d) => ![0, 6].includes(new Date(d.date).getUTCDay())).length, "every weekday holiday, ticked");
  // What the form sends: the ones still ticked, and dates.
  const ticked = [...form.matchAll(/name="has" value="(\d{4})"/g)].map((m) => m[1]).filter((d) => !["0415", "0616"].includes(d));
  const sent = await get(`/time-off/india?list=1&days=7&like=best&${ticked.map((d) => `has=${d}`).join("&")}&day=2027-03-22&day=2027-10-28&day=`);
  assert.equal(sent.status, 302);
  assert.equal(new URL(sent.headers.get("location"), BASE).search, `?days=7&like=best&${LIST}`);
  const { body, headers } = await get(`/time-off/india?days=7&like=best&${LIST}`), text = words(body);
  assert.match(text, /Not on your list: Ram Navami \(Apr 15\) and Muharram \(Jun 16\)\. Added: Holika Dahan \(Mar 22\) and Naraka Chaturdashi \(Oct 28\)\./);
  const kept = LIST.replace("&", "&amp;");
  for (const p of [`/time-off/india.png?days=7&amp;${kept}`, `/time-off/india.png?wide=1&amp;days=7&amp;${kept}`, `/calendar-2027/india?days=7&amp;${kept}`]) assert.ok(body.includes(p), p);
  assert.ok(body.includes(`${kept}&amp;ask=1`), "the link to send keeps it");
  assert.ok(!text.includes("Ram Navami.") && body.includes('href="/time-off/india?days=7"'), "and one tap goes back");
  assert.match(body, /<link rel="canonical" href="[^"]+\/time-off\/india">/); assert.ok(!body.includes("\u2014"));
  for (const [, s] of body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.equal(headers.get("cache-control"), plain.headers.get("cache-control"));
  // Changing the days, or the country, keeps what still makes sense.
  const again = await get(`/time-off?c=india&days=9&like=best&${LIST}`); assert.ok(again.headers.get("location").includes(LIST));
  const moved = await get(`/time-off?c=uk&days=9&like=best&${LIST}`); assert.ok(!moved.headers.get("location").includes("not=") && moved.headers.get("location").includes("also=0322.1028"));
});

test("the picture, the printed calendar and the page for two follow it too", async () => {
  const cal = await get(`/calendar-2027/india?days=7&${LIST}`), svg = await get(`/calendar-2027/india.svg?days=7&${LIST}`), pdf = await get(`/calendar-2027/india.pdf?days=7&${LIST}`);
  const kept = LIST.replace("&", "&amp;");
  for (const end of ["pdf", "svg"]) assert.ok(cal.body.includes(`/calendar-2027/india.${end}?days=7&amp;${kept}`), end);
  assert.match(cal.body, /name="not" value="0415\.0616"/);
  for (const r of [svg, pdf]) { assert.match(r.body, /7 leaves, \d\d days off/); assert.ok(!r.body.includes("Ram Navami") && r.body.includes("Holika Dahan")); }
  const png = async (q) => Buffer.from(await (await fetch(`${BASE}/time-off/india.png?${q}`)).arrayBuffer());
  assert.ok(!(await png("days=7")).equals(await png(`days=7&${LIST}`)));
  const two = words((await get(`/time-off/india?days=7&${LIST}&with=india&their=10&like=best`)).body), abroad = words((await get(`/time-off/india?days=7&${LIST}&with=uk&their=10&like=best`)).body);
  assert.match(two, /for both of you/); assert.ok(!two.includes("Ram Navami.")); assert.match(abroad, /Not on your list/); assert.match(abroad, /UK: /);
});

test("a changed list is counted, and which days never are", () => countingAlone(async () => {
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: "timeoff", step: "list", ref: "" } })).status, 204);
  const { body } = await get(`/time-off/india?${LIST}`), plain = (await get("/time-off/india")).body;
  assert.ok(body.includes('count("list")') && !plain.includes('count("list")'));
  assert.match(words((await get("/privacy")).body), /holidays you change/);
}));
