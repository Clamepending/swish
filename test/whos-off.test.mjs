import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES } from "../src/holidays.ts";
import { addRange, summary, workdays } from "../src/whos-off-days.ts";

// /whos-off: one link where everyone in a team, family or group adds the days they're off. No account.
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.99.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const make = (body = {}, o = {}) => api("POST", "/api/whos-off", { ip: ip(), body: { me: me(), name: "Maya", country: "uk", title: "Design team", ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/whos-off/${token}`, { ip: ip(), body, ...o });
const get = async (path, base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const uk = COUNTRIES.find((c) => c.slug === "uk"), us = COUNTRIES.find((c) => c.slug === "us");
const p = (name, country, ...days) => ({ name, country, days: days.map(([start, end], id) => ({ id, start, end })) });

test("leave: weekdays that aren't a public holiday where they live", () => {
  assert.equal(workdays({ start: "2027-05-29", end: "2027-06-06" }, uk), 4, "May 31 is a bank holiday");
  assert.equal(workdays({ start: "2027-05-29", end: "2027-06-06" }, null), 5);
  assert.equal(workdays({ start: "2027-05-29", end: "2027-05-30" }, uk), 0);
});

test("dates that overlap or touch become one, and others stay apart", () => {
  const have = [{ id: 1, start: "2027-03-01", end: "2027-03-05" }, { id: 2, start: "2027-03-10", end: "2027-03-12" }];
  assert.deepEqual(addRange(have, "2027-03-04", "2027-03-08"), { start: "2027-03-01", end: "2027-03-08", gone: [1] });
  assert.deepEqual(addRange(have, "2027-03-06", "2027-03-09"), { start: "2027-03-01", end: "2027-03-12", gone: [1, 2] });
  assert.deepEqual(addRange(have, "2027-04-01", "2027-04-01"), { start: "2027-04-01", end: "2027-04-01", gone: [] });
});

test("in one glance: who's off today, who's next, and when most people are away", () => {
  const maya = p("Maya", uk, ["2027-12-24", "2028-01-02"]), jo = p("Jo", us, ["2027-12-20", "2027-12-26"]), sam = p("Sam", null, ["2027-02-01", "2027-02-05"]);
  let s = summary([maya, jo, sam], "2027-02-03");
  assert.deepEqual([s.today, s.next], [["Sam"], { start: "2027-12-20", names: ["Jo"] }]);
  assert.deepEqual(s.most, { start: "2027-12-24", end: "2027-12-24", names: ["Maya", "Jo"], all: false }, "a weekend on its own end doesn't count");
  s = summary([maya, p("Jo", us, ["2027-12-20", "2027-12-31"])], "2027-12-27");
  assert.deepEqual([s.today, s.most], [["Maya", "Jo"], { start: "2027-12-27", end: "2027-12-31", names: ["Maya", "Jo"], all: true }], "days gone by don't count");
  s = summary([p("Maya", uk), p("Ann", uk)], "2027-03-26");
  assert.deepEqual([s.today, s.most, s.next], [["Maya", "Ann"], null, null], "a public holiday is a day off, but sharing one is no news");
  assert.equal(summary([maya], "2027-01-01").most, null);
  assert.deepEqual(summary([maya], "2027-01-02").today, [], "an ordinary weekend isn't leave");
  const over = summary([p("A", null, ["2027-07-01", "2027-07-14"]), p("B", null, ["2027-07-07", "2027-07-20"])], "2027-01-04").most;
  assert.deepEqual([over.start, over.end], ["2027-07-07", "2027-07-14"], "the weekend in the middle joins them up");
});

test("the whole way: make it, others add their days, everyone sees who's away", async () => {
  const maya = me(), jo = me(), made = await make({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.match(link, /\/whos-off\/[0-9a-f]{16}$/);
  let v = (await act(token, { me: maya, action: "add", start: "2027-05-29", end: "2027-06-06" })).data;
  assert.deepEqual([v.title, v.owner, v.people.length, v.people[0].name, v.people[0].days[0].leave], ["Design team", true, 1, "Maya", 4]);
  assert.equal(v.share_text, `Design team: when are you off in 2027? Add your days and see who's away when: ${link}`);
  v = (await act(token, { me: jo, action: "add", name: "Jo", country: "us", start: "2027-06-01", end: "2027-06-03" })).data;
  assert.deepEqual([v.owner, v.people.map((x) => [x.name, x.country, x.mine, x.can_remove])], [false, [["Maya", "uk", false, false], ["Jo", "us", true, true]]]);
  assert.deepEqual(v.most, { start: "2027-06-01", end: "2027-06-03", names: ["Maya", "Jo"], all: true });
  assert.ok(v.holidays.uk.some((d) => d.date === "2027-05-31") && v.holidays.us.length && !v.holidays.france, "holidays of the countries people are in");
  v = (await act(token, { me: jo, action: "add", start: "2027-06-04", end: "2027-06-04" })).data;
  assert.deepEqual(v.people[1].days.map((d) => [d.start, d.end]), [["2027-06-01", "2027-06-04"]]);
  v = (await act(token, { me: jo, action: "drop", id: v.people[1].days[0].id })).data;
  assert.deepEqual(v.people[1].days, []);
  v = (await act(token, { me: jo, action: "add", country: "" })).data;
  assert.equal(v.people[1].country, null, "a country can be changed or taken out");
  const look = (await act(token, { me: me() })).data;
  assert.deepEqual([look.me, look.people.length], [null, 2]);
  assert.ok(!JSON.stringify(look).includes(maya) && !/hash/.test(JSON.stringify(look)));
});

test("you change your own days; whoever made it can remove people and end it", async () => {
  const maya = me(), jo = me(), { token } = (await make({ me: maya })).data;
  let v = (await act(token, { me: jo, action: "add", name: "Jo", start: "2027-06-01", end: "2027-06-03" })).data;
  const [mayaRow, joRow] = v.people;
  v = (await act(token, { me: maya, action: "add", start: "2027-07-01", end: "2027-07-02" })).data;
  assert.equal((await act(token, { me: jo, action: "drop", id: v.people[0].days[0].id })).status, 404, "not yours");
  assert.equal((await act(token, { me: jo, action: "remove", id: mayaRow.id })).status, 403);
  assert.equal((await act(token, { me: jo, action: "end" })).status, 403);
  assert.equal((await act(token, { me: me(), action: "add", start: "2027-06-01", end: "2027-06-03" })).status, 400, "a name first");
  const taken = await act(token, { me: me(), action: "add", name: "jo", start: "2027-06-01", end: "2027-06-03" });
  assert.deepEqual([taken.status, taken.data.code], [409, "name_taken"]);
  assert.match(taken.data.error, /another/);
  v = (await act(token, { me: maya, action: "remove", id: joRow.id })).data;
  assert.deepEqual(v.people.map((x) => x.name), ["Maya"]);
  assert.deepEqual((await act(token, { me: maya, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(token, { me: maya })).status, (await get(`/whos-off/${token}`)).status, (await get(`/whos-off/${token}.ics`)).status], [404, 404, 404]);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  const maya = me(), { token } = (await make({ me: maya })).data;
  for (const [body, re] of [[{ name: "" }, /first name/], [{ name: "see www.x.com" }, /name/], [{ title: "go to www.x.com" }, /web address/], [{ title: "x".repeat(61) }, /too long/], [{ country: "atlantis" }, /country/], [{ me: "no" }, /"me"/]]) {
    const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.data.error, re);
  }
  for (const [start, end, re] of [["2027-02-30", "2027-03-01", /date/], ["2027-06-03", "2027-06-01", /before/], ["2020-01-01", "2020-01-02", /passed/], ["2027-06-01", "2029-01-01", /2028/], ["2027-06-01", undefined, /date/], [5, 6, /date/]]) {
    const r = await act(token, { me: maya, action: "add", start, end }); assert.equal(r.status, 400, `${start} ${end}`); assert.match(r.data.error, re);
  }
  assert.equal((await act(token, { me: maya, action: "dance" })).status, 400);
  const all = await Promise.all(Array.from({ length: 62 }, (_, i) => act(token, { me: me(), action: "add", name: `Person ${i}` })));
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 409).length], [59, 3], "60 people, whoever made it included");
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((s) => s === 201), got[10]], [true, 429]);
});

