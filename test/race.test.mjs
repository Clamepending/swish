import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";

// /race: the last marble pays. Everyone with the link sees the same race, and nobody can know the result before the start.
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}; return { raceStart, raceNames, racePack, raceUnpack, raceCheck, raceStanding, raceCamera };`)();
let k = 0;
const ip = () => `10.121.${Math.floor(Math.random() * 250)}.${(++k % 250) + 1}`;
const check = "ab".repeat(16);
const make = (body = {}, o = {}) => api("POST", "/api/race", { ip: ip(), body: { n: 5, check, wait: 60, ...body }, ...o });
const look = (token, o = {}) => api("POST", `/api/race/${token}`, { ip: ip(), body: {}, ...o });
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("the same number gives the same race, and another number another one", () => {
  const run = (n, seed) => { const r = js.raceStart(n, seed).finish(); return [r.order.join(), r.balls.map((b) => b.done).join()].join("|"); };
  assert.equal(run(6, 12345), run(6, 12345));
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map((s) => run(6, s))).size === 6);
  // Fixed on purpose: a link made today has to show the same race tomorrow. If this fails, old links change who lost.
  assert.equal(js.raceStart(6, 12345).finish().order.join(), "3,1,5,2,0,4");
});

test("every race ends, with everyone in it once, and nobody gets stuck", () => {
  for (const [n, count] of [[2, 60], [5, 40], [13, 12], [30, 4]]) for (let s = 1; s <= count; s++) {
    const r = js.raceStart(n, Math.imul(s, 40503)).finish();
    assert.deepEqual([...r.order].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
    assert.ok(r.time > 8 && r.time < 60, `${n} marbles, seed ${s}: ${r.time} s`);
  }
});

test("no gap at the side that a marble gets stuck in", () => {
  for (let s = 1; s < 200; s++) for (const [x, , r] of js.raceStart(5, s).course.pegs) for (const gap of [x - r, 360 - x - r]) assert.ok(gap <= 0 || gap > 20, `seed ${s}: ${gap}`);
});

test("no place in the list is worse than another", () => {
  const lost = [0, 0, 0, 0];
  for (let s = 1; s <= 240; s++) lost[js.raceStart(4, Math.imul(s, 2654435761)).finish().order[3]]++;
  assert.ok(lost.every((l) => l > 35 && l < 90), lost.join());
});

test("names: one a line or with commas, twins get a number, 30 at most", () => {
  assert.deepEqual(js.raceNames(" Maya \n\nJo, Sam\nsam;Maya"), ["Maya", "Jo", "Sam", "sam 2", "Maya 2"]);
  assert.equal(js.raceNames(Array.from({ length: 50 }, (_, i) => `P${i}`).join("\n")).length, 30);
  assert.equal(js.raceNames("x".repeat(99))[0].length, 24);
});

test("the link carries the names, notices a change, and takes no web addresses", async () => {
  const d = { key: "0f".repeat(16), first: false, what: "pays", names: ["Zoë", "李", "Sam 😀"] }, s = js.racePack(d);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(js.raceUnpack(s), d);
  assert.match(await js.raceCheck(d), /^[0-9a-f]{32}$/);
  assert.notEqual(await js.raceCheck(d), await js.raceCheck({ ...d, names: ["李", "Zoë", "Sam 😀"] }), "another order");
  assert.notEqual(await js.raceCheck(d), await js.raceCheck({ ...d, first: true }));
  for (const bad of ["", "abc", "%%%", js.racePack({ ...d, names: ["A"] }), js.racePack({ ...d, what: "go to evil.com" }), js.racePack({ ...d, names: ["A", "http://x"] }), js.racePack({ ...d, key: "x" }), js.racePack({ ...d, names: ["A", "x".repeat(40)] })]) assert.equal(js.raceUnpack(bad), null, bad);
});

test("nobody gets the result before the start, and then everyone gets the same one", async () => {
  const made = await make({ wait: 10 });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link, start, now } = made.data;
  assert.match(link, /\/race\/[0-9a-f]{16}$/);
  assert.ok(Math.abs(start - now - 10000) < 1500);
  const before = (await look(token)).data;
  assert.deepEqual([before.seed, before.n, before.check, before.start], [null, 5, check, start]);
  assert.ok((await page(`/race/${token}`)).body.includes('"seed":null'));
  await new Promise((r) => setTimeout(r, start - Date.now() + 300));
  const all = await Promise.all(Array.from({ length: 6 }, () => look(token))), seeds = new Set(all.map((r) => r.data.seed));
  assert.equal(seeds.size, 1, "people arriving together get one race");
  assert.ok(Number.isInteger([...seeds][0]));
  assert.ok((await page(`/race/${token}`)).body.includes(`"seed":${[...seeds][0]}`));
});

test("what a race can't be", async () => {
  for (const bad of [{ n: 1 }, { n: 31 }, { n: 2.5 }, { n: "5" }, { check: "Maya, Jo" }, { check: null }, { wait: 5 }, { wait: 8 * 86400 }, { wait: "60" }, { names: ["Maya"] }]) assert.equal((await make(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await look("0".repeat(16))).status, 404);
  assert.equal((await page("/race/nope")).status, 404);
});

test("the pages: preview card, search, and what we keep", async () => {
  const front = await page("/race"), { token } = (await make()).data, r = await page(`/race/${token}`);
  assert.equal(front.status, 200);
  for (const p of [front, r]) { assert.ok(p.body.includes("/og-race.png")); assert.ok(!/[\u2014]/.test(p.body), "no em dash"); }
  assert.ok(!front.headers.get("x-robots-tag") && /noindex/.test(r.headers.get("x-robots-tag")));
  assert.match((await fetch(BASE + "/og-race.png")).headers.get("content-type"), /png/);
  assert.ok((await page("/sitemap.xml")).body.includes("/race</loc>"));
  assert.ok((await page("/privacy")).body.includes("A marble race (/race)"));
});

test("counts", async () => {
  const ref = `race${Date.now().toString(36)}`;
  await countingAlone(async () => {
    for (const step of ["home", "raced", "again", "link", "joined", "watched", "shared", "touched"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "race", step, ref } })).status, 204, step);
    assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "race", step: "won", ref } })).status, 400);
  });
});
