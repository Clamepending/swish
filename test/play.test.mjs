import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, register } from "./helpers.mjs";

const PATH = "/api/play/cal-theft-auto", me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.94.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const play = (body, opts = {}) => api("POST", PATH, { ip: ip(), body, ...opts });
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, body: await r.text() }; };

test("/play/<game>: four shared times ahead; taps are counted once per browser and can be taken back", async () => {
  const a = me(), b = me();
  const { times } = (await play({ me: a })).data;
  assert.equal(times.length, 4);
  assert.ok(times.every((t) => Date.parse(t.start) > Date.now() && [3, 19].includes(new Date(t.start).getUTCHours())));
  assert.deepEqual([...times].map((t) => t.start).sort(), times.map((t) => t.start), "in order");
  const start = times[2].start, at = (r) => r.data.times.find((t) => t.start === start), before = at(await play({ me: a })).count;
  await play({ me: a, start, on: true });
  assert.deepEqual(at(await play({ me: a, start, on: true })), { start, count: before + 1, mine: true }, "twice counts once");
  assert.deepEqual(at(await play({ me: b })), { start, count: before + 1, mine: false }, "others see a number, never who");
  assert.equal(at(await play({ me: b, start, on: true })).count, before + 2);
  assert.deepEqual(at(await play({ me: a, start, on: false })), { start, count: before + 1, mine: false });
  await play({ me: b, start, on: false });
});

test("/play/<game>: only our games and times, nothing else accepted, and a limit per address", async () => {
  assert.equal((await api("POST", "/api/play/nope", { body: { me: me() } })).status, 404);
  assert.equal((await page("/play/nope")).status, 404);
  for (const body of [{}, { me: "x" }, { me: me(), name: "Leo" }]) assert.equal((await play(body)).status, 400);
  const start = (await play({ me: me() })).data.times[0].start;
  for (const extra of [{ start: "2020-01-01T03:00:00Z", on: true }, { start: "2027-06-01T12:34:00Z", on: true }, { start }, { start: 5, on: true }]) assert.equal((await play({ me: me(), ...extra })).status, 409);
  const who = me(), one = "10.95.0.1";
  let last;
  for (let i = 0; i < 82; i++) { last = await play({ me: who, start, on: i % 2 === 0 }, { ip: one }); if (last.status === 429) break; }
  assert.equal(last.status, 429);
  assert.equal((await play({ me: who }, { ip: one })).status, 200, "looking is still fine");
  await play({ me: who, start, on: false });
});

test("the page, its calendar file, and the friends' link that opens the game", async () => {
  const { status, body } = await page("/play/cal-theft-auto");
  assert.equal(status, 200);
  assert.match(body, /<h1>When will people be on Cal Theft Auto\?<\/h1>/);
  assert.ok(body.includes('"ref":"play-cal-theft-auto"') && body.includes('"where":"https://caltheftauto.vibe-research.net"') && !body.includes("\u2014"));
  const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.doesNotThrow(() => new Function(scripts.join("\n;\n")));
  assert.ok((await page("/sitemap.xml")).body.includes("/play/cal-theft-auto</loc>"));
  assert.match((await page("/privacy")).body, /multiplayer games/);
  const start = (await play({ me: me() })).data.times[1].start;
  const ics = await fetch(`${BASE}/play/cal-theft-auto.ics?start=${encodeURIComponent(start)}`);
  assert.match(ics.headers.get("content-type"), /text\/calendar/);
  assert.match(await ics.text(), /SUMMARY:Cal Theft Auto\r\nLOCATION:https:\/\/caltheftauto\.vibe-research\.net\r\n/);
  assert.equal((await fetch(`${BASE}/play/cal-theft-auto.ics?start=2027-06-01T12:00:00Z`)).status, 404);

  const org = await register({ name: "Mark" });
  const make = async (location) => (await api("POST", "/api/group-plans", { key: org.key, body: { title: "Game", timezone: "UTC", slots: [start], location } })).data.group_plan.guest_link.split("/g/")[1];
  const view = async (location) => (await api("GET", `/api/g/${await make(location)}`)).data.play;
  assert.deepEqual(await view("https://caltheftauto.vibe-research.net"), { name: "Cal Theft Auto", url: "https://caltheftauto.vibe-research.net" });
  for (const other of ["https://evil.example", "https://caltheftauto.vibe-research.net.evil.example", "javascript:alert(1)", "Maya's place"]) assert.equal(await view(other), null, "only addresses on our list become a button");
});

test("stats count the people who said they'll be on, apart from plans and accounts", async () => {
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.play_pages;
  const before = await stats(), a = me(), b = me(), t = (await play({ me: a }, { base: STATS_BASE })).data.times;
  await play({ me: a, start: t[3].start, on: true }, { base: STATS_BASE });
  await play({ me: a, start: t[2].start, on: true }, { base: STATS_BASE });
  await play({ me: b, start: t[3].start, on: true }, { base: STATS_BASE });
  const after = await stats();
  assert.deepEqual([after.taps - before.taps, after.people - before.people, after.times_with_company - before.times_with_company], [3, 2, 1]);
});
