import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { feedDays, isDay, nextBirthday } from "../src/birthday-days.ts";
import { BIRTHDAY_JS } from "../src/birthday-js.ts";

// /birthdays: what day is your birthday next year, and one link where a group keeps everyone's. No account, and never the year of birth.
const js = new Function(`${BIRTHDAY_JS}; return { onYear, nextBirthday, nights, nextSaturday, daysTo };`)();
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.102.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const make = (body = {}, o = {}) => api("POST", "/api/birthdays", { ip: ip(), body: { me: me(), name: "Maya", month: 7, day: 15, ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/birthdays/${token}`, { ip: ip(), body, ...o });
const get = async (path, base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const plus = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);

test("the next one: today counts, past ones move to next year, and February 29 is the 28th when there isn't one", () => {
  assert.deepEqual([nextBirthday(7, 15, "2027-01-02"), nextBirthday(7, 15, "2027-07-15"), nextBirthday(7, 15, "2027-07-16")], ["2027-07-15", "2027-07-15", "2028-07-15"]);
  assert.deepEqual([nextBirthday(2, 29, "2027-01-01"), nextBirthday(2, 29, "2027-03-01"), nextBirthday(2, 29, "2028-02-28")], ["2027-02-28", "2028-02-29", "2028-02-29"]);
  assert.deepEqual([isDay(2, 29), isDay(2, 30), isDay(4, 31), isDay(12, 31), isDay(0, 1), isDay(1.5, 1), isDay("1", 1)], [true, false, false, true, false, false, false]);
  for (const now of ["2026-12-25", "2027-02-28", "2027-03-01", "2028-02-29"]) for (let d = 0; d < 366; d++) {
    const [m, day] = plus("2028-01-01", d).slice(5).split("-").map(Number);
    assert.equal(js.nextBirthday(m, day, now), nextBirthday(m, day, now), `the page and the calendar agree on ${m}/${day} from ${now}`);
  }
});

test("nights to celebrate: the weekend closest to it and the day itself, never a day that has gone", () => {
  assert.deepEqual(js.nights("2027-07-15", "2027-01-02"), ["2027-07-15", "2027-07-16", "2027-07-17"], "a Thursday");
  assert.deepEqual(js.nights("2027-07-12", "2027-01-02"), ["2027-07-09", "2027-07-10", "2027-07-12"], "a Monday: the weekend before");
  assert.deepEqual(js.nights("2027-07-17", "2027-01-02"), ["2027-07-16", "2027-07-17", "2027-07-23"], "a Saturday");
  assert.deepEqual(js.nights("2027-07-12", "2027-07-11"), ["2027-07-12", "2027-07-16", "2027-07-17"], "too late for the weekend before");
  assert.deepEqual(js.nights("2027-07-12", "2027-07-12"), ["2027-07-16", "2027-07-17", "2027-07-23"], "today: later ones");
  assert.deepEqual([js.onYear(2, 29, 2027), js.nextSaturday(7, 15, 2027), js.nextSaturday(7, 17, 2027), js.daysTo("2027-07-15", "2027-07-01")], ["2027-02-28", 2028, 2032, 14]);
});

test("what goes in the calendar: each birthday, and two weeks before it a nudge to plan", () => {
  assert.deepEqual(feedDays(7, 15, "2027-01-02"), [{ year: 2027, on: "2027-07-15", nudge: "2027-07-01" }]);
  assert.deepEqual(feedDays(1, 10, "2027-01-02").map((x) => [x.on, x.nudge]), [["2027-01-10", "2026-12-27"], ["2028-01-10", "2027-12-27"]]);
  assert.deepEqual(feedDays(12, 20, "2027-01-02").map((x) => x.on), ["2026-12-20", "2027-12-20"], "one just gone stays a while");
});

test("a group: add yourself and others, take over your entry, and only change what's yours", async () => {
  const maya = me(), jo = me(), made = await make({ me: maya, title: "Book club" });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.match(link, /\/birthdays\/[0-9a-f]{16}$/);
  let v = (await act(token, { me: maya, action: "add", name: "Jo", month: 2, day: 29 })).data;
  assert.deepEqual([v.title, v.owner, v.people.map((p) => [p.name, p.month, p.day, p.mine, p.can_remove])], ["Book club", true, [["Jo", 2, 29, false, true], ["Maya", 7, 15, true, true]]]);
  assert.equal(v.share_text, `Book club: when's your birthday? Add it once and we'll all have it in our calendars: ${link}`);
  assert.equal((await act(token, { me: jo, action: "add", name: "Sam", month: 1, day: 1 })).status, 403, "add yourself first");
  v = (await act(token, { me: jo, action: "join", name: "jo", month: 3, day: 1 })).data;
  assert.deepEqual([v.people.length, v.people[0].name, v.people[0].month, v.people[0].mine, v.owner], [2, "jo", 3, true, false]);
  assert.equal((await act(token, { me: me(), action: "join", name: "MAYA", month: 1, day: 2 })).data.code, "name_taken");
  v = (await act(token, { me: jo, action: "join", name: "Jo", month: 3, day: 2 })).data;
  assert.deepEqual([v.people.length, v.people[0].day], [2, 2], "again changes yours");
  assert.equal((await act(token, { me: jo, action: "remove", id: v.people[1].id })).status, 403);
  assert.equal((await act(token, { me: jo, action: "end" })).status, 403);
  assert.ok(!/hash|added_by/.test(JSON.stringify(v)));
  const looked = await act(token, { me: me() });
  assert.deepEqual([looked.data.me, looked.data.people.length], [null, 2]);
  assert.deepEqual((await act(token, { me: maya, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(token, { me: maya })).status, (await get(`/birthdays/${token}`)).status, (await get(`/birthdays/${token}.ics`)).status], [404, 404, 404]);
});

test("the calendar: birthdays and nudges, with the link that plans it", async () => {
  const soon = plus(today, 40), [, mo, d] = soon.split("-").map(Number), made = await make({ month: mo, day: d, name: "Zoë", title: "Book club; ours" }), { token, link } = made.data;
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const r = await get(`/birthdays/${token}.ics?s=0011aabb`), body = r.body.replace(/\r\n[ \t]/g, ""), id = (await act(token, { me: me() })).data.people[0].id;
  assert.match(r.headers.get("content-type"), /^text\/calendar/);
  assert.ok(body.startsWith("BEGIN:VCALENDAR\r\n") && body.endsWith("END:VCALENDAR\r\n"));
  assert.ok(body.includes("SUMMARY:Zoë's birthday\r\n") && body.includes("X-WR-CALNAME:Birthdays: Book club\\; ours") && body.includes(`DTSTART;VALUE=DATE:${soon.replace(/-/g, "")}`));
  assert.ok(body.includes("SUMMARY:Zoë's birthday is in 2 weeks. Plan something?") && body.includes(`DTSTART;VALUE=DATE:${plus(soon, -14).replace(/-/g, "")}`));
  assert.ok(body.includes(`URL:${link}#plan-${id}`));
  assert.ok(r.body.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [[{ name: "" }, /first name/], [{ me: "no" }, /"me"/], [{ month: 2, day: 30 }, /real day/], [{ month: "7" }, /real day/], [{ day: undefined }, /real day/], [{ title: "see www.x.com" }, /web address/], [{ title: "x".repeat(61) }, /too long/]]) {
    const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.data.error, re);
  }
  const maya = me(), { token } = (await make({ me: maya })).data;
  assert.equal((await act(token, { me: maya, action: "dance" })).status, 400);
  assert.equal((await act(token, { me: maya, action: "remove" })).status, 400);
  const all = await Promise.all(Array.from({ length: 101 }, (_, i) => act(token, { me: me(), action: "join", name: `P ${i}`, month: 1, day: 1 })));
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 409).length], [99, 2], "100 people");
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((x) => x === 201), got[10]], [true, 429]);
});