test("the calendar: everyone's days off and the public holidays where they live", async () => {
  const maya = me(), { token } = (await make({ me: maya })).data;
  await act(token, { me: maya, action: "add", start: "2027-05-29", end: "2027-06-06" });
  await act(token, { me: me(), action: "add", name: "Ann", country: "uk", start: "2027-08-02", end: "2027-08-02" });
  const r = await get(`/whos-off/${token}.ics?s=0123abcd`), ics = r.body.replace(/\r\n /g, "");
  assert.match(r.headers.get("content-type"), /^text\/calendar/);
  assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/);
  assert.match(ics, /X-WR-CALNAME:Who's off: Design team/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270529\r\nDTEND;VALUE=DATE:20270607\r\nTRANSP:TRANSPARENT\r\nSUMMARY:Maya is off\r\n/, "the end day is the day after");
  assert.match(ics, /DTSTART;VALUE=DATE:20270531[\s\S]{0,80}SUMMARY:Public holiday in the UK: Spring bank holiday/);
  assert.match(ics, /Maya and Ann/);
  assert.ok(!/Memorial/.test(ics));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, ics.match(/END:VEVENT/g).length);
  const uids = ics.match(/UID:[^\r]+/g); assert.equal(new Set(uids).size, uids.length);
  assert.ok(ics.split("\r\n").every((l) => !l.includes("\u2014")) && r.body.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});

