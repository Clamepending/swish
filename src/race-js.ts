// The race on /race, as a page script (no backticks). Everyone with a link has to see the same race, on any phone, so it only uses + - * /,
// Math.sqrt and Math.imul, which every browser rounds the same way. Math.sin and friends may differ in the last digit, and one digit is
// enough to change who loses. Tested on its own (test/race.test.mjs), and the video is made with it too.
export const RACE_JS = `function raceRandom(seed) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function raceMix(list, random) { const l = list.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)), x = l[i]; l[i] = l[j]; l[j] = x; } return l; }
// Between a peg and the side there's either no gap or one a marble fits through, or marbles get stuck there.
// The course: 360 wide, made of parts in an order the seed picks. pegs are [x, y, radius, bounce], walls [x1, y1, x2, y2], bars [x, y, half length, turns].
function raceCourse(random) {
  const pegs = [], walls = [], bars = [];
  let y = 150;
  const parts = {
    pegs() { for (let r = 0; r < 6; r++) for (let x = r % 2 ? 30 : 0; x <= 360; x += 60) pegs.push([x % 360 ? x + random() * 4 - 2 : x, y + r * 42, 5, 0.5]); y += 270; },
    ramps() { const flip = random() < 0.5; for (let r = 0; r < 3; r++) { const left = (r % 2 === 0) !== flip; walls.push(left ? [0, y, 278, y + 84] : [360, y, 82, y + 84]); y += 122; } y += 10; },
    funnel() { walls.push([0, y, 142, y + 120], [360, y, 218, y + 120]); pegs.push([180 + random() * 8 - 4, y + 178, 12, 0.7]); for (const x of [60, 120, 240, 300]) pegs.push([x, y + 222, 6, 0.5]); y += 270; },
    spinners() { const way = random() < 0.5 ? 1 : -1; bars.push([100, y + 60, 62, way], [260, y + 60, 62, -way], [180, y + 170, 70, way]); for (const x of [0, 360]) pegs.push([x, y + 170, 24, 0.6]); y += 270; },
    bumpers() { for (const [x, d] of [[70, 0], [180, 20], [290, 0], [125, 100], [235, 100], [60, 180], [180, 170], [300, 180]]) pegs.push([x + random() * 10 - 5, y + d, 20, 1.05]); y += 250; },
  };
  for (const name of ["pegs"].concat(raceMix(["ramps", "funnel", "spinners", "bumpers"], random), ["pegs", "ramps"])) { parts[name](); y += 26; }
  return { pegs, walls, bars, finish: y + 40 };
}
// n marbles, a whole number as seed. step() moves on by 1/120 of a second. order fills up with who crossed the line, first to last.
function raceStart(n, seed) {
  const random = raceRandom(seed), course = raceCourse(random), R = n > 16 ? 8 : 10, DT = 1 / 240, G = 620, balls = [], cells = [], CELL = 60, order = [];
  const at = (y) => Math.max(0, Math.floor(y / CELL)), add = (kind, o, top, bottom) => { for (let c = at(top - R - 2); c <= at(bottom + R + 2); c++) (cells[c] = cells[c] || { pegs: [], walls: [] })[kind].push(o); };
  course.pegs.forEach((p) => add("pegs", p, p[1] - p[2], p[1] + p[2]));
  course.walls.forEach((w) => add("walls", w, Math.min(w[1], w[3]), Math.max(w[1], w[3])));
  // Turning bars: the direction is turned a little every step, without sine or cosine.
  const bars = course.bars.map(([x, y, half, way]) => ({ x, y, half, way, c: 1, s: 0 })), TC = 0.99997, TS = Math.sqrt(1 - TC * TC);
  // Who starts where is drawn too, so no place in the list is better than another.
  const slots = raceMix(Array.from({ length: n }, (_, i) => i), random), across = Math.min(n, 10);
  for (let i = 0; i < n; i++) { const k = slots[i], row = Math.floor(k / across), inRow = Math.min(across, n - row * across); balls.push({ x: 180 + (k % across - (inRow - 1) / 2) * Math.min(58, 330 / across) + random() * 4 - 2, y: 70 - row * 26, vx: random() * 40 - 20, vy: 0, done: 0, best: 0, since: 0 }); }
  const hit = (b, nx, ny, deep, bounce, wx, wy) => { b.x += nx * deep; b.y += ny * deep; const v = (b.vx - wx) * nx + (b.vy - wy) * ny; if (v < 0) { b.vx -= (1 + bounce) * v * nx; b.vy -= (1 + bounce) * v * ny; } };
  const wall = (b, x1, y1, x2, y2, half, bounce, spin) => {
    const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / (dx * dx + dy * dy))), px = x1 + t * dx, py = y1 + t * dy, ex = b.x - px, ey = b.y - py, d2 = ex * ex + ey * ey, min = R + half;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2); hit(b, ex / d, ey / d, min - d, bounce, spin ? -(py - spin.y) * spin.w : 0, spin ? (px - spin.x) * spin.w : 0);
  };
  const race = { n, R, balls, course, bars, order, time: 0, over: false };
  let steps = 0;
  function small() {
    steps++;
    for (const m of bars) { const s = TS * m.way, c = m.c * TC - m.s * s, d = m.c * s + m.s * TC, l = Math.sqrt(c * c + d * d); m.c = c / l; m.s = d / l; }
    for (const b of balls) {
      if (b.done) continue;
      b.vy += G * DT; b.vx *= 0.9994; b.vy *= 0.9994; b.x += b.vx * DT; b.y += b.vy * DT;
      if (b.x < R) hit(b, 1, 0, R - b.x, 0.5, 0, 0); else if (b.x > 360 - R) hit(b, -1, 0, b.x - 360 + R, 0.5, 0, 0);
      const cell = cells[at(b.y)];
      if (cell) {
        for (const p of cell.pegs) { const ex = b.x - p[0], ey = b.y - p[1], min = R + p[2], d2 = ex * ex + ey * ey; if (d2 < min * min && d2 > 0) { const d = Math.sqrt(d2); hit(b, ex / d, ey / d, min - d, p[3], 0, 0); } }
        for (const w of cell.walls) wall(b, w[0], w[1], w[2], w[3], 3, 0.3);
      }
      for (const m of bars) if (Math.abs(b.y - m.y) < m.half + R + 4) wall(b, m.x - m.c * m.half, m.y - m.s * m.half, m.x + m.c * m.half, m.y + m.s * m.half, 4, 0.5, { x: m.x, y: m.y, w: 1.86 * m.way });
      // Stuck for a second and a half: a nudge.
      if (b.y > b.best + 4) { b.best = b.y; b.since = steps; } else if (steps - b.since > 360) { b.vx = random() < 0.5 ? -150 : 150; b.vy = -120; b.since = steps; }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = balls[i], b = balls[j]; if (a.done || b.done) continue;
      const ex = b.x - a.x, ey = b.y - a.y, d2 = ex * ex + ey * ey;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = ex / d, ny = ey / d, push = (2 * R - d) / 2, v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      if (v < 0) { const k = 0.9 * v; a.vx += k * nx; a.vy += k * ny; b.vx -= k * nx; b.vy -= k * ny; }
    }
    // Over the line, lowest first if two cross in the same step. After 90 seconds the rest are placed as they lie.
    const late = steps >= 21600, over = balls.map((b, i) => i).filter((i) => !balls[i].done && (late || balls[i].y > course.finish)).sort((i, j) => balls[j].y - balls[i].y || i - j);
    for (const i of over) { order.push(i); balls[i].done = steps / 240; }
    race.over = order.length === n;
  }
  race.step = () => { if (!race.over) { small(); if (!race.over) small(); } race.time = steps / 240; };
  race.finish = () => { while (!race.over) race.step(); return race; };
  return race;
}`;
