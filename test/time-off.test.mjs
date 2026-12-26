import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, planLeave } from "../src/holidays.ts";

// /time-off: which days of leave to take in 2027, for one person, then for two together. The plan is worked out from the address; nothing is kept.
const by = (slug) => COUNTRIES.find((c) => c.slug === slug), who = (...l) => l.map(([slug, days]) => ({ country: by(slug), days }));
const FROM = "2027-01-01", LIVE = new Date(Date.now() + 864e5).toISOString().slice(0, 10), STYLES = ["best", "weekends", "weeks"];
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const at = (r) => { const u = new URL(r.headers.get("location"), BASE); return [r.status, u.pathname + u.search]; };
let n = 0;
const ip = () => `10.98.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const workdays = (c, b) => { const l = []; for (let t = Date.parse(b.start); t <= Date.parse(b.end); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (![0, 6].includes(new Date(t).getUTCDay()) && !c.days.some((h) => h.date === d)) l.push(d); } return l; };

test("a plan never takes more leave than you have, and names exactly the working days to take", () => {
  for (const c of COUNTRIES) for (const like of STYLES) for (const days of [1, 4, 10, 25, 30]) {
    const p = planLeave(who([c.slug, days]), FROM, like), tag = `${c.slug} ${like} ${days}`;
    assert.ok(p.used[0] <= days && p.used[0] > 0, `${tag}: uses ${p.used[0]}`);
    assert.equal(p.used[0], p.breaks.reduce((s, b) => s + b.leave[0], 0), tag);
    p.breaks.forEach((b, i) => {
      assert.deepEqual(b.take[0], workdays(c, b), tag);
      assert.equal(b.leave[0], b.take[0].length, tag);
      assert.equal(b.days, (Date.parse(b.end) - Date.parse(b.start)) / 864e5 + 1, tag);
      assert.ok(b.leave[0] > 0 && (!i || Date.parse(b.start) - Date.parse(p.breaks[i - 1].end) >= 6 * 864e5), `${tag}: a week of work in between`);
    });
    for (const f of p.free) assert.ok(f.days >= 3 && !workdays(c, f).length && p.breaks.every((b) => b.end < f.start || b.start > f.end), tag);
  }
});

test("a plan finds the well-known good ones", () => {
  const show = (p) => p.breaks.map((b) => `${b.start.slice(5)} ${b.end.slice(5)} ${b.days}/${b.leave.join("-")}`);
  assert.ok(show(planLeave(who(["uk", 7]), FROM, "weeks")).includes("03-20 03-29 10/4"), "four days before Easter make ten");
  assert.deepEqual(show(planLeave(who(["us", 1]), FROM, "weekends")), ["11-25 11-28 4/1"], "the day after Thanksgiving, not after Veterans Day, when many people work");
  assert.ok(show(planLeave(who(["germany", 1]), FROM, "weekends")).includes("05-06 05-09 4/1"), "the Friday after Ascension Day");
  assert.ok(planLeave(who(["uk", 25]), FROM, "weeks").breaks.every((b) => b.days >= 9));
  assert.ok(planLeave(who(["uk", 25]), FROM, "weekends").breaks.every((b) => b.days <= 5));
  const uk = planLeave(who(["uk", 15]), FROM, "best");
  assert.ok(uk.off >= 37 && show(uk).includes("12-25 01-02 9/3"), `three days after Christmas make nine: ${show(uk)}`);
  for (const b of planLeave(who(["uk", 30]), FROM, "best").breaks) assert.ok(by("uk").days.some((h) => h.date >= b.start && h.date <= b.end), "never an ordinary week: leave is left over instead");
  assert.ok(planLeave(who(["uk", 2]), FROM, "weeks").breaks.length, "too few days for a week still gets something");
  assert.ok(planLeave(who(["uk", 10]), "2027-06-01", "best").breaks.every((b) => b.start >= "2027-06-01"), "none that are over");
});

test("two people: within what each has, and never more than either could do alone", () => {
  for (const [a, b] of [[["uk", 15], ["us", 5]], [["germany", 30], ["india", 12]], [["uk", 20], ["uk", 8]], [["mexico", 6], ["new-zealand", 20]]]) for (const like of STYLES) {
    const p = planLeave(who(a, b), FROM, like), tag = `${a} ${b} ${like}`;
    assert.ok(p.breaks.length, tag);
    [a, b].forEach(([slug, days], i) => { assert.ok(p.used[i] <= days, tag); for (const x of p.breaks) assert.deepEqual(x.take[i], workdays(by(slug), x), tag); });
  }
  const same = planLeave(who(["uk", 20], ["uk", 8]), FROM, "best"), alone = planLeave(who(["uk", 8]), FROM, "best");
  assert.deepEqual(same.breaks.map((b) => b.start), alone.breaks.map((b) => b.start), "in one country, whoever has less decides");
});

test("one person's page: the plan is in the HTML, with the days to ask for", async () => {
  const r = await get("/time-off/uk?days=15"), text = words(r.body), p = planLeave(who(["uk", 15]), LIVE, "best");
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes("\u2014"));
  assert.match(r.body, /<link rel="canonical" href="[^"]+\/time-off\/uk">/);
  const all = p.off + p.free.reduce((n, b) => n + b.days, 0);
  assert.ok(text.includes(`${p.used[0]} days of leave, ${all} days off`), "with the long weekends you have anyway");
  if (p.free.length) assert.ok(text.includes(`${p.off} of them in `), "and how many are in breaks you book");
  assert.equal((r.body.match(/data-break=/g) ?? []).length, p.breaks.length);
  assert.match(text, /England and Wales/); assert.match(text, /GOV\.UK/);
  for (const [, s] of r.body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.ok(!/noindex/.test((await get("/time-off/uk")).body), "the plain page can be found");
});

test("the link to send asks the other person, and their answer shows both, all without a script", async () => {
  const mine = await get("/time-off/uk?days=15&like=weeks");
  const wa = new URL(mine.body.match(/href="(https:\/\/wa\.me\/[^"]+)"/)[1].replace(/&amp;/g, "&")).searchParams.get("text"), link = new URL(wa.match(/https?:\/\/\S+$/)[0]);
  assert.deepEqual([link.pathname, link.search], ["/time-off/uk", "?days=15&like=weeks&ask=1&ref=friend"]);
  const asked = await get(link.pathname + link.search), text = words(asked.body);
  assert.equal(asked.status, 200);
  assert.match(asked.body, /noindex/); assert.match(text, /15 days of leave/); assert.match(text, /Where do you live/);
  const form = asked.body.match(/<form[\s\S]*?<\/form>/)[0], hidden = Object.fromEntries([...form.matchAll(/type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual([form.match(/action="([^"]+)"/)[1], hidden], ["/time-off/uk", { days: "15", like: "weeks", ref: "friend" }]);
  const both = await get("/time-off/uk?days=15&like=weeks&ref=friend&with=us&their=10"), p = planLeave(who(["uk", 15], ["us", 10]), LIVE, "weeks");
  assert.equal(both.status, 200);
  assert.match(both.body, /noindex/); assert.match(words(both.body), new RegExp(`${p.off} days off together`));
  assert.match(words(both.body), /with=us&their=10&ref=both/, "the way back is counted apart from the way there");
  const options = [...both.body.matchAll(/data-option="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(options.length, p.breaks.length + p.free.length);
  assert.ok(options.every((o) => o.length <= 60) && new Set(options).size === options.length, "they fit a poll");
});

test("the front page finds the country without a script, and odd addresses are handled", async () => {
  const hub = await get("/time-off"), sitemap = (await get("/sitemap.xml")).body;
  assert.equal(hub.status, 200);
  for (const c of COUNTRIES) { assert.ok(hub.body.includes(`href="/time-off/${c.slug}"`), c.slug); assert.ok(sitemap.includes(`/time-off/${c.slug}</loc>`), c.slug); }
  assert.ok(sitemap.includes("/time-off</loc>"));
  assert.deepEqual(at(await get("/time-off?c=uk&days=15&like=best&ref=home")), [302, "/time-off/uk?days=15&like=best&ref=home"]);
  assert.deepEqual(at(await get("/time-off/usa?days=9")), [301, "/time-off/us?days=9"]);
  assert.equal((await get("/time-off/mars")).status, 404);
  assert.match(words((await get("/time-off?c=&days=15")).body), /Pick a country/);
  for (const q of ["days=0", "days=-3", "days=999", "days=abc", "days=1.5", "like=nope", "with=mars&their=5", "with=us&their=%3Cb%3E", "days=%22%3E%3Cscript%3E"]) {
    const r = await get(`/time-off/uk?${q}`);
    assert.equal(r.status, 200, q); assert.ok(!r.body.includes('"><script') && !r.body.includes("<b>\""), q);
  }
  assert.match(words((await get("/time-off/uk?days=999")).body), /1 to 30/);
  assert.ok((await get("/")).body.includes('href="/time-off"') && (await get("/days-off")).body.includes('href="/time-off"'));
  assert.equal((await fetch(BASE + "/og-time-off.png")).headers.get("content-type"), "image/png");
});

test("an assistant gets the same plan, with a page and a message to send", async () => {
  const ask = (q) => api("GET", `/api/time-off${q}`, { ip: ip() });
  const one = await ask("?country=England&days=15"), p = planLeave(who(["uk", 15]), LIVE, "best");
  assert.equal(one.status, 200, JSON.stringify(one.data));
  assert.deepEqual([one.data.year, one.data.people, one.data.days_off], [2027, [{ country: "UK", leave_days: 15, used: p.used[0] }], p.off]);
  assert.deepEqual(one.data.breaks.map((b) => [b.start, b.end, b.take_off]), p.breaks.map((b) => [b.start, b.end, { UK: b.take[0] }]));
  assert.ok(one.data.breaks.at(-1).holidays.every((h) => !/, moved/.test(h)) && !one.data.breaks.some((b) => b.holidays.some((h) => h.startsWith("UK:"))));
  assert.match(one.data.page, /\/time-off\/uk\?days=15&like=best&ref=assistant$/);
  assert.match(one.data.share_text, /\/time-off\/uk\?days=15&like=best&ask=1&ref=friend$/);
  const two = await ask("?country=uk&days=15&with_country=usa&their_days=10&like=weeks");
  assert.deepEqual(two.data.people.map((x) => [x.country, x.leave_days]), [["UK", 15], ["US", 10]]);
  assert.match(two.data.page, /\/time-off\/uk\?days=15&like=weeks&with=us&their=10&ref=assistant$/);
  assert.deepEqual((await ask("?country=uk&days=20&with_country=uk&their_days=8")).data.breaks[0].take_off, { you: planLeave(who(["uk", 8]), LIVE, "best").breaks[0].take[0], them: planLeave(who(["uk", 8]), LIVE, "best").breaks[0].take[0] });
  for (const [q, re] of [["", /country/], ["?country=Atlantis&days=5", /Atlantis.*Australia/], ["?country=uk", /days/], ["?country=uk&days=99", /1 to 30/], ["?country=uk&days=5&like=x", /best, weekends or weeks/], ["?country=uk&days=5&with_country=us", /their_days/]]) {
    const r = await ask(q);
    assert.equal(r.status, 400, q); assert.match(r.data.error, re, q);
  }
  const tool = await (await fetch(BASE + "/mcp", { method: "POST", headers: { "content-type": "application/json", "user-agent": "some-agent/1.0", "cf-connecting-ip": ip() }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "plan_time_off", arguments: { country: "UK", days: 15, with_country: "US", their_days: 10, like: "weeks" } } }) })).json();
  assert.deepEqual(tool.result.structuredContent.breaks, two.data.breaks);
});

test("each step is counted, and nothing about who", () => countingAlone(async () => {
  const stats = async () => { const d = (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data; return Object.fromEntries(d.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n])); };
  const before = await stats(), steps = ["home", "plan", "invited", "both", "made", "shared"];
  for (const step of steps) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "timeoff", step, ref: "friend" } })).status, 204, step);
  await api("GET", "/api/time-off?country=uk&days=5", { base: STATS_BASE, ip: ip() });
  const now = await stats();
  for (const k of [...steps.map((s) => `timeoff ${s} friend`), "timeoff asked "]) assert.equal((now[k] ?? 0) - (before[k] ?? 0), 1, k);
}));

test("countries that ask for long weekends: that's the title, and every page lists the ones that take no leave", async () => {
  const ph = await get("/time-off/philippines"), za = await get("/time-off/south-africa"), uk = await get("/time-off/uk?days=25");
  assert.match(ph.body, /<title>Long weekends 2027 in the Philippines, and how to maximize your leave/);
  assert.match(za.body, /<title>Long weekends 2027 in South Africa, and how to maximise your leave/);
  assert.match(uk.body, /<title>How to maximise your annual leave in 2027: UK/);
  // Worked out by hand from the lists.
  const free = (slug) => planLeave(who([slug, 0]), FROM, "best").free.map((b) => `${b.start.slice(5)} ${b.end.slice(5)}`);
  assert.deepEqual(free("philippines"), ["01-01 01-03", "03-25 03-28", "04-09 04-11", "08-28 08-30", "10-30 11-02", "12-24 12-26", "12-30 01-02"]);
  assert.deepEqual(free("south-africa"), ["01-01 01-03", "03-20 03-22", "03-26 03-29", "08-07 08-09", "09-24 09-26", "12-25 12-27"]);
  for (const [r, slug] of [[ph, "philippines"], [za, "south-africa"], [uk, "uk"]]) {
    const listed = words(r.body).match(/Long weekends that take no leave: (.*?)\. /)?.[1].split("; ") ?? [];
    assert.equal(listed.length, planLeave(who([slug, 0]), LIVE, "best").free.length, `${slug}: also the ones this plan makes longer`);
  }
  assert.match(words(ph.body), /Thu, Dec 30 to Sun, Jan 2/);
  assert.match(words(ph.body), /Eid/);
});
