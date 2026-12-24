import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api } from "./helpers.mjs";
import { offerWalls, stepWall } from "../src/club-time.ts";

// /club: a group that meets again and again has one calendar address. The next date is in it, or a poll to pick one.
// What happens as time passes is in open-links.test.mjs, on the server whose database may be edited.
let n = 0;
const ip = () => `10.95.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const make = (body = {}, opts = {}) => api("POST", "/api/club", { ip: ip(), body: { name: "Maya", what: "Book club", first: `${day(9)}T19:00`, timezone: "America/New_York", every: "month", ...body }, ...opts });
const on = (token, body = {}, opts = {}) => api("POST", `/api/club/${token}`, { ip: ip(), body, ...opts });
const get = async (path, base = BASE, headers = { accept: "text/html" }) => { const r = await fetch(base + path, { headers }); return { status: r.status, type: r.headers.get("content-type"), body: await r.text() }; };
const feed = async (token, base, id = "") => { const r = await get(`/club/${token}.ics${id && `?s=${id}`}`, base, {}); return { ...r, body: r.body.replace(/\r\n[ \t]/g, "") }; };
const pollOf = (text) => text.match(/\/g\/([0-9a-f]{32})/)?.[1];

test("the next usual day: the same weekday of the month, or two weeks on, at the same time", () => {
  assert.equal(stepWall("2027-01-14T19:00", "month"), "2027-02-11T19:00", "second Thursday");
  assert.equal(stepWall("2027-03-04T19:00", "month"), "2027-04-01T19:00", "first Thursday");
  assert.equal(stepWall("2027-04-01T19:00", "month"), "2027-05-06T19:00", "first Thursday, five weeks on");
  assert.equal(stepWall("2027-01-29T19:00", "month"), "2027-02-26T19:00", "a fifth Friday becomes the last one");
  assert.equal(stepWall("2026-12-24T18:30", "2weeks"), "2027-01-07T18:30");
  assert.deepEqual(offerWalls("2027-02-11T19:00", "month"), ["2027-02-11T19:00", "2027-02-12T19:00", "2027-02-18T19:00"]);
  assert.deepEqual(offerWalls("2027-01-07T18:30", "2weeks"), ["2027-01-07T18:30", "2027-01-08T18:30", "2027-01-09T18:30"]);
});

test("a club whose next date is set: it's in the calendar everyone adds, and whoever runs it can move it", async () => {
  const made = await make({ first: "2027-01-14T19:00" });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link, private_link } = made.data, run = private_link.split("#run=")[1];
  assert.ok(link.endsWith(`/club/${token}`) && private_link === `${link}#run=${run}` && /^[0-9a-f]{32}$/.test(run));
  const f = await feed(token);
  assert.match(f.type, /^text\/calendar/);
  for (const line of ["X-WR-CALNAME:Book club", "SUMMARY:Book club", "DTSTART:20270115T000000Z", "DTEND:20270115T020000Z", "SEQUENCE:0", "REFRESH-INTERVAL;VALUE=DURATION:PT6H"]) assert.ok(f.body.includes(`\r\n${line}\r\n`), line);
  assert.ok(f.body.includes(`URL:${link}`) && !f.body.includes(run) && !f.body.includes("Maya"));
  const v = (await on(token)).data;
  assert.deepEqual([v.what, v.next.start, v.poll, v.runs], ["Book club", "2027-01-15T00:00:00.000Z", null, false]);
  assert.equal((await on(token, { move: "2027-01-16T19:00" })).status, 403);
  assert.equal((await on(token, { run: "0".repeat(32), move: "2027-01-16T19:00" })).status, 403);
  assert.equal((await on(token, { run, move: "2020-01-16T19:00" })).status, 400);
  assert.equal((await on(token, { run, settle: 0 })).status, 409, "nothing to settle");
  assert.equal((await on(token, { run, move: "2027-01-16T19:00" })).data.next.start, "2027-01-17T00:00:00.000Z");
  const moved = (await feed(token)).body;
  assert.ok(moved.includes("DTSTART:20270117T000000Z") && moved.includes("SEQUENCE:1") && !moved.includes("20270115T"), "the same entry, moved");
});

test("not picked yet: the calendar holds the question, friends answer the poll, and the date takes its place", async () => {
  const { token, private_link } = (await make({ ask: true })).data, run = private_link.split("#run=")[1];
  const before = (await feed(token)).body, poll = pollOf(before), uid = before.match(/UID:(\S+)/)[1];
  assert.match(before, /SUMMARY:Pick the next date: Book club/);
  assert.match(before, /DTSTART;VALUE=DATE:\d{8}\r\n/);
  assert.match(before, /TRANSP:TRANSPARENT/);
  assert.equal(before.split("BEGIN:VEVENT").length, 2);
  const guest = (await get(`/g/${poll}`)).body;
  assert.match(guest, /Book club/);
  const g = (await api("GET", `/api/g/${poll}`)).data;
  assert.deepEqual([g.slots.length, g.organizer, g.club], [3, { name: "Maya", uses_agent: false }, `/club/${token}`]);
  assert.equal((await api("POST", `/api/g/${poll}/answer`, { ip: ip(), body: { name: "Jo", available: [1, 2] } })).status, 201);
  const seen = (await on(token)).data;
  assert.deepEqual([seen.next, seen.poll.link, seen.poll.times], [null, `/g/${poll}`, undefined], "only whoever runs it sees the answers here");
  const mine = (await on(token, { run })).data;
  assert.deepEqual([mine.runs, mine.poll.times.map((t) => t.who)], [true, [[], ["Jo"], ["Jo"]]]);
  assert.equal((await on(token, { settle: 1 })).status, 403);
  assert.equal((await on(token, { run, settle: 7 })).status, 400);
  const set = (await on(token, { run, settle: 1 })).data;
  assert.deepEqual([set.next.start, set.poll], [mine.poll.times[1].start, null]);
  const after = (await feed(token)).body;
  assert.ok(after.includes(`UID:${uid}\r\n`) && /SEQUENCE:1/.test(after) && !after.includes("Pick the next date"), "the question becomes the date");
  assert.ok(after.includes(`DTSTART:${mine.poll.times[1].start.replace(/[-:]|\.\d+/g, "")}`));
  assert.equal((await api("GET", `/api/g/${poll}`)).data.status, "confirmed");
  await on(token, { run, move: `${day(20)}T18:00` });
  assert.equal((await api("GET", `/api/g/${poll}`)).status, 404, "the poll would show the old time");
});

