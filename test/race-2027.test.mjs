// /race/2027: one tap, a race of your own, and whoever wins is what 2027 brings you.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_YEAR_JS, YEAR_THINGS } from "../src/race-year-js.ts";
import { RACE_VIDEO_JS } from "../src/race-video-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";
import { api, BASE, countingAlone, STATS_BASE } from "./helpers.mjs";
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}\n${RACE_VIDEO_JS}\n${RACE_YEAR_JS}; return { raceStart, raceNames, videoFace, yearSeed, yearRead, yearText };`)();
const all = js.raceNames(YEAR_THINGS, 100).map(js.videoFace);

test("twelve good things, each with its own picture and a name that fits", () => {
  assert.equal(all.length, 12); assert.equal(new Set(all.map((f) => f.face)).size, 12);
  for (const f of all) { assert.ok(f.face && !f.text && !f.bare, f.label); assert.ok(f.label.length <= 14, `${f.label} is cut in the race`); }
});

test("everyone gets a race of their own, and nothing on the list comes up much more often than the rest", () => {
  const got = Array(12).fill(0); let long = 0;
  for (let i = 0; i < 240; i++) { const seed = js.yearSeed((a) => { a[0] = Math.imul(i + 1, 2654435761) >>> 0; return a; }); assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff); const r = js.raceStart(12, seed); while (!r.order.length && r.time < 60) r.step(); long = Math.max(long, r.time); got[r.order[0]]++; }
  assert.ok(long < 30, `${long} s is too long to wait`); assert.ok(Math.min(...got) >= 6 && Math.max(...got) <= 40, got.join(" "));
});

test("what's kept in the browser is read back, and nonsense isn't", () => {
  assert.deepEqual(js.yearRead('{"seed":4000000000,"got":11}', 12), { seed: 4000000000, got: 11 });
  for (const bad of [null, "", "{", "null", "[]", '{"seed":1}', '{"seed":1,"got":12}', '{"seed":-1,"got":1}', '{"seed":1.5,"got":1}', '{"seed":4294967296,"got":1}', '{"seed":"1","got":1}']) assert.equal(js.yearRead(bad, 12), null, String(bad));
});

test("the line to send reads like something a person would write", () => {
  const link = "https://x/race/2027?ref=share", said = all.map((f) => js.yearText(f, link)); assert.equal(said[0], `2027 brings me love \u2764\uFE0F What does it bring you? ${link}`);
  assert.equal(new Set(said).size, 12); for (const s of said) { assert.match(s, /^2027 brings me [a-z ]+ \S+ What does it bring you\? https/u); assert.ok(!s.includes("\u2014")); }
});

test("the page, the map and the links to it", async () => {
  const get = (path) => fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }), r = await get("/race/2027"), body = await r.text();
  assert.equal(r.status, 200); assert.ok(!body.includes("\u2014"), "no em dash"); assert.match(body, /What will 2027 bring you\?/); assert.match(body, /just for fun/i);
  for (const path of ["/sitemap.xml", "/race", "/race/today", "/privacy"]) assert.ok((await (await get(path)).text()).includes("/race/2027"), path);
});

test("counts", async () => {
  const ref = `yr${Date.now().toString(36)}`; let k = 0;
  await countingAlone(async () => { for (const step of ["home", "raced", "finished", "again", "shared", "picture", "touched"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: `10.125.${Math.floor(Math.random() * 250)}.${++k}`, body: { tool: "race2027", step, ref } })).status, 204, step); });
});
