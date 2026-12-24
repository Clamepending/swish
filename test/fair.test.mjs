import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { fairest } from "../src/fair-time.ts";

const LA = "America/Los_Angeles", LONDON = "Europe/London", TOKYO = "Asia/Tokyo";
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.98.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const make = (body = {}, opts = {}) => api("POST", "/api/fair", { ip: ip(), body: { me: me(), name: "Maya", timezone: LA, ...body }, ...opts });
const act = (token, body, opts = {}) => api("POST", `/api/fair/${token}`, { ip: ip(), body, ...opts });
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const names = (r) => r.data.people.map((p) => p.name).sort();

test("the fairest time: least pain for whoever has it worst, and nobody is named when it's fine for all", () => {
  const now = Date.UTC(2027, 0, 6, 12), at = (people, t = now) => { const f = fairest(people.map(([timezone, turns = 0], id) => ({ id, timezone, turns })), t); return f && [new Date(f.start).toISOString().slice(0, 16), f.worst]; };
  assert.deepEqual(at([[LA], [LONDON], [TOKYO]]), ["2027-01-06T22:00", 2], "2 PM, 10 PM and 7 AM: Tokyo has it worst");
  assert.deepEqual(at([[LONDON], ["Europe/Berlin"]]), ["2027-01-06T18:00", null], "an evening for both");
  assert.deepEqual(at([[LONDON], ["Europe/Berlin"]], Date.UTC(2027, 0, 6, 17, 30)), ["2027-01-07T18:00", null], "the same clock time all day, always at least an hour ahead");
  assert.deepEqual(at([["America/New_York"], ["Asia/Kolkata"]])[1], null, "half-hour zones");
  assert.deepEqual([at([[LA]]), at([])], [null, null], "needs two people");
});

test("turns: whoever had it worst is spared next time, and it comes round again", () => {
  const people = [LA, LONDON, TOKYO].map((timezone, id) => ({ id, timezone, turns: 0 })), order = [];
  for (let i = 0; i < 6; i++) { const f = fairest(people, Date.UTC(2027, 0, 6, 12)); order.push(f.worst); people[f.worst].turns++; }
  assert.deepEqual(order, [2, 1, 0, 2, 1, 0]);
  const spared = fairest([{ id: 0, timezone: LONDON, turns: 0 }, { id: 1, timezone: "Europe/Berlin", turns: 9 }], Date.UTC(2027, 0, 6, 12));
  assert.equal(spared.worst, null, "turns never make a good time worse");
});

