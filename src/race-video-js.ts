// The picture and the sound of a race video for /race/video, as a page script (no backticks). Drawn on 1080 by 1920.
// The phone apps put their buttons over the bottom quarter and the right edge, so nothing that matters is there. Tested in test/race-video.test.mjs.
export const VIDEO_MAX = 100, VIDEO_TITLE_MAX = 40;
// Button, headline if the first one wins, headline if the last one loses, names. "names" is what the page starts with.
export const VIDEO_SETS: Record<string, [string, string, string, string]> = {
  names: ["First names", "Which name wins?", "Which name comes last?", "Emma,Liam,Olivia,Noah,Mia,Leo,Ava,Theo"],
  countries: ["Countries", "Which country wins?", "Which country comes last?", "🇦🇷 Argentina,🇦🇺 Australia,🇧🇷 Brazil,🇨🇦 Canada,🇨🇱 Chile,🇨🇴 Colombia,🇪🇬 Egypt,🇫🇷 France,🇩🇪 Germany,🇬🇭 Ghana,🇬🇷 Greece,🇮🇳 India,🇮🇩 Indonesia,🇮🇪 Ireland,🇮🇹 Italy,🇯🇵 Japan,🇰🇪 Kenya,🇲🇽 Mexico,🇲🇦 Morocco,🇳🇱 Netherlands,🇳🇬 Nigeria,🇳🇴 Norway,🇵🇰 Pakistan,🇵🇭 Philippines,🇵🇱 Poland,🇵🇹 Portugal,🇿🇦 South Africa,🇰🇷 South Korea,🇪🇸 Spain,🇹🇷 Turkey,🇬🇧 UK,🇺🇸 USA"],
  food: ["Food", "Which food wins?", "Which food comes last?", "🍕 Pizza,🍔 Burger,🌮 Taco,🍣 Sushi,🍟 Fries,🍩 Donut,🍦 Ice cream,🥞 Pancakes,🍜 Ramen,🥑 Avocado,🍪 Cookie,🍓 Strawberry"],
  animals: ["Animals", "Which animal wins?", "Which animal comes last?", "🐶 Dog,🐱 Cat,🐼 Panda,🦊 Fox,🐸 Frog,🐧 Penguin,🦁 Lion,🐢 Turtle,🦄 Unicorn,🐙 Octopus,🦈 Shark,🐝 Bee"],
  states: ["US states", "Which state wins?", "Which state comes last?", "AL=Alabama,AK=Alaska,AZ=Arizona,AR=Arkansas,CA=California,CO=Colorado,CT=Connecticut,DE=Delaware,FL=Florida,GA=Georgia,HI=Hawaii,ID=Idaho,IL=Illinois,IN=Indiana,IA=Iowa,KS=Kansas,KY=Kentucky,LA=Louisiana,ME=Maine,MD=Maryland,MA=Massachusetts,MI=Michigan,MN=Minnesota,MS=Mississippi,MO=Missouri,MT=Montana,NE=Nebraska,NV=Nevada,NH=New Hampshire,NJ=New Jersey,NM=New Mexico,NY=New York,NC=North Carolina,ND=North Dakota,OH=Ohio,OK=Oklahoma,OR=Oregon,PA=Pennsylvania,RI=Rhode Island,SC=South Carolina,SD=South Dakota,TN=Tennessee,TX=Texas,UT=Utah,VT=Vermont,VA=Virginia,WA=Washington,WV=West Virginia,WI=Wisconsin,WY=Wyoming"],
  months: ["Birth months", "Which birth month wins?", "Which birth month is last?", "JAN=January,FEB=February,MAR=March,APR=April,MAY=May,JUN=June,JUL=July,AUG=August,SEP=September,OCT=October,NOV=November,DEC=December"],
  letters: ["A to Z", "Does your letter win?", "Is your letter last?", "A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,Q,R,S,T,U,V,W,X,Y,Z"],
  signs: ["Star signs", "Which star sign wins?", "Which star sign comes last?", "♈ Aries,♉ Taurus,♊ Gemini,♋ Cancer,♌ Leo,♍ Virgo,♎ Libra,♏ Scorpio,♐ Sagittarius,♑ Capricorn,♒ Aquarius,♓ Pisces"],
};
export const RACE_VIDEO_JS = `const VIDEO_IN = 1.4, VIDEO_OUT = 2.8;
// The race is over for the video when it's clear who is picked: the first one and two behind it, or everybody.
function videoDone(race, first) { return first ? race.order.length >= Math.min(3, race.n) : race.over; }
// "\u{1F1E7}\u{1F1F7} Brazil" becomes a marble with the flag on it and the name Brazil. An emoji on its own keeps itself as the name.
// One or two letters go on the marble as they are, and AL=Alabama puts AL on it. bare: the marble shows the whole name.
function videoFace(name) {
  const own = /^([^=]{1,3})=\\s*(.+)$/.exec(name); if (own) return { face: own[1].trim(), label: own[2], text: true };
  const m = /^(\\p{RI}\\p{RI}|\\p{Extended_Pictographic}(?:\\uFE0F|\\p{EMod}|\\u200D\\p{Extended_Pictographic})*)\\s*(.*)$/u.exec(name); if (!m) { const all = [...name].length < 3; return { face: all ? name : "", label: name, text: true, bare: all }; }
  return { face: m[1], label: m[2] || m[1], bare: !m[2], flag: /^\\p{RI}/u.test(m[1]) };
}
// The picture for a marble: a flag fills it, any other emoji sits on the marble's own colour.
function videoSprite(f, colour) {
  if (!f.face) return null;
  const k = document.createElement("canvas"), Z = 348, g = k.getContext("2d"); k.bare = f.bare; k.width = k.height = Z;
  g.beginPath(); g.arc(Z / 2, Z / 2, Z / 2, 0, 7); g.clip(); g.fillStyle = f.flag ? "#fff" : colour; g.fillRect(0, 0, Z, Z); g.fillStyle = "#121214"; g.textAlign = "center"; g.textBaseline = "alphabetic";
  // Measured, because every system draws its emoji at another height and width.
  const at = (px) => { g.font = (f.text ? "800 " : "") + px + "px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif"; const q = g.measureText(f.face); return { w: q.width, up: q.actualBoundingBoxAscent, down: q.actualBoundingBoxDescent }; };
  const q = at(200), high = Math.max(1, q.up + q.down), px = 200 * (f.flag ? Math.max(Z * 1.32 / high, Z * 1.02 / q.w) : Math.min(Z * (f.text ? 0.5 : 0.7) / high, Z * 0.7 / q.w)), r = at(px); g.fillText(f.face, Z / 2, Z / 2 + (r.up - r.down) / 2);
  return k;
}
// How long it takes and how close it is: the seconds between the one who is picked and the next, less for every change of who that is near the end.
function videoLook(n, seed, first) {
  const race = raceStart(n, seed), lead = []; let was = -1;
  while (!videoDone(race, first) && race.time < 90) { for (let i = 0; i < 12 && !videoDone(race, first); i++) race.step(); const s = raceStanding(race), w = s[first ? 0 : n - 1]; if (w !== was) { was = w; lead.push(race.time); } }
  const o = race.order, a = race.balls[o[first ? 0 : n - 1]].done, b = race.balls[o[first ? 1 : n - 2]].done;
  return { seed, time: race.time, score: Math.min(3, Math.abs(a - b)) - 0.4 * Math.min(4, lead.filter((t) => t > a - 6 && t < a).length) };
}
// Looks at a few races and keeps the closest. Which name wins plays no part. turn() lets the page breathe in between.
async function videoPick(n, first, draw, turn, tries, until) {
  let best = null; for (let i = 0; i < tries && !(best && until()); i++) { const l = videoLook(n, draw(), first); if (!best || l.score < best.score) best = l; await turn(); } return best;
}
// Where the picture starts: high enough to see every row, below the headline.
function videoTop(race, first) { return Math.min(raceCamera(race, first, 450, null), Math.min(...race.balls.map((b) => b.y)) - 48); }
// The other headline when "How it ends" changes, but only if nobody has written their own.
function videoTitle(sets, title, first) { const s = Object.values(sets).find((x) => x[1] === title || x[2] === title); return s ? s[first ? 1 : 2] : title; }
// The headline on one line or two, as big as fits.
function videoLines(text, wide) {
  const words = text.trim().split(/\\s+/); let best = [text.trim()];
  if (wide(best[0]) <= 1) return best;
  for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")]; if (Math.max(...two.map(wide)) < Math.max(...best.map(wide))) best = two; }
  return best;
}
// One picture. t: seconds from the start of the video. end: seconds since it was over, or -1.
function videoDraw(c, race, d, top, t, end, address) {
  const W = 1080, H = 1920, font = (w, px) => { c.font = w + " " + px + "px system-ui, sans-serif"; }, s = raceStanding(race), who = s[d.first ? 0 : s.length - 1];
  const say = (text, y, w, px, colour, room) => { font(w, px); const l = c.measureText(text).width; if (l > room) font(w, px * room / l); c.fillStyle = colour; c.fillText(text, W / 2, y); };
  race.big = true; race.faces = d.faces; race.quiet = t < VIDEO_IN && race.n > 12; raceDraw(c, race, d.names, d.colours, W, H, top - 128);
  c.save(); c.textAlign = "center"; c.textBaseline = "middle";
  if (end >= 0.35) {
    raceEnd(c, d.names[who], d.first ? "wins!" : "is last!", d.colours[who], W, 1500, d.faces && d.faces[who]); c.fillStyle = "rgba(18, 18, 20, .82)"; c.fillRect(0, 1500, W, 420);
  } else {
    const g = c.createLinearGradient(0, 380, 0, 470); g.addColorStop(0, "#121214"); g.addColorStop(1, "rgba(18, 18, 20, 0)"); c.fillStyle = "#121214"; c.fillRect(0, 0, W, 381); c.fillStyle = g; c.fillRect(0, 380, W, 90);
  }
  if (end < 0.35) {
    font(800, 88); const lines = videoLines(d.title, (x) => c.measureText(x).width / 960);
    lines.forEach((l, i) => say(l, lines.length > 1 ? 112 + i * 88 : 152, 800, lines.length > 1 ? 80 : 88, "#fff", 960));
    say(t < VIDEO_IN ? "Pick one!" : (d.first ? "In front: " : "Last: ") + d.names[who], 278, 700, 60, "#ffc933", 960);
    if (t < VIDEO_IN) say(String(Math.max(1, Math.ceil(3 - t / VIDEO_IN * 3))), race.n > 12 ? 1050 : 1310, 800, 300, "#fff", 960);
  }
  say(address, end >= 0.35 ? 1265 : 356, 600, end >= 0.35 ? 44 : 36, end >= 0.35 ? "#fff" : "#c8c8d0", 960);
  c.restore();
}
// How hard marbles hit something in this step: 0 to 1 for the hardest, by how much a marble's speed changed.
function videoHits(race) {
  let most = 0; for (const b of race.balls) { const x = b.vx, y = b.vy; if (b.ox !== undefined && !b.done) most = Math.max(most, Math.hypot(x - b.ox, y - b.oy)); b.ox = x; b.oy = y; }
  return most < 90 ? 0 : Math.min(1, most / 500);
}
// MP4 with Opus sound isn't on the list: browsers without AAC offer it, but many players can't open it.
function videoType(can) { return ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(can) || ""; }`;
