// /race/2027: one tap runs a marble race of your own, and whoever wins is what 2027 brings you. For fun, around New Year.
// The race and the result stay in the browser; we only count that somebody raced, never what they got. Page script rules: no backticks,
// no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { RACE_JS } from "./race-js";
import { RACE_VIDEO_JS } from "./race-video-js";
import { RACE_VIEW_JS } from "./race-view-js";
import { RACE_YEAR_JS, YEAR_THINGS } from "./race-year-js";

const FAQ: [string, string][] = [
  ["Is it the same race for everyone?", "No. Your browser draws a new race when you press the button, so yours is your own. Your friends get theirs."],
  ["Is it real?", "The race is: every bounce is worked out, and nobody knows who wins before it starts. What it says about your year is just for fun."],
  ["What do you keep?", "Your result stays in your browser. We only count how many people raced, not what they got."],
];
const more = `
#y-things { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; padding: 0; list-style: none; } #y-things li { padding: 7px 12px; border: 1px solid var(--line); border-radius: 999px; } #y-things span { margin-right: 7px; }
#y-canvas { display: block; width: 100%; aspect-ratio: 3 / 4; border-radius: 14px; margin: 14px 0 0; background: #121214; scroll-margin-top: 8px; } #y-canvas[hidden] { display: none; }
#y-now { min-height: 1.5em; margin: 10px 0 0; }
#y-got { font-size: 34px; font-weight: 700; color: var(--text); text-transform: none; letter-spacing: -0.02em; line-height: 1.12; margin: 14px 0 12px; overflow-wrap: anywhere; }
a.f-btn { text-decoration: none; }
`;

