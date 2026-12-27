import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";
import { RACE_VIDEO_JS, VIDEO_MAX, VIDEO_SETS, VIDEO_TITLE_MAX } from "../src/race-video-js.ts";

// /race/video: type names, get an upright video of their race to post.
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}\n${RACE_VIDEO_JS}; return { raceStart, raceNames, videoDone, videoLook, videoPick, videoLines, videoHits, videoType, videoDraw, videoTop, videoTitle, videoFace, raceColour };`)();
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("the ready-made sets: the right number, no name twice, all fit", () => {
  assert.deepEqual(Object.entries(VIDEO_SETS).map(([k, s]) => [k, s[3].split(",").length]), [["names", 8], ["countries", 32], ["food", 12], ["animals", 12], ["states", 50], ["months", 12], ["letters", 26], ["signs", 12]]);
  for (const [, title, other, names] of Object.values(VIDEO_SETS)) { const l = names.split(","); assert.equal(new Set(l).size, l.length); assert.deepEqual(js.raceNames(names, VIDEO_MAX), l); assert.ok(title.length <= VIDEO_TITLE_MAX && other.length <= VIDEO_TITLE_MAX); }
});

test("names: up to 100 for a video, still 30 for a link", () => {
  const many = Array.from({ length: 140 }, (_, i) => `N${i}`).join("\n");
  assert.equal(js.raceNames(many, VIDEO_MAX).length, 100); assert.equal(js.raceNames(many).length, 30);
});

test("a video ends when it's clear who is picked, and stays short enough for a Short", () => {
  for (const [n, first] of [[2, true], [2, false], [8, true], [8, false], [50, true], [50, false], [100, true], [100, false]]) {
    const l = js.videoLook(n, 7, first); assert.ok(l.time > 5 && l.time < 55, `${n} ${first}: ${l.time}`);
    const r = js.raceStart(n, 7); while (!js.videoDone(r, first)) r.step();
    assert.ok(Math.abs(r.time - l.time) < 1e-9, "the same race when it's drawn"); assert.equal(r.order.length, first ? Math.min(3, n) : n);
  }
});

test("the closest of a few races is kept, and it stops when time is up", async () => {
  let k = 0; const seeds = [11, 22, 33, 44, 55], all = seeds.map((s) => js.videoLook(6, s, true)), low = Math.min(...all.map((l) => l.score));
  const best = await js.videoPick(6, true, () => seeds[k++], async () => {}, 5, () => false); assert.equal(best.score, low);
  k = 0; const one = await js.videoPick(6, true, () => seeds[k++], async () => {}, 5, () => true); assert.deepEqual([one.seed, k], [11, 1], "always at least one");
});

test("keeping the closest race favours nobody", async () => {
  let seed = 1; const wins = Array(5).fill(0), N = 400;
  for (let i = 0; i < N; i++) { const b = await js.videoPick(5, true, () => (seed += 7919), async () => {}, 3, () => false), r = js.raceStart(5, b.seed); while (!r.order.length) r.step(); wins[r.order[0]]++; }
  const chi = wins.reduce((s, x) => s + (x - N / 5) ** 2 / (N / 5), 0); assert.ok(chi < 18.5, `${wins} chi-square ${chi.toFixed(1)}`);
});

test("the headline: one line if it fits, else two of about the same length", () => {
  const wide = (t) => t.length / 20;
  assert.deepEqual(js.videoLines("Which name wins?", wide), ["Which name wins?"]);
  assert.deepEqual(js.videoLines("Who has to clean the kitchen tonight?", wide), ["Who has to clean", "the kitchen tonight?"]);
  assert.deepEqual(js.videoLines("x".repeat(40), wide), ["x".repeat(40)]);
});

test("the headline follows how it ends, unless it's their own", () => {
  assert.equal(js.videoTitle(VIDEO_SETS, "Which state wins?", false), "Which state comes last?"); assert.equal(js.videoTitle(VIDEO_SETS, "Which state comes last?", true), "Which state wins?");
  assert.equal(js.videoTitle(VIDEO_SETS, "Who does the dishes?", false), "Who does the dishes?");
});

test("every marble is below the headline at the start", () => {
  // The headline covers 470 of 1920, the picture is 360 wide and drawn 128 higher.
  for (const n of [2, 8, 12, 50, 100]) for (const first of [true, false]) { const r = js.raceStart(n, 3), top = js.videoTop(r, first) - 128; for (const b of r.balls) { const y = (b.y - top) * 3; assert.ok(y - 30 > 470 && y < 1900, `${n} ${first}: ${y}`); } }
});

test("a flag or an emoji goes on the marble, the rest is the name", () => {
  const f = (t) => { const x = js.videoFace(t); return [x.face, x.label, !!x.flag]; };
  assert.deepEqual(f("🇧🇷 Brazil"), ["🇧🇷", "Brazil", true]); assert.deepEqual(f("🍕Pizza"), ["🍕", "Pizza", false]); assert.deepEqual(f("♈ Aries"), ["♈", "Aries", false]);
  assert.deepEqual(f("👨‍👩‍👧 Us"), ["👨‍👩‍👧", "Us", false]); assert.deepEqual(f("👍🏽 Jo"), ["👍🏽", "Jo", false]); assert.deepEqual(f("❤️"), ["❤️", "❤️", false]);
  assert.deepEqual(f("AL=Alabama"), ["AL", "Alabama", false]); assert.deepEqual(f("a longer=one"), ["", "a longer=one", false]);
  for (const t of ["A", "Jo", "10"]) assert.deepEqual(f(t), [t, t, false], "short enough for the marble");
  for (const t of ["Emma", "7 Eleven", "# one", "Zoë 🍕"]) assert.deepEqual(f(t), ["", t, false]);
  for (const k of ["countries", "states", "months", "food", "animals", "signs"]) for (const n of VIDEO_SETS[k][3].split(",")) { const x = js.videoFace(n); assert.ok(x.face && /^[A-Z]/.test(x.label), n); }
});

test("no name covers a marble at the start of a video", () => {
  for (const [k, set] of Object.entries(VIDEO_SETS)) {
    const f = js.raceNames(set[3], VIDEO_MAX).map(js.videoFace), n = f.length, r = js.raceStart(n, 5), said = [];
    const c = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === "measureText" ? (t) => ({ width: t.length * 9.5 }) : p === "createLinearGradient" ? () => ({ addColorStop() {} }) : p === "fillText" ? (t, x, y) => said.push([t, x, y]) : () => {}, set: (o, p, v) => { o[p] = v; return true; } });
    js.videoDraw(c, r, { names: f.map((x) => x.label), colours: f.map(() => "#fff"), first: true, title: set[1] }, js.videoTop(r, true), 0, -1, "x");
    const names = said.filter(([t]) => f.some((x) => x.label === t)); assert.ok(n > 12 ? names.length === 0 : names.length >= 5, `${k}: ${names.length} names`);
    for (const [t, x, y] of names) for (const b of r.balls) assert.ok(Math.abs(b.y - y) >= r.R + 8 || b.x + r.R <= x || b.x - r.R >= x + t.length * 9.5, `${k}: ${t} covers a marble`);
  }
});

test("sound: hits are heard, but not a marble that only falls", () => {
  const r = js.raceStart(6, 3); let hits = 0, steps = 0; js.videoHits(r); while (!r.over) { r.step(); steps++; const h = js.videoHits(r); assert.ok(h >= 0 && h <= 1); if (h) hits++; }
  assert.ok(hits > 40 && hits < steps / 3, `${hits} of ${steps}`);
  const f = { balls: [{ vx: 0, vy: 0, done: 0 }] }; js.videoHits(f); f.balls[0].vy = 6; assert.equal(js.videoHits(f), 0);
});

test("the file: MP4 where the browser can, else WebM, else nothing", () => {
  assert.match(js.videoType((t) => true), /^video\/mp4/); assert.match(js.videoType((t) => t.startsWith("video/webm")), /^video\/webm;codecs=vp9/); assert.equal(js.videoType(() => false), "");
  assert.match(js.videoType((t) => !/mp4a/.test(t)), /webm/, "MP4 with Opus sound opens in few players");
});

test("the page, the short address in the videos, the map and the privacy page", async () => {
  const p = await page("/race/video"); assert.equal(p.status, 200); assert.ok(!/\u2014/.test(p.body), "no em dash");
  assert.match(p.headers.get("content-security-policy"), /media-src blob:/); assert.doesNotMatch((await page("/race")).headers.get("content-security-policy"), /media-src/);
  const clip = await page("/race/clip"); assert.deepEqual([clip.status, clip.headers.get("location")], [302, "/race/video?ref=clip"]);
  const ours = await page("/race/names"); assert.deepEqual([ours.status, ours.headers.get("location")], [302, "/race/video?ref=short"]);
  for (const path of ["/sitemap.xml", "/privacy", "/race", "/race/twitch"]) assert.ok((await page(path)).body.includes("/race/video"), path);
});

test("counts", async () => {
  const ref = `vid${Date.now().toString(36)}`; let k = 0;
  await countingAlone(async () => { for (const step of ["home", "made", "saved", "shared", "again", "stopped", "touched"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: `10.123.${Math.floor(Math.random() * 250)}.${++k}`, body: { tool: "racevideo", step, ref } })).status, 204, step); });
});
