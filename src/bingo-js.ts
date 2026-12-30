// Page script for /bingo: lines, who's first, the size of the text, and the picture. Tested on its own (test/bingo.test.mjs).
// Page script rules: no backticks, no dollar-brace.
export const BINGO_JS = `const LINES = [0, 1, 2, 3, 4].flatMap((i) => [[0, 1, 2, 3, 4].map((j) => i * 5 + j), [0, 1, 2, 3, 4].map((j) => j * 5 + i)]).concat([[0, 6, 12, 18, 24], [4, 8, 12, 16, 20]]);
// marks: the squares that have happened, in order. first: which of them finished the first line, or -1. away: squares missing from the nearest line.
function score(card, marks) {
  const when = card.map((x) => marks.indexOf(x));
  when.splice(12, 0, -2); // the free middle
  let lines = 0, away = 5, first = -1;
  for (const l of LINES) {
    const missing = l.filter((i) => when[i] === -1).length, last = Math.max(...l.map((i) => when[i]));
    away = Math.min(away, missing);
    if (!missing) { lines++; if (first < 0 || last < first) first = last; }
  }
  return { lines, away, first, done: when.filter((w) => w >= 0).length };
}
// Who had bingo first, or who's closest. Nobody is closest until something has happened to one of them.
function standings(people, marks) {
  const all = people.map((p) => ({ name: p.name, s: score(p.card, marks) })), won = all.filter((p) => p.s.lines);
  if (won.length) { const at = Math.min(...won.map((p) => p.s.first)); return { won: true, names: won.filter((p) => p.s.first === at).map((p) => p.name), away: 0, at }; }
  const away = Math.min(...all.map((p) => p.s.away));
  return { won: false, names: away > 3 ? [] : all.filter((p) => p.s.away === away).map((p) => p.name), away, at: -1 };
}
// The card a new visitor starts on. For new messages about goals, link to /bingo?start=goals&ref=NAME: any ref works, nothing to add here.
// The names below are links we sent before that existed.
function firstPack(ref, search) { return new URLSearchParams(search || "").get("start") === "goals" || ["durham", "greenville", "ucnj", "ridgefield", "southcoastal", "lakecity", "movieblog", "stcharles"].includes(ref) ? "goals" : "friends"; }
// Where the square this person wrote last went. A full card can't take it, so it may be on some cards or none. "" if they wrote none.
function placed(v, name) {
  const ids = Object.keys(v.squares).filter((c) => /^[1-9]/.test(c) && v.squares[c].by === name).map(Number);
  if (!ids.length) return "";
  const id = String(Math.max(...ids)), all = v.people.length, n = v.people.filter((p) => p.card.indexOf(id) >= 0).length;
  if (!n) return "Saved, but no card has room for it right now. Friends who join later may get it.";
  return n < all ? "Added to " + n + " of " + all + " cards." : all === 1 ? "Added to your card." : "Added to all " + all + " cards.";
}
// The biggest size at which the text fits the box, and where its lines break. A word that's too long is cut at the smallest size only.
function fit(text, width, height, max, min, measure) {
  for (let size = max; ; size--) {
    const lines = [];
    let ok = true;
    for (let w of text.split(" ")) {
      const last = lines[lines.length - 1];
      if (last !== undefined && measure(last + " " + w, size) <= width) { lines[lines.length - 1] = last + " " + w; continue; }
      if (measure(w, size) > width) {
        if (size > min) { ok = false; break; }
        while (measure(w, size) > width) { let n = w.length - 1; while (n > 1 && measure(w.slice(0, n), size) > width) n--; lines.push(w.slice(0, n)); w = w.slice(n); }
      }
      lines.push(w);
    }
    if (ok && (lines.length * size * 1.15 <= height || size <= min)) return { size, lines };
  }
}
// Smaller text in a square that's too full.
function shrink(b) {
  b.style.fontSize = "";
  for (let size = parseFloat(getComputedStyle(b).fontSize); size > 8 && (b.scrollHeight > b.clientHeight || b.scrollWidth > b.clientWidth); size -= 0.5) b.style.fontSize = size - 0.5 + "px";
}
const COLOURS = { ink: ["#ffffff", "#111111", "#111111", "#ffffff"], pink: ["#ffe3ec", "#4a0d23", "#d6336c", "#ffffff"], green: ["#e3f4e6", "#0f3318", "#2b8a3e", "#ffffff"], blue: ["#e2eeff", "#0b2550", "#1c62d1", "#ffffff"] };
// 1080 by 1350, the tallest picture that isn't cropped in a feed. texts: 25, with the free square in the middle.
function picture(title, texts, done, colour, address) {
  const c = document.createElement("canvas"), x = c.getContext("2d"), [back, ink, on, onText] = COLOURS[colour] || COLOURS.ink, font = (s, b) => (b ? "700 " : "500 ") + s + "px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const measure = (bold) => (t, s) => { x.font = font(s, bold); return x.measureText(t).width; };
  c.width = 1080; c.height = 1350;
  x.fillStyle = back; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = ink; x.textAlign = "center"; x.textBaseline = "middle";
  const t = fit(title, 960, 130, 84, 40, measure(true));
  x.font = font(t.size, true);
  t.lines.forEach((l, i) => x.fillText(l, 540, 105 + (i - (t.lines.length - 1) / 2) * t.size * 1.1));
  const size = 196, high = 206, gap = 6, left = (1080 - 5 * size - 4 * gap) / 2, top = 190;
  texts.forEach((text, i) => {
    const px = left + (i % 5) * (size + gap), py = top + Math.floor(i / 5) * (high + gap), free = i === 12, f = fit(text, size - 22, high - 22, free ? 44 : 30, 15, measure(free));
    x.fillStyle = free || done[i] ? on : "#ffffff"; x.fillRect(px, py, size, high);
    x.strokeStyle = ink; x.lineWidth = 3; x.strokeRect(px, py, size, high);
    x.fillStyle = free || done[i] ? onText : "#111111"; x.font = font(f.size, free);
    f.lines.forEach((l, j) => x.fillText(l, px + size / 2, py + high / 2 + (j - (f.lines.length - 1) / 2) * f.size * 1.15));
  });
  x.fillStyle = ink; x.font = font(34, true); x.fillText("Make yours: " + address, 540, 1298);
  return c;
}`;
