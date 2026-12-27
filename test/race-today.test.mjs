// /race/today: one race a day, the same for everybody.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_TODAY_JS, TODAY_SEEDS, TODAY_SETS } from "../src/race-today-js.ts";
import { VIDEO_SETS } from "../src/race-video-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";
import { api, BASE, countingAlone, STATS_BASE } from "./helpers.mjs";
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}\n${RACE_TODAY_JS}; return { raceStart, raceDraw, raceCamera, todayNumber, todayRace, todayPlace, todayKeep, todayRead, todayText };`)();

test("the day decides the race: a new one at midnight, the same for the whole day", () => {
  assert.equal(js.todayNumber(new Date(2026, 11, 27, 0, 0, 1)), 1); assert.equal(js.todayNumber(new Date(2026, 11, 27, 23, 59)), 1); assert.equal(js.todayNumber(new Date(2026, 11, 28)), 2);
  assert.equal(js.todayNumber(new Date(2027, 2, 29)), 93, "a clock change doesn't move it"); assert.equal(js.todayNumber(new Date(2020, 0, 1)), 1, "a wrong clock still gets a race");
  const seen = new Set(); for (let no = 1; no <= 420; no++) { const r = js.todayRace(no); assert.ok(Number.isInteger(r.seed), `race ${no}`); seen.add(r.set + r.seed); } assert.equal(seen.size, 420, "no race twice in 60 weeks");
  for (let no = 1; no < 30; no++) assert.notEqual(js.todayRace(no).set, js.todayRace(no + 1).set);
});

test("the races we picked are short and close, and no place in the list wins most", () => {
  for (const k of TODAY_SETS) {
    const n = VIDEO_SETS[k][3].split(",").length, winners = new Set(), some = TODAY_SEEDS[k].filter((s, i) => i % 6 === 0); assert.equal(TODAY_SEEDS[k].length, 60);
    for (const seed of some) { const r = js.raceStart(n, seed); while (!r.order.length) r.step(); assert.ok(r.time > 9 && r.time < 17, `${k} ${seed}: ${r.time}`); winners.add(r.order[0]); }
    assert.ok(winners.size >= 5, `${k}: ${winners.size} winners in ${some.length} races`);
  }
});

test("places, streaks and what's kept", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 32].map(js.todayPlace), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "32nd"]);
  const a = js.todayKeep(null, 5, 3, 9), b = js.todayKeep(a, 6, 1, 1), c = js.todayKeep(b, 8, 0, 2); assert.deepEqual([a.streak, b.streak, c.streak], [1, 2, 1]);
  assert.deepEqual(js.todayRead(JSON.stringify(b)), b); for (const bad of [null, "", "{", "null", "[]", '{"no":1}', '{"no":1,"pick":-1,"place":1,"streak":1}', '{"no":"1","pick":1,"place":1,"streak":1}']) assert.equal(js.todayRead(bad), null, String(bad));
});

test("what's shared gives away neither the winner nor the pick", () => {
  const t = js.todayText({ no: 6, pick: 2, place: 4, streak: 3 }, 32, "Countries", "https://x/race/today?ref=share"); assert.equal(t, "Marble race 6 (countries): my pick came 4th of 32, 3 days in a row. What's yours? https://x/race/today?ref=share");
  assert.match(js.todayText({ no: 4, pick: 2, place: 1, streak: 1 }, 50, "US states", "L"), /^Marble race 4 \(US states\): my pick came 1st of 50 \u{1F3C6}\. What's yours\? L$/u);
});

test("before the start only your own name is there, and no name ever covers a marble", () => {
  let all = 0; for (const k of TODAY_SETS) for (const mine of [0, 5, 11]) {
    const names = VIDEO_SETS[k][3].split(","), r = js.raceStart(names.length, TODAY_SEEDS[k][0]); r.first = true; r.mine = mine; let top = Math.min(...r.balls.map((b) => b.y)) - 40;
    for (const at of [0, 1, 2.5, 4, 6, 8, 10]) {
      while (r.time < at && !r.order.length) { r.step(); top = js.raceCamera(r, true, 480, top); }
      const said = [], c = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === "measureText" ? (t) => ({ width: [...t].length * 7.5 }) : p === "fillText" ? (t, x, y) => said.push([t, x, y]) : () => {}, set: (o, p, v) => { o[p] = v; return true; } });
      r.quiet = !at; js.raceDraw(c, r, names, names.map(() => "#fff"), 360, 480, top); all += said.length;
      if (!at) assert.ok(said.length === 0 && names.length > 12 || said.length === 1 && said[0][0].slice(0, 13) === names[mine].slice(0, 13), `${k}: ${said.map((q) => q[0])}`);
      for (const [t, x, y] of said) for (const b of r.balls) assert.ok(b.done || Math.abs(b.y - y) >= r.R + 5 || b.x + r.R <= x || b.x - r.R >= x + [...t].length * 7.5, `${k} ${at}: ${t} covers a marble`);
    }
  } assert.ok(all > 300, String(all));
});

test("the page, its short address, the map and links to it", async () => {
  const get = (path) => fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }), r = await get("/race/today"), body = await r.text();
  assert.equal(r.status, 200); assert.ok(!body.includes("\u2014"), "no em dash"); assert.match(body, /Today's marble race/);
  const short = await get("/race/pick"); assert.deepEqual([short.status, short.headers.get("location")], [302, "/race/today?ref=short"]);
  for (const path of ["/sitemap.xml", "/race", "/race/video", "/privacy"]) assert.ok((await (await get(path)).text()).includes("/race/today"), path);
});

test("counts", async () => {
  const ref = `tod${Date.now().toString(36)}`; let k = 0;
  await countingAlone(async () => { for (const step of ["home", "picked", "finished", "shared", "back", "touched"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: `10.124.${Math.floor(Math.random() * 250)}.${++k}`, body: { tool: "racetoday", step, ref } })).status, 204, step); });
});