test("ending a club deletes it, its poll and its calendar", async () => {
  const { token, private_link } = (await make({ ask: true })).data, poll = pollOf((await feed(token)).body);
  assert.equal((await on(token, { end: true })).status, 403);
  assert.deepEqual((await on(token, { run: private_link.split("#run=")[1], end: true })).data, { ended: true });
  for (const p of [`/club/${token}`, `/club/${token}.ics`, `/api/g/${poll}`]) assert.equal((await get(p)).status, 404, p);
  assert.equal((await on(token)).status, 404);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [
    [{ what: "" }, /what/], [{ what: "see www.spam.com" }, /web address/], [{ name: "" }, /first name/], [{ name: "Swish" }, /reserved/], [{ every: "day" }, /every/], [{ timezone: "Mars" }, /time/i],
    [{ first: "tuesday" }, /first/], [{ first: "2027-02-30T19:00" }, /real date/], [{ first: `${day(-2)}T19:00` }, /passed/], [{ first: "2099-01-01T19:00" }, /year/], [{ ask: true, first: `${day(2)}T19:00` }, /4 days/], [{ ask: "yes" }, /ask/],
  ]) { const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.data.error, re); }
  assert.equal((await on("0".repeat(16))).status, 404);
  assert.equal((await get(`/club/${"0".repeat(16)}`)).status, 404);
  const at = ip(), got = [];
  for (let i = 0; i < 6; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual(got, [201, 201, 201, 201, 201, 429]);
});

test("words people type can't become code, or extra calendar lines", async () => {
  const { token } = (await make({ what: '</script><img src=x onerror="alert(1)">, a;b' })).data, html = (await get(`/club/${token}`)).body;
  assert.ok(!html.includes("<img src=x"));
  assert.ok((await feed(token)).body.includes('SUMMARY:</script><img src=x onerror="alert(1)">\\, a\\;b\r\n'));
  const two = (await make({ what: "a\r\nBEGIN:VEVENT" })).data.token;
  if (two) assert.equal((await feed(two)).body.split("\r\nBEGIN:VEVENT").length, 2);
});

test("counts: opens, clubs, calendars that added it, shares and where people came from, with nothing about them", async () => {
  const s = { base: STATS_BASE }, count = (body) => api("POST", "/api/club/count", { ...s, ip: ip(), body });
  const stats = async () => (await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.club;
  const before = await stats();
  for (const body of [{ step: "home", ref: "test-club" }, { step: "link" }, { step: "shared" }]) assert.equal((await count(body)).status, 204);
  assert.equal((await count({ step: "made" })).status, 400);
  const { token, private_link } = (await make({ ref: "test-club", ask: true }, s)).data;
  for (const id of ["a1b2c3d4", "a1b2c3d4", "00ff00ff", "11ff00ff", "", "not-an-id"]) assert.equal((await feed(token, STATS_BASE, id)).status, 200);
  await api("POST", `/api/g/${pollOf((await feed(token, STATS_BASE)).body)}/answer`, { ...s, ip: ip(), body: { name: "Jo", available: [0] } });
  await on(token, { run: private_link.split("#run=")[1], settle: 0 }, s);
  const after = await stats(), keys = ["home", "link", "shared", "made", "subscribed", "asked", "answered", "settled", "now", "now_with_3_calendars"];
  assert.deepEqual(Object.fromEntries(keys.map((k) => [k, after[k] - (before[k] ?? 0)])), { home: 1, link: 1, shared: 1, made: 1, subscribed: 3, asked: 1, answered: 1, settled: 1, now: 1, now_with_3_calendars: 1 });
  assert.deepEqual(after.by_ref.find((r) => r.ref === "test-club"), { ref: "test-club", opened: 1, made: 1 });
});

test("the pages: found by search, linked from others, honest about slow calendars, and clubs themselves are private", async () => {
  const p = await get("/club");
  assert.equal(p.status, 200);
  assert.match(p.body, /<h1>The calendar that asks when you're meeting next<\/h1>/);
  assert.match(p.body, /<link rel="canonical" href="[^"]+\/club">/);
  assert.match(p.body, /a day or more/);
  assert.ok(!p.body.includes("\u2014") && !/noindex/.test(p.body));
  assert.ok((await get("/sitemap.xml")).body.includes("/club</loc>"));
  assert.ok((await get("/decide")).body.includes('href="/club'));
  const { token } = (await make()).data, club = (await get(`/club/${token}`)).body;
  assert.match(club, /<title>Book club/);
  assert.match(club, /noindex/);
  assert.match(club, /a day or more/);
  assert.match(club, /og-club\.png/);
  assert.ok(!club.includes("\u2014"));
  assert.equal((await fetch(BASE + "/og-club.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/club/);
});
