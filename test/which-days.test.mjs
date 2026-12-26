import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { DAYS_JS } from "../src/which-days-js.ts";

// /which-days: everyone marks whole days on one calendar, and it says which day, weekend or run of nights suits the most people. No account.
const js = new Function(`${DAYS_JS}; return { best, daysFrom, span };`)();
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.104.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const day = (k) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
const bits = (len, ...on) => Array.from({ length: len }, (_, i) => (on.includes(i) ? "1" : "0")).join("");
const make = (body = {}, o = {}) => api("POST", "/api/which-days", { ip: ip(), body: { me: me(), name: "Maya", title: "Cabin trip", first: day(1), last: day(10), length: 2, days: bits(10, 0, 1, 2), ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/which-days/${token}`, { ip: ip(), body: { me: me(), ...body }, ...o });
const get = async (path, base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("the best dates: most people first, then soonest, and only ones that are still to come", () => {
  const p = (name, days) => ({ name, days }), first = "2027-02-01"; // a Monday
  const got = (people, len, today = "2027-01-01", weekend = false) => js.best(people, first, len, weekend, today).map((b) => [b.start, b.end, b.can.join(), b.not.join()]);
  assert.deepEqual(got([p("Maya", "11100"), p("Jo", "01100")], 1), [["2027-02-02", "2027-02-02", "Maya,Jo", ""], ["2027-02-03", "2027-02-03", "Maya,Jo", ""], ["2027-02-01", "2027-02-01", "Maya", "Jo"]]);
  assert.deepEqual(got([p("Maya", "11100"), p("Jo", "01100")], 2), [["2027-02-02", "2027-02-03", "Maya,Jo", ""]], "two days in a row: overlapping runners-up are left out");
  assert.deepEqual(got([p("Maya", "11100"), p("Jo", "00000")], 3), [["2027-02-01", "2027-02-03", "Maya", "Jo"]]);
  assert.deepEqual(got([p("Maya", "11111")], 6), [], "longer than the calendar");
  assert.deepEqual(got([p("Maya", "00000")], 1), [], "nobody can");
  assert.deepEqual(got([p("Maya", "11100")], 1, "2027-02-03"), [["2027-02-03", "2027-02-03", "Maya", ""]], "gone days don't count, today does");
  assert.deepEqual(got([p("Maya", "11111111111111")], 2, "2027-01-01", true), [["2027-02-06", "2027-02-07", "Maya", ""], ["2027-02-13", "2027-02-14", "Maya", ""]], "weekends are Saturday and Sunday");
  assert.deepEqual(js.daysFrom("2027-02-27", "2027-03-01"), ["2027-02-27", "2027-02-28", "2027-03-01"]);
  assert.deepEqual([js.span("2027-02-06", "2027-02-06"), js.span("2027-02-06", "2027-02-07"), js.span("2027-02-27", "2027-03-01")], ["Sat, Feb 6", "Sat, Feb 6 to Sun, Feb 7", "Sat, Feb 27 to Mon, Mar 1"]);
});

test("a group: add your days, change them, and only what's yours", async () => {
  const maya = me(), jo = me(), made = await make({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.match(link, /\/which-days\/[0-9a-f]{16}$/);
  let v = (await act(token, { me: jo, action: "save", name: "Jo", days: bits(10, 1, 2) })).data;
  assert.deepEqual([v.title, v.first, v.last, v.length, v.weekend, v.owner, v.picked], ["Cabin trip", day(1), day(10), 2, false, false, null]);
  assert.deepEqual(v.people.map((p) => [p.name, p.days, p.mine, p.can_remove]), [["Maya", bits(10, 0, 1, 2), false, false], ["Jo", bits(10, 1, 2), true, true]]);
  v = (await act(token, { me: jo, action: "save", name: "Joanna", days: bits(10, 5) })).data;
  assert.deepEqual(v.people.map((p) => [p.name, p.days]), [["Maya", bits(10, 0, 1, 2)], ["Joanna", bits(10, 5)]]);
  assert.equal((await act(token, { action: "save", name: "maya", days: bits(10) })).data.code, "name_taken");
  assert.equal((await act(token, { me: jo, action: "remove", id: v.people[0].id })).status, 403);
  assert.equal((await act(token, { me: jo, action: "pick", start: day(2) })).status, 403);
  assert.equal((await act(token, { me: jo, action: "end" })).status, 403);
  assert.equal((await act(token, { me: maya, action: "remove", id: v.people[1].id })).data.people.length, 1);
  assert.ok(!/hash/.test(JSON.stringify(v)));
  assert.deepEqual((await act(token, { me: maya, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(token, {})).status, (await get(`/which-days/${token}`)).status], [404, 404]);
});

test("settled: whoever made it picks the dates, and everyone gets them for their calendar", async () => {
  const maya = me(), { token, link } = (await make({ me: maya })).data;
  assert.equal((await get(`/which-days/${token}.ics`)).status, 404, "nothing to put in a calendar yet");
  for (const start of [day(0), day(10), "2027-13-01", null]) assert.equal((await act(token, { me: maya, action: "pick", start })).status, 400, String(start));
  const v = (await act(token, { me: maya, action: "pick", start: day(2) })).data;
  assert.equal(v.picked, day(2));
  const r = await get(`/which-days/${token}.ics`), body = r.body.replace(/\r\n[ \t]/g, "");
  assert.match(r.headers.get("content-type"), /^text\/calendar/);
  assert.ok(body.includes("SUMMARY:Cabin trip\r\n") && body.includes(`DTSTART;VALUE=DATE:${day(2).replace(/-/g, "")}`) && body.includes(`DTEND;VALUE=DATE:${day(4).replace(/-/g, "")}`) && body.includes(`URL:${link}`), "two days, and the end isn't one of them");
  assert.equal((await act(token, { me: maya, action: "unpick" })).data.picked, null);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [[{ name: "" }, /first name/], [{ me: "no" }, /"me"/], [{ first: "2027-02-30" }, /real date/], [{ last: day(0) }, /after/], [{ last: day(300), days: "1".repeat(300) }, /6 months/], [{ first: day(-9) }, /to come/], [{ first: day(420), last: day(421), days: "11" }, /to come/],
    [{ length: 0 }, /length/], [{ length: 15 }, /length/], [{ length: 11 }, /length/], [{ length: "2" }, /length/], [{ days: "11" }, /"days"/], [{ days: "2".repeat(10) }, /"days"/], [{ title: "see www.x.com" }, /web address/], [{ weekend: "yes" }, /weekend/]]) {
    const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80)); assert.match(r.data.error, re);
  }
  assert.equal((await make({ weekend: true, length: 7 })).data.token.length, 16, "a weekend is always two days");
  const { token } = (await make()).data;
  assert.equal((await act(token, { action: "dance" })).status, 400);
  assert.equal((await act(token, { action: "save", name: "Jo", days: "1" })).status, 400);
  const all = await Promise.all(Array.from({ length: 51 }, (_, i) => act(token, { action: "save", name: `P ${i}`, days: bits(10, 1) })));
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 409).length], [49, 2], "50 people");
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((x) => x === 201), got[10]], [true, 429]);
});

test("the pages: found by search, linked from the pages about polls, private, and safe with odd words", async () => {
  const hub = await get("/which-days"), s = (await make({ title: "</script><b>x" })).data, page = await get(`/which-days/${s.token}`), gone = await get(`/which-days/${"0".repeat(16)}`);
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<h1>Find the dates that work for everyone<\/h1>/);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-which-days\.png/.test(hub.body) && /<link rel="canonical" href="[^"]+\/which-days">/.test(hub.body));
  assert.ok((await get("/sitemap.xml")).body.includes("/which-days</loc>"));
  for (const path of ["/", "/plan/weekend-trip-poll", "/plan/when2meet-alternative", "/whos-off"]) assert.ok((await get(path)).body.includes('href="/which-days"'), path);
  assert.equal((await fetch(BASE + "/og-which-days.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/which-days/);
  assert.ok(page.status === 200 && !page.body.includes("</script><b>x") && !page.body.includes("\u2014"));
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.ok(!/<(title|meta)[^>]*[^<]*Maya/.test(page.body), "nobody's name in the preview");
  assert.deepEqual([gone.status, /doesn't work any more/.test(gone.body)], [404, true]);
});

test("counted: made, joined, a third person, dates picked, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, ref = "test-days", read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), maya = me(), jo = me(), { token } = (await make({ me: maya, ref }, s)).data;
  for (const [who, name] of [[jo, "Jo"], [jo, "Jo"], [me(), "Sam"], [me(), "Al"]]) await act(token, { me: who, action: "save", name, days: bits(10, 1), ref }, s);
  for (let i = 0; i < 2; i++) await act(token, { me: maya, action: "pick", start: day(2), ref }, s);
  for (const step of ["home", "marked", "link", "shared"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "whichdays", step, ref } })).status, 204);
  const is = await read(), up = (k) => (is[`whichdays ${k} ${ref}`] ?? 0) - (was[`whichdays ${k} ${ref}`] ?? 0);
  assert.deepEqual(["home", "marked", "link", "shared", "made", "joined", "three", "picked"].map(up), [1, 1, 1, 1, 1, 3, 1, 1]);
}));