export function raceYearPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }, host = origin.replace(/^https?:\/\//, "");
  return `${head(origin, "/race/2027", "What will 2027 bring you? One marble race decides \u00b7 Swish", "Love, money, travel or a new job? Press the button, watch your own marble race and see what 2027 brings you. Just for fun. Free, no account.", `${ldJson(faq)}\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>What will 2027 bring you?</h1>
  <p class="lede" id="y-lede">Twelve marbles, one race, and it's yours alone. The first one down is your year. Just for fun.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p id="y-start" style="margin-top:18px"><button class="f-btn primary" id="y-go">Start my race</button></p>
  <ul id="y-things" aria-label="What can win"></ul>
  <canvas id="y-canvas" role="img" aria-label="Your marble race. The result is written below it." hidden></canvas>
  <p id="y-now"></p>
  <button class="f-link" id="y-skip" hidden>Skip to the result</button>
  <div id="y-result" hidden>
    <h2 id="y-got" role="status"></h2>
    <p>What do your friends get?</p>
    <div class="f-row"><button class="f-btn primary" id="y-share" hidden>Share\u2026</button><a class="f-btn" id="y-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="y-sms">Messages</a><button class="f-btn" id="y-copy">Copy</button><button class="f-btn" id="y-picture">Picture</button></div>
    <p style="margin-top:14px"><button class="f-link" id="y-replay">Watch it again</button> \u00b7 <button class="f-link" id="y-again">Not happy? Race again</button></p>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Want one every day? <a href="/race/today?ref=2027">Pick a marble in today's race</a>. With friends? <a href="/race?ref=2027">Race your own names</a>.</p>
  ${feedbackHtml("plan", "race-2027", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("race2027")}
${SHARE_LINKS_JS}
${RACE_JS}
${RACE_VIEW_JS}
${RACE_VIDEO_JS}
${RACE_YEAR_JS}
const $ = (id) => document.getElementById(id), KEY = "swish_race_2027", canvas = $("y-canvas"), c = canvas.getContext("2d");
const all = raceNames(${JSON.stringify(YEAR_THINGS)}, 100).map(videoFace), names = all.map((f) => f.label), n = names.length, colours = names.map((x, i) => raceColour(i));
let faces = null, run = 0, kept = null, again = () => {}, wide = 0;
try { kept = yearRead(localStorage.getItem(KEY), n); } catch (e) {}
const drawn = () => (faces = faces || all.map((f, i) => videoSprite(f, colours[i])));
const begin = (seed) => { const r = raceStart(n, seed); r.first = true; r.big = true; r.lineup = null; r.faces = drawn(); return r; };
// Phones fire "resize" when the address bar comes and goes, so only a new width counts.
window.addEventListener("resize", () => { if (!canvas.hidden && canvas.clientWidth !== wide) again(); });
function paint(race, top, big, end) {
  again = () => paint(race, top, big, end);
  const w = wide = canvas.clientWidth, q = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * q), H = Math.round(w * q * 4 / 3);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  race.quiet = !!big; raceDraw(c, race, names, colours, W, H, top);
  if (big) { c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "800 " + Math.round(W / 4) + "px system-ui, sans-serif"; c.fillText(big, W / 2, H * 0.6); }
  if (end !== undefined) raceEnd(c, names[end], "is your 2027", colours[end], W, H, faces[end]);
}
// 1080 by 1350, for a story or a chat. Nothing on it but the result and the address.
function picture(i) {
  const k = document.createElement("canvas"), g = k.getContext("2d"); k.width = 1080; k.height = 1350; g.fillStyle = "#121214"; g.fillRect(0, 0, 1080, 1350); g.textAlign = "center"; g.textBaseline = "middle";
  const say = (t, y, px, colour) => { g.font = "800 " + px + "px system-ui, sans-serif"; const l = g.measureText(t).width; if (l > 960) g.font = "800 " + px * 960 / l + "px system-ui, sans-serif"; g.fillStyle = colour; g.fillText(t, 540, y); };
  say("2027 brings me", 150, 92, "#fff"); g.drawImage(drawn()[i], 290, 270, 500, 500); say(names[i], 900, 150, "#ffc933"); say("What does it bring you?", 1110, 62, "#fff"); say(${JSON.stringify(`${host}/race/2027`)}, 1220, 54, "#c8c8d0");
  return new Promise((r) => k.toBlob((b) => r(b && typeof File === "function" ? new File([b], "my-2027.png", { type: "image/png" }) : null), "image/png"));
}
function result(race) {
  const i = kept.got, f = all[i]; canvas.hidden = false; $("y-start").hidden = $("y-things").hidden = $("y-skip").hidden = true; paint(race, race.course.finish - 480 * 0.72, "", i);
  $("y-now").textContent = ""; $("y-got").textContent = "2027 brings you " + names[i].toLowerCase() + " " + f.face;
  const text = yearText(f, ${JSON.stringify(`${origin}/race/2027?ref=share`)}), l = shareLinks(text); $("y-wa").href = l.whatsapp; $("y-sms").href = l.sms;
  [$("y-wa"), $("y-sms")].forEach((a) => { a.onclick = () => count("shared"); });
  $("y-share").hidden = !navigator.share; $("y-share").onclick = () => { navigator.share({ text }).then(() => count("shared")).catch(() => {}); };
  $("y-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("y-copy").textContent = "Copied"; setTimeout(() => { $("y-copy").textContent = "Copy"; }, 2000); count("shared"); } catch (e) { prompt("Copy this:", text); } };
  // Made ahead, because a phone only opens its share sheet right after a tap.
  let file = null; picture(i).then((x) => { file = x; });
  $("y-picture").onclick = async () => {
    const x = file || await picture(i); if (!x) return; count("picture");
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [x] })) { try { await navigator.share({ files: [x] }); return; } catch (e) { if (e.name === "AbortError") return; } }
    const a = document.createElement("a"); a.href = URL.createObjectURL(x); a.download = x.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  $("y-result").hidden = false;
}
function play(seed, done) {
  const mine = ++run, race = begin(seed), began = performance.now(); let top = Math.min(raceCamera(race, true, 480, null), Math.min(...race.balls.map((b) => b.y)) - 40), end = 0, said = "";
  $("y-start").hidden = $("y-things").hidden = $("y-result").hidden = true; canvas.hidden = false; $("y-skip").hidden = false; canvas.scrollIntoView({ behavior: "smooth", block: "start" });
  const finish = () => { if (run !== mine) return; run++; while (!race.order.length) race.step(); done(race); }; $("y-skip").onclick = finish;
  const frame = () => {
    if (run !== mine) return; const t = (performance.now() - began) / 1000 - 2;
    while (!race.order.length && race.time < t) { race.step(); top = raceCamera(race, true, 480, top); }
    paint(race, top, t < 0 ? String(Math.ceil(-t * 1.5)) : "");
    const now = t < 0 ? "The first one down is your 2027." : "In front: " + names[raceStanding(race)[0]]; if (now !== said) $("y-now").textContent = said = now;
    if (race.order.length) { if (!end) end = performance.now(); if (performance.now() - end > 700) return finish(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function mine(step) {
  count(step); const seed = yearSeed((a) => crypto.getRandomValues(a));
  play(seed, (race) => { kept = { seed, got: race.order[0] }; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {} count("finished"); result(race); });
}
const whole = () => { const r = begin(kept.seed); while (!r.order.length) r.step(); return r; };
all.forEach((f) => { const l = document.createElement("li"), s = document.createElement("span"); s.textContent = f.face; l.append(s, f.label); $("y-things").append(l); });
$("y-go").onclick = () => mine("raced"); $("y-again").onclick = () => mine("again"); $("y-replay").onclick = () => play(kept.seed, result);
// Kept from an earlier visit. If the race has changed since, the result it says is still the one that was shown.
if (kept) result(whole());
count("home");
})();
</script>
</main></body></html>`;
}
