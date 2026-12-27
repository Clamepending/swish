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
function raceDraw(c, race, names, colours, W, H, top) {
  const k = W / 360, high = H / k, R = race.R, course = race.course, on = (y, r) => y > top - r && y < top + high + r;
  c.save(); c.fillStyle = "#121214"; c.fillRect(0, 0, W, H); c.scale(k, k); c.translate(0, -top); c.lineCap = "round";
  const f = course.finish;
  if (on(f, 20)) for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? "#fff" : "#444"; c.fillRect(i * 15, f + j * 8, 15, 8); }
  c.strokeStyle = "#8d8d96"; c.lineWidth = 6;
  for (const w of course.walls) if (on((w[1] + w[3]) / 2, 90)) { c.beginPath(); c.moveTo(w[0], w[1]); c.lineTo(w[2], w[3]); c.stroke(); }
  for (const p of course.pegs) if (on(p[1], 30)) { c.fillStyle = p[3] > 1 ? "#f2f2f5" : "#8d8d96"; c.beginPath(); c.arc(p[0], p[1], p[2], 0, 7); c.fill(); }
  c.strokeStyle = "#f2f2f5"; c.lineWidth = 8;
  for (const m of race.bars) if (on(m.y, 90)) { c.beginPath(); c.moveTo(m.x - m.c * m.half, m.y - m.s * m.half); c.lineTo(m.x + m.c * m.half, m.y + m.s * m.half); c.stroke(); }
  const s = raceStanding(race), left = s.filter((i) => !race.balls[i].done), named = new Set(race.n <= 12 ? left : race.first ? left.slice(0, 6).concat(left.slice(-2)) : left.slice(0, 2).concat(left.slice(-6)));
  for (const i of left) { const b = race.balls[i]; if (!on(b.y, 30)) continue; c.fillStyle = colours[i]; c.beginPath(); c.arc(b.x, b.y, R, 0, 7); c.fill(); if (race.faces && race.faces[i]) c.drawImage(race.faces[i], b.x - R, b.y - R, 2 * R, 2 * R); }
  // race.big: bigger names, for a video that is watched from further away.
  const F = race.big ? 17 : 13, gap = race.big ? 14 : 11, tall = race.big ? 20 : 15;
  c.font = (race.big ? "700 " : "600 ") + F + "px system-ui, sans-serif"; c.textBaseline = "middle"; c.lineWidth = 4; c.lineJoin = "round"; c.strokeStyle = "#121214";
  // Names: right of the marble, or left, above or below when something is in the way. Whoever is about to be picked goes first (race.first: the one in front). Where there's no room, no name.
  const boxes = [], hits = (l, r, y, all) => all.some((q) => l < q[1] && q[0] < r && Math.abs(y - q[2]) < q[3]), sides = race.sides = race.sides || [], line = race.time < 0.2 && race.n <= 10;
  for (const i of race.first ? left : left.slice().reverse()) {
    const b = race.balls[i]; if (race.quiet || !named.has(i) || !on(b.y, 30)) continue;
    let t = names[i]; if (t.length > 14) t = t.slice(0, 13) + "\\u2026";
    const w = c.measureText(t).width, spot = (k) => k < 2 ? [k ? b.x - R - 5 - w : b.x + R + 5, b.y] : [Math.max(4, Math.min(356 - w, b.x - w / 2)), k === 2 ? b.y - R - gap : b.y + R + gap];
    const fits = (k, marbles) => { const [l, y] = spot(k); return l >= 3 && l + w <= 357 && !hits(l - 3, l + w + 3, y, boxes) && !(marbles && left.some((j) => j !== i && l - 2 < race.balls[j].x + R && race.balls[j].x - R < l + w + 2 && Math.abs(race.balls[j].y - y) < R + (race.big ? 9 : 7))); };
    // In a video, a name on the start line never covers a marble.
    // On the start line they're side by side, so the names go above and below by turns. Later a name stays on its side while it can.
    const order = line ? [left.filter((j) => race.balls[j].x < b.x).length % 2 ? 3 : 2] : [sides[i] || 0, 0, 1, 2, 3], k = (race.big && race.time < 0.2 ? [true] : [true, false]).reduce((got, m) => got === undefined ? order.find((q) => fits(q, m)) : got, undefined);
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
