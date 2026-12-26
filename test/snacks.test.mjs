import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { SNACK_JS } from "../src/snack-js.ts";
import { snackDays, snackText } from "../src/snack-text.ts";

// /snack-schedule: names and game dates in, whose turn it is out. Then one link where the other parents take and swap dates. No account.
const js = new Function(`${SNACK_JS}; return { names, dates, rota, turns, csv };`)();
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.103.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const day = (k) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
const make = (body = {}, o = {}) => api("POST", "/api/snacks", { ip: ip(), body: { me: me(), title: "Tigers U8", slots: [{ day: day(7), name: "Sam" }, { day: day(14) }], ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/snacks/${token}`, { ip: ip(), body: { me: me(), ...body }, ...o });
const get = async (path, base = BASE, headers = {}) => { const r = await fetch(base + path, { headers: { accept: "text/html", ...headers } }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("names as people paste them, and dates from the first game", () => {
  assert.deepEqual(js.names(" Sam, Priya\n- Jo\n2. Ken;  sam \n\n"), ["Sam", "Priya", "Jo", "Ken"], "no bullets, numbers, blanks or repeats");
  assert.deepEqual(js.names("  \n"), []);
  assert.deepEqual(js.dates("2027-02-27", 7, 3), ["2027-02-27", "2027-03-06", "2027-03-13"]);
  assert.deepEqual(js.dates("2027-12-25", 14, 2), ["2027-12-25", "2028-01-08"]);
  assert.deepEqual(js.dates("", 7, 3), []);
});

test("turns are fair: nobody is two ahead of anyone, and nobody has the same game twice", () => {
  assert.deepEqual(js.rota(["a", "b", "c"], ["Sam", "Jo"], 1), [["Sam"], ["Jo"], ["Sam"]]);
  assert.deepEqual(js.rota(["a", "b"], ["Sam", "Jo", "Ken"], 2), [["Sam", "Jo"], ["Ken", "Sam"]]);
  assert.deepEqual(js.rota(["a", "b"], [], 2), [[null, null], [null, null]], "no names: open places to pick");
  assert.deepEqual(js.rota(["a"], ["Sam"], 3), [["Sam", null, null]]);
  for (let people = 1; people < 16; people++) for (let games = 1; games < 21; games++) for (let per = 1; per < 4; per++) {
    const who = Array.from({ length: people }, (_, i) => "P" + i), plan = js.rota(Array(games).fill("d"), who, per), t = who.map((w) => plan.flat().filter((x) => x === w).length);
    assert.ok(Math.max(...t) - Math.min(...t) <= 1, `${people} people, ${games} games, ${per} each`);
    assert.ok(plan.every((g) => g.length === per && new Set(g.filter(Boolean)).size === g.filter(Boolean).length));
  }
  assert.equal(js.turns([["Sam"], ["Jo"], ["Sam"]], ["Sam", "Jo"]), "Everyone brings snacks 1 or 2 times.");
  assert.equal(js.turns([["Sam"], ["Jo"]], ["Sam", "Jo"]), "Everyone brings snacks once.");
  assert.equal(js.turns([["Sam"]], ["Sam", "Jo", "Ken"]), "2 people don't have a turn: more names than places.");
});

test("the spreadsheet: quoted, and a name can't become a formula", () => {
  assert.equal(js.csv([["Date", "Who"], ["Sat, Jan 9", "Sam \"S\""], ["x", "=1+1"]]), 'Date,Who\r\n"Sat, Jan 9","Sam ""S"""\r\nx,\'=1+1\r\n');
});

test("what gets sent to the group: the dates that still need someone, not ones that have gone", () => {
  const s = (d, name = null) => ({ day: d, name, bringing: null }), link = "https://x/s";
  assert.equal(snackText("Tigers U8", [s("2027-01-09", "Sam"), s("2027-01-16")], "2027-01-08", link), "Tigers U8 snack schedule. We still need someone for Sat, Jan 16. Tap a date to take it: https://x/s");
  assert.equal(snackText(null, [s("2027-01-09"), s("2027-01-16", "Sam")], "2027-01-10", link), "Snack schedule. See who has which date, and swap if you can't make yours: https://x/s");
  assert.equal(snackText(null, ["09", "16", "16", "23", "30"].map((d) => s("2027-01-" + d)), "2027-01-01", link), "Snack schedule. We still need someone for Sat, Jan 9, Sat, Jan 16 and 2 more dates. Tap a date to take it: https://x/s");
  assert.deepEqual(snackDays([{ ...s("2027-01-16"), id: 1 }, { ...s("2027-01-09", "Sam"), bringing: "oranges", id: 2 }, { ...s("2027-01-09", "Jo"), id: 3 }]),
    [{ day: "2027-01-09", summary: "Snacks: Sam (oranges), Jo" }, { day: "2027-01-16", summary: "Snacks: nobody yet" }]);
});

test("a team: anyone with the link takes a date, says what they're bringing, or gives it up", async () => {
  const coach = me(), made = await make({ me: coach, note: "No nuts" });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.match(link, /\/snack-schedule\/[0-9a-f]{16}$/);
  let v = (await act(token, {})).data;
  assert.deepEqual([v.title, v.note, v.owner, v.slots.map((s) => [s.day, s.name, s.bringing])], ["Tigers U8", "No nuts", false, [[day(7), "Sam", null], [day(14), null, null]]]);
  const [sam, open] = v.slots;
  v = (await act(token, { action: "set", id: open.id, from: null, name: "Priya", bringing: "Orange slices" })).data;
  assert.deepEqual([v.slots[1].name, v.slots[1].bringing], ["Priya", "Orange slices"]);
  assert.match(v.share_text, /See who has which date/);
  const late = await act(token, { action: "set", id: open.id, from: null, name: "Jo" });
  assert.deepEqual([late.status, late.data.code], [409, "changed"], "two people tapped the same date");
  v = (await act(token, { action: "set", id: sam.id, from: "Sam", name: "" })).data;
  assert.deepEqual([v.slots[0].name, v.slots[0].bringing], [null, null]);
  assert.match(v.share_text, /We still need someone for /);
  assert.ok(!/hash/.test(JSON.stringify(v)));
});

test("only whoever made it adds or drops games, or deletes it", async () => {
  const coach = me(), { token } = (await make({ me: coach })).data, id = (await act(token, {})).data.slots[0].id;
  for (const body of [{ action: "add", day: day(21) }, { action: "remove", id }, { action: "end" }]) assert.equal((await act(token, body)).status, 403, body.action);
  let v = (await act(token, { me: coach, action: "add", day: day(3) })).data;
  assert.deepEqual([v.owner, v.slots.map((s) => s.day)], [true, [day(3), day(7), day(14)]]);
  v = (await act(token, { me: coach, action: "remove", id })).data;
  assert.deepEqual(v.slots.map((s) => s.day), [day(3), day(14)]);
  assert.deepEqual((await act(token, { me: coach, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(token, {})).status, (await get(`/snack-schedule/${token}`)).status, (await get(`/snack-schedule/${token}.ics`)).status], [404, 404, 404]);
});

test("the calendar has one line for each game", async () => {
  const { token, link } = (await make({ title: "Tigers; U8", slots: [{ day: day(7), name: "Zoë" }, { day: day(7), name: "Jo" }, { day: day(14) }] })).data;
  const r = await get(`/snack-schedule/${token}.ics?s=0011aabb`), body = r.body.replace(/\r\n[ \t]/g, "");
  assert.match(r.headers.get("content-type"), /^text\/calendar/);
  assert.equal(body.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(body.includes("SUMMARY:Snacks: Zoë\\, Jo\r\n") && body.includes("SUMMARY:Snacks: nobody yet\r\n") && body.includes("X-WR-CALNAME:Tigers\\; U8 snacks") && body.includes(`URL:${link}`));
  assert.ok(body.includes(`DTSTART;VALUE=DATE:${day(7).replace(/-/g, "")}`));
  assert.ok(r.body.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});

test("bad input gets a plain reason, and the caps hold", async () => {
  const many = (k) => Array.from({ length: k }, (_, i) => ({ day: day(i % 40) }));
  for (const [body, re] of [[{ slots: [] }, /at least one date/], [{ slots: "x" }, /at least one date/], [{ slots: many(121) }, /120/], [{ slots: [{ day: "2027-02-30" }] }, /real date/], [{ slots: [{ day: day(500) }] }, /within a year/],
    [{ slots: [{ day: day(-90) }] }, /within a year/], [{ slots: [{ day: day(1), name: "www.x.com" }] }, /name/], [{ slots: [null] }, /at least one date/], [{ title: "see www.x.com" }, /web address/], [{ note: "x".repeat(121) }, /too long/], [{ me: "no" }, /"me"/]]) {
    const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 90)); assert.match(r.data.error, re);
  }
  const coach = me(), { token } = (await make({ me: coach, slots: many(119) })).data, id = (await act(token, {})).data.slots[0].id;
  for (const [body, re] of [[{ action: "dance" }, /action/], [{ action: "set", id: "1" }, /"id"/], [{ action: "set", id, from: null, name: "Jo", bringing: "http://x.com" }, /web address/]]) { const r = await act(token, body); assert.equal(r.status, 400); assert.match(r.data.error, re); }
  assert.equal((await act(token, { action: "set", id: 1e9, from: null, name: "Jo" })).status, 409, "a game that was taken off");
  const adds = await Promise.all([1, 2, 3].map(() => act(token, { me: coach, action: "add", day: day(9) })));
  assert.deepEqual(adds.map((r) => r.status).sort(), [200, 409, 409]);
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((x) => x === 201), got[10]], [true, 429]);
});

test("the pages: found by search, linked, private, and safe with odd words", async () => {
  const hub = await get("/snack-schedule"), s = (await make({ title: "</script><b>x" })).data, page = await get(`/snack-schedule/${s.token}`), gone = await get(`/snack-schedule/${"0".repeat(16)}`);
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<h1>Snack schedule maker<\/h1>/);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-snack-schedule\.png/.test(hub.body) && /<link rel="canonical" href="[^"]+\/snack-schedule">/.test(hub.body));
  assert.ok(/<table/.test(hub.body), "an example that a search engine can read without running the page");
  assert.ok((await get("/sitemap.xml")).body.includes("/snack-schedule</loc>"));
  for (const [path, ref] of [["/", "home"], ["/club", "club"]]) assert.ok((await get(path)).body.includes(`/snack-schedule?ref=${ref}`), path);
  assert.equal((await fetch(BASE + "/og-snack-schedule.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/snack-schedule/);
  assert.ok(page.status === 200 && !page.body.includes("</script><b>x") && !page.body.includes("\u2014"));
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.ok(!/<(title|meta)[^>]*[^<]*Sam/.test(page.body), "nobody's name in the preview");
  assert.deepEqual([gone.status, /doesn't work any more/.test(gone.body)], [404, true]);
});

test("counted: made, someone else joined, a third person, a calendar, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, ref = "test-snack", read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), coach = me(), jo = me(), { token } = (await make({ me: coach, ref, slots: [1, 2, 3, 4].map((k) => ({ day: day(k) })) }, s)).data, slots = (await act(token, {}, s)).data.slots;
  for (const [i, who] of [coach, jo, jo, me()].entries()) assert.equal((await act(token, { me: who, action: "set", id: slots[i].id, from: null, name: "P" + i, ref }, s)).status, 200);
  for (let i = 0; i < 2; i++) await fetch(`${STATS_BASE}/snack-schedule/${token}.ics?s=0011aabb&ref=${ref}`);
  for (const step of ["home", "filled", "took", "link", "shared"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "snacks", step, ref } })).status, 204);
  const is = await read(), up = (k) => (is[`snacks ${k} ${ref}`] ?? 0) - (was[`snacks ${k} ${ref}`] ?? 0);
  assert.deepEqual(["home", "filled", "took", "link", "shared", "made", "joined", "three", "calendar"].map(up), [1, 1, 1, 1, 1, 1, 2, 1, 1]);
}));