test("the pages: found by search and linked from others, while each group's page is private", async () => {
  const hub = await get("/whos-off");
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<link rel="canonical" href="[^"]+\/whos-off">/);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-whos-off\.png/.test(hub.body));
  for (const c of COUNTRIES) assert.ok(hub.body.includes(`value="${c.slug}"`), c.slug);
  assert.ok((await get("/sitemap.xml")).body.includes("/whos-off</loc>"));
  for (const [path, ref] of [["/", "home"], ["/days-off", "daysoff"], ["/time-off", "timeoff"], ["/time-off/uk", "timeoff"]]) assert.ok((await get(path)).body.includes(`/whos-off?ref=${ref}`), path);
  assert.equal((await fetch(BASE + "/og-whos-off.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/whos-off/);
  const { token } = (await make({ title: '</script><img src=x onerror="alert(1)">' })).data, r = await get(`/whos-off/${token}`);
  assert.ok(!r.body.includes("<img src=x") && r.body.includes("\\u003c/script>"));
  assert.match(r.body, /noindex/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.ok(!r.body.includes("\u2014"));
  assert.ok(!/<(title|meta)[^>]*Maya/.test(r.body), "nobody's name in the preview the chat shows");
  assert.equal((await get(`/whos-off/${"0".repeat(16)}`)).status, 404);
  assert.match((await get(`/whos-off/${"0".repeat(16)}`)).body, /doesn't work any more/);
});

test("counted: pages made, people who joined, a third person, calendars, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, auth = { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` }, maya = me();
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: auth })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const before = await stats(), { token } = (await make({ me: maya, ref: "test-off" }, s)).data;
  await act(token, { me: maya, action: "add", start: "2027-06-01", end: "2027-06-03", ref: "test-off" }, s);
  for (const name of ["Jo", "Sam", "Ann"]) await act(token, { me: me(), action: "add", name, ref: "test-off" }, s);
  for (let i = 0; i < 2; i++) await get(`/whos-off/${token}.ics?s=0123abcd&ref=test-off`, STATS_BASE);
  for (const step of ["home", "link", "shared"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "whosoff", step, ref: "test-off" } })).status, 204);
  assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "whosoff", step: "joined" } })).status, 400, "only the server counts what it can see");
  const now = await stats(), up = (k) => (now[`whosoff ${k} test-off`] ?? 0) - (before[`whosoff ${k} test-off`] ?? 0);
  assert.deepEqual(["home", "link", "shared", "made", "joined", "three", "calendar"].map(up), [1, 1, 1, 1, 3, 1, 1]);
}));
