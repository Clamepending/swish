import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE } from "./helpers.mjs";
import { COUNTRIES } from "../src/holidays.ts";
import { arriveAt } from "../src/arrive-at.ts";
import { planLeave } from "../src/holidays.ts";

// Someone who scans the code in a leave video, or types the address on a picture, gets a plan for where they are, not an empty form.
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, to: r.headers.get("location"), cache: r.headers.get("cache-control"), body: await r.text() }; };

test("from a video or a picture: the plan for their country, with the days the video used", () => {
  assert.equal(arriveAt("ytleave", "us"), "/time-off/us?days=15&ref=ytleave");
  assert.equal(arriveAt("ytleave", "uk"), "/time-off/uk?days=25&ref=ytleave");
  assert.equal(arriveAt("picture", "south-africa"), "/time-off/south-africa?days=15&ref=picture");
  assert.equal(arriveAt("yv-code", "india"), "/time-off/india?days=10&ref=yv-code");
  for (const ref of ["yt-leave", "yv-all", "yv-channel"]) assert.ok(arriveAt(ref, "us"), ref);
  for (const c of COUNTRIES) assert.match(arriveAt("ytleave", c.slug), new RegExp(`^/time-off/${c.slug}\\?days=\\d+&ref=ytleave$`));
});

test("everyone else keeps the form: no ref, our own links, and countries we don't have", () => {
  for (const [ref, slug] of [["", "us"], ["footer", "us"], ["timeoff", "us"], ["home", "us"], ["ytleave", undefined], ["ytleavex", "us"]]) assert.equal(arriveAt(ref, slug), undefined, `${ref} ${slug}`);
});

test("on the site: never kept by a cache, and the plain page is still the form", async () => {
  const r = await get("/time-off?ref=ytleave");
  // The local server says where this computer is. Where we don't have the country, the form is right.
  if (r.status === 302) { assert.match(new URL(r.to, BASE).pathname + new URL(r.to, BASE).search, /^\/time-off\/[a-z-]+\?days=\d+&ref=ytleave$/); assert.equal(r.cache, "no-store"); } else assert.match(r.body, /Pick a country/);
  const plain = await get("/time-off");
  assert.equal(plain.status, 200); assert.match(plain.body, /Pick a country/);
});

test("your own number of days is right under the total, and another country is one tap away", async () => {
  const { body } = await get("/time-off/us?days=15&like=weekends&not=1111&ref=ytleave"), form = body.match(/<form[^>]*id="quick"[\s\S]*?<\/form>/)?.[0] ?? "";
  assert.ok(form, "there's a form"); assert.ok(body.indexOf('id="quick"') < body.indexOf('class="list"'), "above the list of breaks");
  assert.match(form, /action="\/time-off\/us" method="get"/); assert.match(form, /name="days"[^>]*value="15"/);
  for (const [k, v] of [["like", "weekends"], ["not", "1111"], ["ref", "ytleave"]]) assert.ok(form.includes(`name="${k}" value="${v}"`), `keeps ${k}`);
  assert.match(form, /<label for="q-days">/); assert.match(form, /href="\/time-off">Another country</);
  const ids = [...body.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length, "no id twice");
  assert.ok(!body.includes("\u2014"));
  assert.ok(!/id="quick"/.test((await get("/time-off/us?days=15&with=uk&their=20")).body), "not where two people's plans are shown");
  assert.match((await get("/privacy")).body, /which country your connection is in/);
});

test("from a video about India: the plan that video showed", async () => {
  for (const ref of ["ytlist", "yt-list"]) {
    const r = await get(`/time-off/india?ref=${ref}`);
    assert.deepEqual([r.status, new URL(r.to, BASE).pathname + new URL(r.to, BASE).search, r.cache], [302, `/time-off/india?days=10&like=weekends&ref=${ref}`, "no-store"]);
    assert.equal((await get(r.to.replace(/^https?:\/\/[^/]+/, ""))).status, 200, "and stops there");
  }
  // The two optional holidays are picked from what's still to come, so this one goes on to a second address.
  for (const ref of ["ytindia", "yt-india"]) {
    const r = await get(`/time-off/india?ref=${ref}`), to = new URL(r.to, BASE);
    assert.equal(to.pathname + to.search, `/time-off/india?pick=1&days=10&ref=${ref}`);
    const last = await get(to.pathname + to.search), q = new URL(last.to, BASE).searchParams;
    assert.deepEqual([last.status, q.get("days"), q.get("ref"), q.has("pick")], [302, "10", ref, false]);
  }
  for (const path of ["/time-off/india", "/time-off/india?ref=friend", "/time-off/india?ref=ytlist&days=12", "/time-off/uk?ref=ytlist"]) assert.equal((await get(path)).status, 200, path);
});

test("the ten long weekends in the India video are the ten on the page", () => {
  const plan = planLeave([{ country: COUNTRIES.find((c) => c.slug === "india"), days: 10 }], "2026-12-27", "weekends");
  const page = [...plan.free, ...plan.breaks].sort((a, b) => (a.start < b.start ? -1 : 1)).map((b) => [b.start.slice(5), b.end.slice(5)]);
  const video = [["01-23", "01-26"], ["03-06", "03-10"], ["03-20", "03-23"], ["03-26", "03-28"], ["04-17", "04-19"], ["05-15", "05-17"], ["05-20", "05-23"], ["06-12", "06-16"], ["08-21", "08-25"], ["10-29", "10-31"]];
  assert.equal(page.length, 10);
  video.forEach(([a, b], i) => assert.ok(page[i][0] <= a && b <= page[i][1], `${a} to ${b} is in ${page[i]}`));
});