test("a group: people add themselves or a friend, see who has it worst, and take turns", async () => {
  const maya = me(), sam = me(), jo = me();
  const made = await make({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.ok(/^[0-9a-f]{16}$/.test(token) && link.endsWith(`/fair/${token}`));
  let r = await act(token, { me: maya });
  assert.deepEqual([r.data.start, r.data.worst, names(r)], [null, null, ["Maya"]]);
  assert.match(r.data.share_text, /^Who has it worst\?/);
  await act(token, { me: sam, action: "join", name: "Sam", timezone: LONDON });
  r = await act(token, { me: maya, action: "add", name: "Jo", timezone: TOKYO });
  const row = (who) => r.data.people.find((p) => p.name === who);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.people.length, 3);
  assert.ok(r.data.worst && r.data.next && r.data.worst.name !== r.data.next.name);
  assert.equal(r.data.people.at(-1).name, r.data.worst.name, "whoever has it worst is last");
  assert.ok(r.data.share_text.includes(`${r.data.worst.name} has it worst`) && r.data.share_text.includes(link));
  assert.ok(r.data.people.every((p) => /^\d{1,2}(:30)? [AP]M$/.test(p.local) && /^[A-Z][a-z]{2}$/.test(p.day)));
  assert.ok(!/Tokyo|London|Los_Angeles/.test(JSON.stringify(r.data)), "times are shown, places aren't");

  const first = r.data.worst;
  r = await act(token, { me: sam, action: "turn", id: first.id });
  assert.deepEqual([row(first.name).turns, r.data.worst.name === first.name], [1, false]);
  assert.equal((await act(token, { me: maya, action: "turn", id: first.id })).data.code, "turn_taken", "two people marking the same turn count once");

  r = await act(token, { me: jo, action: "join", name: "jo", timezone: TOKYO });
  assert.deepEqual([r.status, r.data.people.length, row("jo").mine], [200, 3, true], "Jo takes over the entry Maya made");
  assert.equal((await act(token, { me: me(), action: "join", name: "JO", timezone: LA })).data.code, "name_taken");
  r = await act(token, { me: jo, action: "join", name: "Jo", timezone: LONDON });
  assert.equal(r.data.people.length, 3, "joining again moves you");
});

test("who can change what: only people in the group, and only their own entries; whoever made it can remove anyone", async () => {
  const maya = me(), sam = me(), { token } = (await make({ me: maya })).data, stranger = me();
  await act(token, { me: sam, action: "join", name: "Sam", timezone: LONDON });
  let r = await act(token, { me: sam, action: "add", name: "Jo", timezone: TOKYO });
  const id = (who) => r.data.people.find((p) => p.name === who).id;
  assert.deepEqual(r.data.people.map((p) => [p.name, p.can_remove]).sort(), [["Jo", true], ["Maya", false], ["Sam", true]]);
  for (const body of [{ action: "add", name: "Al", timezone: LA }, { action: "remove", id: id("Jo") }, { action: "turn", id: r.data.worst.id }]) assert.equal((await act(token, { me: stranger, ...body })).status, 403, JSON.stringify(body));
  assert.equal((await act(token, { me: sam, action: "remove", id: id("Maya") })).status, 403);
  assert.deepEqual(names(await act(token, { me: maya, action: "remove", id: id("Jo") })), ["Maya", "Sam"]);
  r = await act(token, { me: sam, action: "remove", id: id("Sam") });
  assert.deepEqual([names(r), r.data.me], [["Maya"], null]);
  const other = (await make({ me: maya })).data.token, mine = (await act(other, { me: maya })).data.people[0].id;
  assert.equal((await act(token, { me: maya, action: "remove", id: mine })).status, 404, "an entry on another link");
});

test("names, zones and actions are checked; 20 people at most, even together; and limits per address", async () => {
  for (const [body, code] of [[{ name: "Swish Support" }, "name_reserved"], [{ name: "a.com" }, "invalid_name"]]) assert.equal((await make(body)).data.code, code);
  for (const body of [{ name: "" }, { me: "x" }, { timezone: "Mars/Base" }, { timezone: "" }, { extra: 1 }]) assert.equal((await make(body)).status, 400, JSON.stringify(body));
  const maya = me(), { token } = (await make({ me: maya })).data;
  for (const body of [{}, { me: me(), action: "nope" }, { me: me(), action: "join", name: "Al" }, { me: maya, action: "remove" }, { me: maya, action: "remove", id: "1" }]) assert.equal((await act(token, body)).status, 400, JSON.stringify(body));
  assert.equal((await act("0".repeat(16), { me: me() })).status, 404);
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXY"], r = await Promise.all(letters.map((l) => act(token, { me: me(), action: "join", name: `Al ${l}`, timezone: LONDON })));
  assert.equal(r.filter((x) => x.status === 200).length, 19);
  assert.ok(r.filter((x) => x.status !== 200).every((x) => x.data.code === "full"));
  const one = ip(), codes = [];
  for (let i = 0; i < 11; i++) codes.push((await make({}, { ip: one })).status);
  assert.deepEqual(codes, [...Array(10).fill(201), 429]);
});

test("the pages: the chat preview says who has it worst, private and out of search; the maker is listed", async () => {
  const maya = me(), { token } = (await make({ me: maya })).data;
  assert.match((await page(`/fair/${token}`)).body, /property="og:title" content="Who has it worst\?"/);
  await act(token, { me: maya, action: "add", name: "Sam", timezone: LONDON });
  const { worst } = (await act(token, { me: maya, action: "add", name: "Jo", timezone: TOKYO })).data, p = await page(`/fair/${token}`);
  assert.equal(p.status, 200);
  assert.ok(p.body.includes(`property="og:title" content="${worst.name} has it worst: ${worst.local}"`));
  assert.ok(p.body.includes("og-fair.png") && p.body.includes('"ref":"fair"') && !/Tokyo has|Asia\/Tokyo"\}/.test(p.body));
  assert.match(p.headers.get("x-robots-tag"), /noindex/);
  assert.match(p.headers.get("cache-control"), /no-store/);
  assert.equal(p.headers.get("referrer-policy"), "no-referrer");
  const maker = await page("/fair");
  assert.match(maker.body, /<h1>Who has it worst\?/);
  for (const html of [p.body, maker.body]) {
    assert.ok(!html.includes("\u2014"));
    for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(js));
  }
  const gone = await page("/fair/" + "0".repeat(16));
  assert.equal(gone.status, 404);
  assert.match(gone.body, /doesn't work any more/);
  assert.ok((await page("/sitemap.xml")).body.includes("/fair</loc>"));
  for (const from of ["/at", "/discord-time-poll"]) assert.ok((await page(from)).body.replace(/<footer>[\s\S]*/, "").includes('href="/fair"'), from);
  assert.match((await page("/privacy")).body, /\/fair/);
  assert.equal((await fetch(BASE + "/og-fair.png")).headers.get("content-type"), "image/png");
});

test("typing a place: cities, common names that aren't zones, and nothing guessed", async () => {
  const src = (await page(`/fair/${(await make()).data.token}`)).body.match(/const CITIES = [\s\S]*?function cityZone[\s\S]*?\n}/)[0];
  const zone = new Function("ZONES", `${src}; return cityZone;`)(["America/New_York", "America/Los_Angeles", "Asia/Tokyo", "Asia/Calcutta", "Europe/London", "America/Argentina/Buenos_Aires"]);
  for (const [typed, want] of [["Tokyo", "Asia/Tokyo"], [" new york ", "America/New_York"], ["Mumbai", "Asia/Kolkata"], ["San Francisco", "America/Los_Angeles"], ["buenos aires", "America/Argentina/Buenos_Aires"], ["Europe/London", "Europe/London"], ["Lond", "Europe/London"], ["Atlantis", null], ["", null], ["constructor", null]]) assert.equal(zone(typed), want, typed);
});

test("stats count links, links a second person joined, and links with three or more, once each", () => countingAlone(async () => {
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;
  const s = { base: STATS_BASE }, before = (await stats()).fair, maya = me();
  const { token } = (await make({ me: maya, name: "Zelda" }, s)).data;
  await make({}, s);
  await act(token, { me: maya, action: "add", name: "Al", timezone: LONDON }, s);
  for (const name of ["Xavier", "Yan"]) await act(token, { me: me(), action: "join", name, timezone: TOKYO }, s);
  const all = await stats();
  assert.deepEqual(["made", "second", "three", "made_7d", "three_7d"].map((k) => all.fair[k] - before[k]), [2, 1, 1, 2, 1]);
  assert.ok(!/Zelda|Xavier/.test(JSON.stringify(all)));
}));