test("the pages: found by search, linked from others, private, and safe with odd words", async () => {
  const hub = await get("/birthdays"), s = (await make({ title: "</script><b>x" })).data, page = await get(`/birthdays/${s.token}`), gone = await get(`/birthdays/${"0".repeat(16)}`);
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<h1>What day is your birthday in 20\d\d\?<\/h1>/);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-birthdays\.png/.test(hub.body));
  assert.ok((await get("/sitemap.xml")).body.includes("/birthdays</loc>"));
  for (const [path, ref] of [["/", "home"], ["/club", "club"], ["/sealed", "sealed"]]) assert.ok((await get(path)).body.includes(`/birthdays?ref=${ref}`), path);
  assert.equal((await fetch(BASE + "/og-birthdays.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/birthdays/);
  assert.ok(page.status === 200 && !page.body.includes("</script><b>x") && !page.body.includes("\u2014"));
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.ok(!/<(title|meta)[^>]*[^<]*Maya/.test(page.body), "nobody's name in the preview");
  assert.deepEqual([gone.status, /doesn't work any more/.test(gone.body)], [404, true]);
});

test("counted: made, joined, a third person, a calendar, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, ref = "test-bday", read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), maya = me(), { token } = (await make({ me: maya, ref }, s)).data;
  await act(token, { me: me(), action: "join", name: "Jo", month: 1, day: 2, ref }, s);
  for (const name of ["Sam", "Al"]) await act(token, { me: maya, action: "add", name, month: 1, day: 3, ref }, s);
  for (let i = 0; i < 2; i++) await fetch(`${STATS_BASE}/birthdays/${token}.ics?s=0011aabb&ref=${ref}`);
  for (const step of ["home", "answered", "told", "link", "shared", "plan", "poll"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "birthdays", step, ref } })).status, 204);
  const is = await read(), up = (k) => (is[`birthdays ${k} ${ref}`] ?? 0) - (was[`birthdays ${k} ${ref}`] ?? 0);
  assert.deepEqual(["home", "answered", "told", "link", "shared", "plan", "poll", "made", "joined", "three", "calendar"].map(up), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
}));
