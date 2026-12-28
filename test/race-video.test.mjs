import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";
import { RACE_VIDEO_JS, VIDEO_MAX, VIDEO_SETS, VIDEO_TITLE_MAX } from "../src/race-video-js.ts";

// /race/video: type names, get an upright video of their race to post.
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}\n${RACE_VIDEO_JS}; return { raceStart, raceDraw, raceCamera, raceNames, videoDone, videoLook, videoPick, videoLines, videoHits, videoType, videoDraw, videoTop, videoTitle, videoFace, raceColour };`)();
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

// What videoDraw writes and draws: names as [text, left, y, width, font size], lines to the names, all in the race's own units.
function drawn(names, seed, first, before = 0) {
  const f = js.raceNames(names, VIDEO_MAX).map(js.videoFace), r = js.raceStart(f.length, seed), said = [], lines = []; let at, top = js.videoTop(r, first);
  while (r.time < before) { r.step(); top = js.raceCamera(r, first, 450, top); }
  const px = (o) => Number(/(\d+)px/.exec(o.font)[1]);
  const c = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === "measureText" ? (t) => ({ width: [...t].length * px(o) * 0.6 }) : p === "createLinearGradient" ? () => ({ addColorStop() {} }) : p === "fillText" ? (t, x, y) => said.push([t, x, y, [...t].length * px(o) * 0.6, px(o)]) : p === "moveTo" ? (x, y) => { at = [x, y]; } : p === "lineTo" ? (x, y) => lines.push([...at, x, y]) : () => {}, set: (o, p, v) => { o[p] = v; return true; } });
  js.videoDraw(c, r, { names: f.map((x) => x.label), colours: f.map(() => "#fff"), faces: f.map((x) => x.face ? { bare: x.bare } : null), first, title: "x" }, top, before ? 1.4 + before : 0, -1, "address");
  const short = (t) => t.length > 14 ? t.slice(0, 13) + "\u2026" : t;
  return { r, top, labels: f.map((x) => short(x.label)), names: said.filter((q) => q[4] < 20 && f.some((x) => short(x.label) === q[0])), lines };
}
const crosses = ([x1, y1, x2, y2], l, r, t, b) => { for (let i = 0; i <= 60; i++) { const x = x1 + (x2 - x1) * i / 60, y = y1 + (y2 - y1) * i / 60; if (x > l && x < r && y > t && y < b) return true; } return false; };

test("at the start of a video every marble has its whole name, clear of everything else and of the edges", () => {
  const long = ["Alexander the 1", "Bartholomew", "Christopherson", "Wolfgang", "Maximilian", "Konstantinos", "Evangeline", "Guadalupe Maria", "Montgomery", "Seraphina Rose", "Thaddeus", "Wilhelmina"];
  const lists = Object.values(VIDEO_SETS).map((s) => s[3]).filter((l) => l.split(",").length <= 12).concat([2, 3, 7, 9, 10, 11, 12].map((n) => long.slice(0, n).join(",")));
  for (const list of lists) for (const seed of [1, 5, 2074, 4024, 5089, 7058]) for (const first of [true, false]) {
    const { r, top, labels, names, lines } = drawn(list, seed, first), what = `${list.slice(0, 20)} ${labels.length} ${seed}`;
    assert.deepEqual(names.map((q) => q[0]).sort(), labels.slice().sort(), what);
    for (const [t, x, y, w, size] of names) {
      const h = size * 0.5, box = [x, x + w, y - h, y + h]; assert.ok(size >= 11, `${what}: ${t} is ${size}`);
      assert.ok(x >= 14 && x + w <= 346, `${what}: ${t} is at the edge`); assert.ok((y - h - top + 128) * 3 > 470, `${what}: ${t} is under the headline`); assert.ok((y + h - top + 128) * 3 < 1180, `${what}: ${t} is under the countdown`);
      for (const b of r.balls) assert.ok(b.x + r.R <= x || b.x - r.R >= x + w || Math.abs(b.y - y) >= r.R + h, `${what}: ${t} covers a marble`);
      for (const q of names) if (q[0] !== t) assert.ok(q[1] >= x + w || q[1] + q[3] <= x || Math.abs(q[2] - y) >= h + q[4] / 2, `${what}: ${t} over ${q[0]}`);
    }
    // A name is next to its marble or has a line to it, and no line runs through a name.
    names.forEach(([t, x, y, w, size]) => { const b = r.balls[labels.indexOf(t)], line = lines.find((l) => Math.abs(l[0] - b.x) < 0.01 && Math.abs(l[2] - b.x) < 0.01 && Math.min(Math.abs(l[1] - y), Math.abs(l[3] - y)) < size); assert.ok(line || Math.abs(b.y - y) < r.R + size + 8, `${what}: ${t} is far from its marble`); });
    for (const l of lines.filter((q) => q[0] === q[2] && r.balls.some((b) => b.x === q[0]))) for (const [t, x, y, w, size] of names) assert.ok(!crosses(l, x, x + w, y - size * 0.4, y + size * 0.4), `${what}: a line through ${t}`);
  }
});

test("every name is still there when the marbles start to fall", () => {
  for (const k of ["food", "animals", "months", "signs", "names"]) for (const seed of [5, 2074, 4024, 5089, 7058]) { const { labels, names } = drawn(VIDEO_SETS[k][3], seed, true, 0.25); assert.deepEqual(names.map((q) => q[0]).sort(), labels.slice().sort(), `${k} ${seed}`); }
});

test("more than 12 marbles start without names", () => { for (const k of ["countries", "states"]) assert.equal(drawn(VIDEO_SETS[k][3], 5, true).names.length, 0); for (const q of drawn(VIDEO_SETS.countries[3], 1004, true, 0.2).names) assert.equal(q[4], 17, "and get them in the usual size"); });

test("a marble that shows its whole name gets no second one next to it", () => {
  for (const list of [VIDEO_SETS.letters[3], "A,B,C,D", "Jo,Al,\u{1F355}"]) for (const t of [0, 0.1, 0.4, 1.1, 3, 6, 9, 12]) assert.deepEqual(drawn(list, 6065, true, t).names, [], `${list.slice(0, 9)} at ${t}`);
  assert.deepEqual(drawn("A,Emma,AL=Alabama,\u{1F355} Pizza", 5, true).names.map((q) => q[0]).sort(), ["Alabama", "Emma", "Pizza"], "the others keep theirs");
});

test("during a video names stay off the edges, and never lie on a bar, a ramp or a bumper", () => {
  let all = 0, over = 0, marbles = 0, bumpers = 0;
  for (const [k, seed] of [["food", 2074], ["animals", 4024], ["states", 3030], ["months", 5089], ["signs", 7058]]) for (let t = 1; t < 13; t += 0.4) {
    const { r, names } = drawn(VIDEO_SETS[k][3], seed, true, t), bars = r.course.walls.concat(r.bars.map((m) => [m.x - m.c * m.half, m.y - m.s * m.half, m.x + m.c * m.half, m.y + m.s * m.half]));
    for (const [n, x, y, w, size] of names) { all++; assert.ok(x >= 13.9 && x + w <= 346.1, `${k} ${seed} ${t}: ${n} is at the edge`); if (bars.some((b) => crosses(b, x, x + w, y - size / 2, y + size / 2))) over++; if (r.course.pegs.some((p) => p[2] >= 12 && Math.hypot(p[0] - Math.max(x, Math.min(x + w, p[0])), p[1] - Math.max(y - 7, Math.min(y + 7, p[1]))) < p[2])) bumpers++; marbles += r.balls.filter((b) => !b.done && b.x + r.R > x && b.x - r.R < x + w && Math.abs(b.y - y) < r.R + size * 0.4).length; }
  }
  assert.equal(marbles, 0, "a name covers a marble");
  assert.ok(all > 300 && over === 0, `${over} of ${all} names are over a bar or ramp`); assert.ok(bumpers === 0, `${bumpers} of ${all} names are over a bumper`);
});

test("a turning bar doesn't look like a ramp: its own colour, a hub, and the circle it sweeps", () => {
  const r = js.raceStart(8, 3), m = r.bars[0], top = m.y - 200, lines = [], rounds = []; let from = null;
  const c = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === "measureText" ? (t) => ({ width: t.length * 7 }) : p === "moveTo" ? (x, y) => { from = [x, y]; } : p === "lineTo" ? (x, y) => lines.push([o.strokeStyle, ...from, x, y]) : p === "arc" ? (x, y, q) => rounds.push([x, y, q]) : () => {}, set: (o, p, v) => { o[p] = v; return true; } });
  js.raceDraw(c, r, Array(8).fill("A"), Array(8).fill("#fff"), 360, 640, top);
  const turning = lines.filter((l) => r.bars.some((b) => Math.abs((l[1] + l[3]) / 2 - b.x) < 0.01 && Math.abs((l[2] + l[4]) / 2 - b.y) < 0.01)), still = lines.filter((l) => !turning.includes(l));
  assert.ok(turning.length >= 2 && still.length >= 1, `${turning.length} turning, ${still.length} still`); for (const l of turning) for (const w of still) assert.notEqual(l[0], w[0]);
  const at = rounds.filter((q) => q[0] === m.x && q[1] === m.y).map((q) => q[2]); assert.ok(at.some((q) => q < 6), "a hub"); assert.ok(at.some((q) => q >= m.half && q < m.half + 10), "its circle");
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
