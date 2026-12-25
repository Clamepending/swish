import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api } from "./helpers.mjs";
import { COUNTRIES, breaks, pathFor, readPath, sharedDays } from "../src/holidays.ts";

// /days-off: the 2027 days off that people in different countries share. The dates are data, so the tests check them against rules.
const by = (slug) => COUNTRIES.find((c) => c.slug === slug), of = (...slugs) => slugs.map(by);
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
let n = 0;
const ip = () => `10.97.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;

test("the dates: real, in order, and on the weekdays the law puts them", () => {
  assert.equal(COUNTRIES.length, 12);
  for (const c of COUNTRIES) {
    const dates = c.days.map((d) => d.date);
    assert.deepEqual(dates, [...new Set(dates)].sort(), c.slug);
    for (const d of dates) assert.ok(/^2027-\d\d-\d\d$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), `${c.slug} ${d}`);
    assert.ok(c.about && c.source && !JSON.stringify(c).includes("\u2014"), c.slug);
  }
  const has = (slug, name, date) => assert.equal(by(slug).days.find((d) => d.name.startsWith(name))?.date, date, `${slug} ${name}`);
  // Easter Sunday is March 28 in 2027, and these all hang off it.
  for (const s of ["uk", "germany", "australia", "new-zealand", "canada", "singapore", "india"]) has(s, "Good Friday", "2027-03-26");
  for (const s of ["uk", "germany", "france", "netherlands", "ireland", "australia", "new-zealand"]) has(s, "Easter Monday", "2027-03-29");
  for (const s of ["germany", "france", "netherlands"]) { has(s, "Ascension Day", "2027-05-06"); has(s, "Whit Monday", "2027-05-17"); }
  assert.ok(!by("us").days.some((d) => /Good Friday|Easter/.test(d.name)) && !by("ireland").days.some((d) => /Good Friday/.test(d.name)));
  has("us", "Memorial Day", "2027-05-31"); has("uk", "Spring bank holiday", "2027-05-31"); has("us", "Thanksgiving", "2027-11-25"); has("canada", "Thanksgiving", "2027-10-11");
  has("mexico", "Labour Day", "2027-05-01"); has("new-zealand", "Matariki", "2027-06-25"); has("india", "Diwali", "2027-10-29"); has("singapore", "Deepavali", "2027-10-28");
  for (const [slug, re] of [["uk", /bank holiday/], ["ireland", /holiday$/], ["mexico", /Constitution|Juárez|Revolution/]]) for (const d of by(slug).days) if (re.test(d.name)) assert.equal(dow(d.date), 1, `${slug} ${d.name}`);
});

test("shared days: weekdays that everyone has, with each country's name for them", () => {
  assert.deepEqual(sharedDays(of("uk", "us")).map((d) => [d.date, d.names]), [["2027-01-01", ["New Year's Day", "New Year's Day"]], ["2027-05-31", ["Spring bank holiday", "Memorial Day"]]]);
  assert.deepEqual(sharedDays(of("france", "germany")).map((d) => d.date), ["2027-01-01", "2027-03-29", "2027-05-06", "2027-05-17"]);
  assert.deepEqual(sharedDays(of("india", "us")).map((d) => d.date), [], "nothing in common on a weekday, and it says so");
});

test("breaks: how long, and how many days of leave each side takes", () => {
  const show = (b) => `${b.start.slice(5)} ${b.end.slice(5)} ${b.days} ${b.leave.join("/")}`;
  const ukus = breaks(of("uk", "us"), "2027-01-02");
  const short = ukus.short.map(show);
  assert.ok(short.includes("05-29 05-31 3 0/0"), short.join(", "));
  assert.ok(short.includes("03-26 03-29 4 0/2"), "Easter: the US takes two days");
  assert.ok(short.includes("07-03 07-05 3 1/0"), "July 5: the UK takes one");
  const defr = breaks(of("france", "germany"), "2027-01-02");
  assert.ok(defr.short.map(show).includes("05-06 05-09 4 1/1"), defr.short.map(show).join(", "));
  for (const c1 of COUNTRIES) for (const c2 of COUNTRIES) if (c1.slug < c2.slug) {
    const b = breaks([c1, c2], "2027-01-02");
    for (const [list, max, min] of [[b.short, 2, 3], [b.weeks, 5, 9]]) {
      assert.ok(list.length, `${c1.slug} ${c2.slug} has something`);
      for (const [i, x] of list.entries()) {
        assert.ok(x.days >= min && Math.max(...x.leave) <= max && (!i || list[i - 1].end < x.start), `${c1.slug} ${c2.slug} ${show(x)}: in order, apart`);
        [c1, c2].forEach((c, k) => { let need = 0; for (let t = Date.parse(x.start); t <= Date.parse(x.end); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (![0, 6].includes(dow(d)) && !c.days.some((h) => h.date === d)) need++; } assert.equal(x.leave[k], need, `${c.slug} ${show(x)}`); });
      }
    }
  }
  assert.ok(breaks(of("uk", "us"), "2027-06-01").short.every((b) => b.start >= "2027-06-01"), "none that are over");
});

test("addresses: one per group, in one order", () => {
  assert.equal(pathFor(of("us", "uk")), "/days-off/uk-and-us");
  assert.deepEqual(readPath("new-zealand-and-germany")?.map((c) => c.slug), ["germany", "new-zealand"]);
  for (const typed of ["uk-us", "us-uk", "us-and-uk"]) assert.equal(pathFor(readPath(typed)), "/days-off/uk-and-us", typed);
  assert.deepEqual(readPath("us-new-zealand-uk")?.map((c) => c.slug), ["new-zealand", "uk", "us"]);
  for (const bad of ["uk-", "uk-us-", "uk-usa", "uk", "uk-and-uk", "uk-and-mars", "", "uk-and-us-and-india-and-france-and-germany-and-mexico-and-canada"]) assert.equal(readPath(bad), null, bad);
});

test("a pair's page answers in the HTML, without a script", async () => {
  const r = await get("/days-off/uk-and-us"), text = r.body.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes("\u2014") && !/noindex/.test(r.body + (r.headers.get("x-robots-tag") ?? "")));
  assert.match(r.body, /<link rel="canonical" href="[^"]+\/days-off\/uk-and-us">/);
  assert.match(r.body, /<title>[^<]*UK[^<]*US[^<]*2027[^<]*<\/title>/);
  assert.match(text, /share 2 public holidays on weekdays in 2027/);
  assert.match(text, /Monday, May 31/); assert.match(text, /Memorial Day/); assert.match(text, /England and Wales/); assert.match(text, /Thanksgiving/);
  for (const [, s] of r.body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.match((await get("/days-off/india-and-us")).body, /don&#39;t share a public holiday on a weekday in 2027/);
});

test("the front page finds the pair without a script, and every pair can be crawled", async () => {
  const hub = await get("/days-off"), sitemap = (await get("/sitemap.xml")).body;
  assert.equal(hub.status, 200);
  const links = new Set([...hub.body.matchAll(/href="(\/days-off\/[a-z-]+)"/g)].map((m) => m[1]));
  assert.equal(links.size, 66);
  for (const l of links) assert.ok(sitemap.includes(`${l}</loc>`), l);
  assert.ok(sitemap.includes("/days-off</loc>"));
  const go = async (path) => { const r = await get(path); return [r.status, r.headers.get("location") && new URL(r.headers.get("location"), BASE).pathname + new URL(r.headers.get("location"), BASE).search]; };
  assert.deepEqual(await go("/days-off?c=us&c=uk"), [302, "/days-off/uk-and-us"]);
  assert.deepEqual(await go("/days-off?c=us&c=uk&ref=home"), [302, "/days-off/uk-and-us?ref=home"]);
  for (const p of ["us-and-uk", "uk-us"]) assert.deepEqual(await go(`/days-off/${p}`), [301, "/days-off/uk-and-us"]);
  assert.match((await get("/days-off?c=us")).body, /Pick at least two/);
  assert.equal((await get("/days-off/uk-and-mars")).status, 404);
  const three = await get("/days-off/germany-and-uk-and-us");
  assert.equal(three.status, 200); assert.match(three.body, /noindex/);
  assert.ok((await get("/")).body.includes("/days-off?ref=home"));
  assert.equal((await fetch(BASE + "/og-days-off.png")).headers.get("content-type"), "image/png");
});

test("the breaks fit a /decide poll, and steps are counted", async () => {
  const { body } = await get("/days-off/canada-and-new-zealand");
  const options = [...body.matchAll(/data-option="([^"]+)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));
  assert.ok(options.length >= 4 && options.every((o) => o.length <= 60) && new Set(options).size === options.length, options.join(" | "));
  const ticked = [...body.matchAll(/data-option="([^"]+)" checked/g)].map((m) => m[1]);
  assert.ok(ticked.length >= 2 && ticked.length <= 3, ticked.join(" | "));
  const made = await api("POST", "/api/decide", { ip: ip(), body: { me: "a".repeat(32), question: "Which break are we all taking?", options: options.slice(0, 6) } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  for (const step of ["home", "pair", "made", "shared"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "daysoff", step } })).status, 204, step);
});
