// What a race looks like, and the names in the link. Page script (no backticks). The video is drawn with it too. Tested in test/race.test.mjs.
export const RACE_MAX = 30, RACE_NAME_MAX = 24, RACE_WHAT_MAX = 40;
export const RACE_VIEW_JS = `const raceColour = (i) => "hsl(" + Math.round((i * 137.5 + 8) % 360) + " 85% " + (i % 3 === 1 ? 72 : 60) + "%)";
// One name on each line, or with commas between. Two people with the same name get a number.
function raceNames(text, max = ${RACE_MAX}) {
  const seen = {}, out = [];
  for (const raw of String(text).split(/[\\n,;]+/)) {
    const name = raw.replace(/\\s+/g, " ").trim().slice(0, ${RACE_NAME_MAX}).trim();
    if (!name) continue;
    const k = name.toLowerCase(); seen[k] = (seen[k] || 0) + 1;
    out.push(seen[k] > 1 ? name + " " + seen[k] : name);
    if (out.length === max) break;
  }
  return out;
}
// d: { key, first (true: the first one is picked, not the last), what, names }
function racePack(d) {
  let s = ""; new TextEncoder().encode(JSON.stringify([d.key, d.first ? 1 : 0, d.what].concat(d.names))).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
}
function raceUnpack(text) {
  try {
    const l = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    if (!Array.isArray(l) || l.length < 5 || l.length > ${RACE_MAX + 3} || !/^[0-9a-f]{32}$/.test(l[0])) return null;
    const names = l.slice(3), web = /[:/@]|[a-z0-9]\\.[a-z]{2}/i;
    if (typeof l[2] !== "string" || l[2].length > ${RACE_WHAT_MAX} || web.test(l[2])) return null;
    if (names.some((n) => typeof n !== "string" || !n || n.length > ${RACE_NAME_MAX + 3} || web.test(n))) return null;
    return { key: l[0], first: l[1] === 1, what: l[2], names };
  } catch (e) { return null; }
}
async function raceCheck(d) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(racePack(d)));
  return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Everyone, best to worst right now: over the line first, then by how far down they are.
function raceStanding(race) { const left = race.balls.map((b, i) => i).filter((i) => !race.balls[i].done).sort((a, b) => race.balls[b].y - race.balls[a].y); return race.order.concat(left); }
// Where the top of the picture is. It follows whoever is about to be picked: the last one, or the one in front.
function raceCamera(race, first, high, was) {
  const s = raceStanding(race), left = s.filter((i) => !race.balls[i].done);
  let to = race.course.finish - high * 0.72;
  if (left.length && !(first && race.order.length)) to = Math.min(to, race.balls[left[first ? 0 : left.length - 1]].y - high * (first ? 0.6 : 0.36));
  to = Math.max(-70, to);
  return was === null ? to : was + (to - was) * 0.07;
}
// The start of a video: every marble gets its whole name, beside it or above or below it with a line, clear of the edges and of each other.
// wide(i, F): how wide name i is at size F. roof and ground: names stay between them. The biggest size that fits is used. null: no way to do it.
function raceLineup(balls, R, wide, roof, ground) {
  for (const F of [17, 15, 13, 11]) for (let deep = 1; deep <= 6; deep++) {
    const T = F + 3, meets = (a, b, c, d) => a < d && c < b;
    const all = balls.map((b, i) => {
      const w = wide(i, F), out = [], keep = (l) => Math.max(14, Math.min(346 - w, l));
      const add = (x, y, from, to) => {
        const p = { i, x, y, w, l: x - 3, r: x + w + 3, t: y - T / 2, b: y + T / 2, at: b.x, from, to };
        if (x < 14 || x + w > 346 || p.t < roof || p.b > ground) return;
        for (const q of balls) { if (meets(p.l, p.r, q.x - R, q.x + R) && meets(p.t, p.b, q.y - R, q.y + R)) return; if (q !== b && from < to && Math.abs(q.x - b.x) < R + 2 && meets(from, to, q.y - R, q.y + R)) return; }
        out.push(p);
      };
      add(b.x + R + 4, b.y, 0, 0); add(b.x - R - 4 - w, b.y, 0, 0);
      for (let k = 0; k < deep; k++) for (const l of new Set([keep(b.x - w / 2), keep(b.x - 7), keep(b.x + 7 - w)])) for (const way of [1, -1]) {
        const y = b.y + way * (R + 3 + T / 2 + k * T); add(l, y, way > 0 ? b.y + R : y + T / 2, way > 0 ? y - T / 2 : b.y - R);
      }
      return out;
    });
    const cut = (p, q) => p.from < p.to && p.at > q.l && p.at < q.r && meets(p.from, p.to, q.t, q.b);
    const fine = (p, q) => !(meets(p.l, p.r, q.l, q.r) && meets(p.t + 0.1, p.b, q.t + 0.1, q.b)) && !cut(p, q) && !cut(q, p) && !(Math.abs(p.at - q.at) < 5 && p.from < p.to && q.from < q.to && meets(p.from, p.to, q.from, q.to));
    // Whoever has the fewest places left goes next.
    let turns = 0; const put = (left) => {
      if (!left.length) return []; if (++turns > 400) return null;
      const next = left.reduce((a, b) => b.length < a.length ? b : a);
      for (const p of next) { const rest = left.filter((l) => l !== next).map((l) => l.filter((q) => fine(p, q))); if (rest.some((l) => !l.length)) continue; const more = put(rest); if (more) return [p].concat(more); }
      return null;
    };
    const got = all.every((l) => l.length) && put(all); if (got) return { F, names: got };
  }
  return null;
}
function raceDraw(c, race, names, colours, W, H, top) {
  const k = W / 360, high = H / k, R = race.R, course = race.course, on = (y, r) => y > top - r && y < top + high + r;
  c.save(); c.fillStyle = "#121214"; c.fillRect(0, 0, W, H); c.scale(k, k); c.translate(0, -top); c.lineCap = "round";
  const f = course.finish;
  if (on(f, 20)) for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? "#fff" : "#444"; c.fillRect(i * 15, f + j * 8, 15, 8); }
  c.strokeStyle = "#8d8d96"; c.lineWidth = 6;
  for (const w of course.walls) if (on((w[1] + w[3]) / 2, 90)) { c.beginPath(); c.moveTo(w[0], w[1]); c.lineTo(w[2], w[3]); c.stroke(); }
  for (const p of course.pegs) if (on(p[1], 30)) { c.fillStyle = p[3] > 1 ? "#f2f2f5" : "#8d8d96"; c.beginPath(); c.arc(p[0], p[1], p[2], 0, 7); c.fill(); }
  // Turning bars: their own colour, a hub and the circle they sweep. Two of them can look like a funnel for a moment, and marbles seem to go through it.
  for (const m of race.bars) if (on(m.y, 90)) {
    c.strokeStyle = "rgba(255, 159, 67, .28)"; c.lineWidth = 1.5; c.setLineDash([5, 6]); c.beginPath(); c.arc(m.x, m.y, m.half + 4, 0, 7); c.stroke(); c.setLineDash([]);
    c.strokeStyle = "#ff9f43"; c.lineWidth = 8; c.beginPath(); c.moveTo(m.x - m.c * m.half, m.y - m.s * m.half); c.lineTo(m.x + m.c * m.half, m.y + m.s * m.half); c.stroke();
    c.fillStyle = "#121214"; c.beginPath(); c.arc(m.x, m.y, 2.4, 0, 7); c.fill();
  }
  const s = raceStanding(race), left = s.filter((i) => !race.balls[i].done), named = new Set(race.n <= 12 ? left : race.first ? left.slice(0, 6).concat(left.slice(-2)) : left.slice(0, 2).concat(left.slice(-6))); if (race.mine >= 0) named.add(race.mine);
  for (const i of left) { const b = race.balls[i]; if (!on(b.y, 30)) continue; c.fillStyle = colours[i]; c.beginPath(); c.arc(b.x, b.y, R, 0, 7); c.fill(); if (race.faces && race.faces[i]) c.drawImage(race.faces[i], b.x - R, b.y - R, 2 * R, 2 * R); if (race.mine === i) { c.strokeStyle = "#fff"; c.lineWidth = 3; c.beginPath(); c.arc(b.x, b.y, R + 2.5, 0, 7); c.stroke(); } }
  // race.big: bigger names, for a video that is watched from further away.
  const F = race.big ? 17 : 13, gap = race.big ? 14 : 11, tall = race.big ? 20 : 15;
  c.font = (race.big ? "700 " : "600 ") + F + "px system-ui, sans-serif"; c.textBaseline = "middle"; c.lineWidth = 4; c.lineJoin = "round"; c.strokeStyle = "#121214";
  // Names: right of the marble, or left, above or below when something is in the way. Whoever is about to be picked goes first (race.first: the one in front). Where there's no room, no name.
  const cut = (t) => t.length > 14 ? t.slice(0, 13) + "\\u2026" : t, bold = (px) => { c.font = "700 " + px + "px system-ui, sans-serif"; };
  // In a video, a marble that shows its whole name gets no second one next to it.
  const bare = (i) => race.big && race.faces && race.faces[i] && race.faces[i].bare;
  if (race.big && race.n <= 12 && race.time < 0.3) {
    // Worked out once. The names fall with the marbles for a moment.
    if (race.lineup === undefined) race.lineup = raceLineup(race.balls, R, (i, px) => { if (bare(i)) return 0; bold(px); return c.measureText(cut(names[i])).width; }, top + 158, top + 392);
    if (race.lineup && !race.lineup.from) race.lineup.from = race.balls.map((b) => b.y);
    if (race.lineup) {
      const all = race.lineup.names.filter((p) => !bare(p.i)), down = race.balls.reduce((sum, b, i) => sum + b.y - race.lineup.from[i], 0) / race.n; c.translate(0, down); c.textAlign = "left";
      c.lineWidth = 2; c.globalAlpha = 0.75; for (const p of all) if (p.from < p.to) { c.strokeStyle = colours[p.i]; c.beginPath(); c.moveTo(race.balls[p.i].x, p.from); c.lineTo(race.balls[p.i].x, p.to); c.stroke(); }
      c.globalAlpha = 1; c.lineWidth = 4; c.strokeStyle = "#121214"; c.fillStyle = "#fff"; bold(race.lineup.F); for (const p of all) { c.strokeText(cut(names[p.i]), p.x, p.y); c.fillText(cut(names[p.i]), p.x, p.y); }
      c.restore(); return;
    }
    bold(F);
  }
  // In a video: whether a bar, a ramp or a bumper is in this box. The names look for room beside them, or marbles seem to go through.
  const edge = race.big ? 15 : 4, bars = race.big ? course.walls.concat(race.bars.map((m) => [m.x - m.c * m.half, m.y - m.s * m.half, m.x + m.c * m.half, m.y + m.s * m.half])) : [];
  const barred = (l, r, t, b) => course.pegs.some((p) => { if (p[2] < 12) return false; const x = p[0] - Math.max(l, Math.min(r, p[0])), y = p[1] - Math.max(t, Math.min(b, p[1])); return x * x + y * y < p[2] * p[2]; }) || bars.some(([x1, y1, x2, y2]) => {
    if (Math.max(y1, y2) < t || Math.min(y1, y2) > b) return false;
    let from = 0, to = 1; for (const [a, d, lo, hi] of [[x1, x2 - x1, l, r], [y1, y2 - y1, t, b]]) { if (!d) { if (a < lo || a > hi) return false; continue; } const p = (lo - a) / d, q = (hi - a) / d; from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q)); }
    return from <= to;
  });
  const boxes = [], hits = (l, r, y, all) => all.some((q) => l < q[1] && q[0] < r && Math.abs(y - q[2]) < q[3]), sides = race.sides = race.sides || [], line = race.time < 0.2 && race.n <= 10;
  for (const i of (race.first ? left : left.slice().reverse()).sort((a, b) => (b === race.mine) - (a === race.mine))) {
    const b = race.balls[i]; if ((race.quiet && i !== race.mine) || !named.has(i) || bare(i) || !on(b.y, 30)) continue;
    const t = cut(names[i]);
    const w = c.measureText(t).width, spot = (k) => k < 2 ? [k ? b.x - R - 5 - w : b.x + R + 5, b.y] : [Math.max(edge, Math.min(360 - edge - w, b.x - w / 2)), k === 2 ? b.y - R - gap : b.y + R + gap];
    const fits = (k, marbles) => { const [l, y] = spot(k); return l >= edge - 1 && l + w <= 361 - edge && !hits(l - 3, l + w + 3, y, boxes) && !(marbles > 1 && barred(l - 2, l + w + 2, y - 11, y + 11)) && !(marbles && left.some((j) => j !== i && l - 2 < race.balls[j].x + R && race.balls[j].x - R < l + w + 2 && Math.abs(race.balls[j].y - y) < R + (race.big ? 9 : 7))); };
    // In a video, or when one marble is yours (race.mine, on /race/today), a name never covers a marble, and in a video never a bar, a ramp or a bumper either: then it's left out for a moment. race.quiet: no names but yours.
    // On the start line they're side by side, so the names go above and below by turns. Later a name stays on its side while it can.
    const order = line ? [left.filter((j) => race.balls[j].x < b.x).length % 2 ? 3 : 2] : [sides[i] || 0, 0, 1, 2, 3], k = (race.big ? [2] : race.mine >= 0 ? [1] : [1, 0]).reduce((got, m) => got === undefined ? order.find((q) => fits(q, m)) : got, undefined);
    if (k === undefined) continue;
    if (!line) sides[i] = k;
    const [x, y] = spot(k); boxes.push([x, x + w, y, tall]);
    c.textAlign = "left"; c.strokeText(t, x, y); c.fillStyle = "#fff"; c.fillText(t, x, y);
  }
  c.restore();
}
// The end: whoever was picked, big, over the finish.
function raceEnd(c, name, what, colour, W, H, face) {
  const k = W / 360, fit = (t, size) => { c.font = "800 " + size * k + "px system-ui, sans-serif"; const w = c.measureText(t).width; if (w > W * 0.88) c.font = "800 " + size * k * W * 0.88 / w + "px system-ui, sans-serif"; };
  c.save(); c.fillStyle = "rgba(18, 18, 20, .82)"; c.fillRect(0, 0, W, H);
  c.fillStyle = colour; c.beginPath(); c.arc(W / 2, H * 0.34, 58 * k, 0, 7); c.fill(); if (face) c.drawImage(face, W / 2 - 58 * k, H * 0.34 - 58 * k, 116 * k, 116 * k);
  c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
  fit(name, 46); c.fillText(name, W / 2, H * 0.6); fit(what, 30); c.fillText(what, W / 2, H * 0.72);
  c.restore();
}`;
