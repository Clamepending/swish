// /race/today: one marble race a day, the same for everybody with that date. Pick a marble, watch, and see where yours came.
// The race and the pick stay in the browser; we only count that somebody picked, never what. Page script rules: no backticks, no dollar-brace
// except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { RACE_JS } from "./race-js";
import { RACE_TODAY_JS } from "./race-today-js";
import { RACE_VIDEO_JS, VIDEO_SETS } from "./race-video-js";
import { RACE_VIEW_JS } from "./race-view-js";

const FAQ: [string, string][] = [
  ["Does everyone get the same race?", "Yes. Everybody with the same date gets the same race, so you can compare with your friends. A new one starts at midnight where you are."],
  ["Is the result fixed?", "The race is, before anybody picks, because it has to be the same for everyone. We look for a close one. Who wins plays no part in that, and we don't see what you picked."],
  ["Can I pick again?", "Not today. You can watch the race again, and there's a new one tomorrow."],
  ["What do you keep?", "Your pick, your place and your streak stay in your browser. We only count how many people picked, not who or what."],
];
const more = `
#t-picks { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; } #t-picks button { font: inherit; font-size: 16px; padding: 9px 13px; min-height: 44px; border: 1px solid var(--line); border-radius: 999px; background: var(--bg); color: var(--text); cursor: pointer; }
#t-picks i { font-style: normal; margin-right: 7px; } #t-picks i.dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; }
#t-canvas { display: block; width: 100%; aspect-ratio: 3 / 4; border-radius: 14px; margin: 14px 0 0; background: #121214; scroll-margin-top: 8px; } #t-canvas[hidden] { display: none; }
#t-now { min-height: 1.5em; margin: 10px 0 0; }
#t-place { font-size: 34px; font-weight: 700; color: var(--text); text-transform: none; letter-spacing: -0.02em; line-height: 1.12; margin: 14px 0 6px; overflow-wrap: anywhere; }
a.f-btn { text-decoration: none; }
`;

export function raceTodayPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const sets = Object.fromEntries(Object.entries(VIDEO_SETS).map(([k, s]) => [k, [s[0], s[1], s[3]]]));
  return `${head(origin, "/race/today", "Today's marble race: pick the winner \u00b7 Swish", "One marble race a day, the same for everybody. Pick a country, a food or an animal, watch the race and see where yours comes. Free, no account.", `${ldJson(faq)}\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Today's marble race</h1>
  <p class="lede" id="t-lede">One race a day, the same for everybody. Pick yours.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div id="t-picks" role="group" aria-label="Pick a marble"></div>
  <canvas id="t-canvas" role="img" aria-label="The marble race. The result is written below it." hidden></canvas>
  <p id="t-now"></p>
  <button class="f-link" id="t-skip" hidden>Skip to the result</button>
  <div id="t-result" hidden>
    <h2 id="t-place" role="status"></h2>
    <p id="t-won"></p>
    <div class="f-row"><button class="f-btn primary" id="t-share" hidden>Share\u2026</button><a class="f-btn" id="t-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="t-sms">Messages</a><button class="f-btn" id="t-copy">Copy</button></div>
    <p class="muted" style="margin:12px 0">What you share says your place, not who won.</p>
    <p id="t-next"></p>
    <p><button class="f-link" id="t-again">Watch it again</button></p>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Your own names? <a href="/race?ref=today">Race your friends</a> or <a href="/race/video?ref=today">make a video of it</a>. New year? <a href="/race/2027?ref=today">See what 2027 brings you</a>.</p>
  ${feedbackHtml("plan", "race-today", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("racetoday")}
${SHARE_LINKS_JS}
${RACE_JS}
${RACE_VIEW_JS}
${RACE_VIDEO_JS}
${RACE_TODAY_JS}
const $ = (id) => document.getElementById(id), SETS = ${JSON.stringify(sets)}, KEY = "swish_race_today", canvas = $("t-canvas"), c = canvas.getContext("2d");
const today = todayRace(todayNumber(new Date())), set = SETS[today.set], all = raceNames(set[2], 100).map(videoFace), names = all.map((f) => f.label), n = names.length, colours = names.map((x, i) => raceColour(i));
let faces = null, run = 0, kept = null, again = () => {}, wide = 0;
try { kept = todayRead(localStorage.getItem(KEY)); } catch (e) {}
const played = () => kept && kept.no === today.no && kept.pick < n;
// Phones fire "resize" when the address bar comes and goes, so only a new width counts.
window.addEventListener("resize", () => { if (!canvas.hidden && canvas.clientWidth !== wide) again(); });
function paint(race, top, big, end) {
  again = () => paint(race, top, big, end);
  const w = wide = canvas.clientWidth, q = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * q), H = Math.round(w * q * 4 / 3);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  faces = faces || all.map((f, i) => videoSprite(f, colours[i])); race.faces = faces; race.quiet = !!big;
  raceDraw(c, race, names, colours, W, H, top);
  if (big) { c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "800 " + Math.round(W / 4) + "px system-ui, sans-serif"; c.fillText(big, W / 2, H * 0.6); }
  if (end !== undefined) raceEnd(c, names[end], "wins!", colours[end], W, H, faces[end]);
}
// The whole race, run to the end without drawing it: every place.
const whole = () => { const r = raceStart(n, today.seed); r.first = true; return r.finish(); };
function result(race) {
  const who = race.order[0], i = kept.pick; race.mine = i; canvas.hidden = false; paint(race, race.course.finish - 480 * 0.72, "", who);
  $("t-now").textContent = ""; $("t-skip").hidden = true; $("t-lede").textContent = "Race " + today.no + ". You've picked today. There's a new one tomorrow.";
  $("t-place").textContent = names[i] + (kept.place === 1 ? " wins, and you picked it!" : " came " + todayPlace(kept.place) + " of " + n);
  $("t-won").textContent = (kept.place === 1 ? "" : names[who] + " won. ") + (kept.streak > 1 ? kept.streak + " days in a row." : "");
  $("t-next").textContent = "Tomorrow: " + SETS[todayRace(today.no + 1).set][0].toLowerCase().replace("us states", "US states").replace("a to z", "A to Z") + ". Come back and keep your streak.";
  const text = todayText(kept, n, set[0], ${JSON.stringify(`${origin}/race/today?ref=share`)}), l = shareLinks(text); $("t-wa").href = l.whatsapp; $("t-sms").href = l.sms;
  [$("t-wa"), $("t-sms")].forEach((a) => { a.onclick = () => count("shared"); });
  $("t-share").hidden = !navigator.share; $("t-share").onclick = () => { navigator.share({ text }).then(() => count("shared")).catch(() => {}); };
  $("t-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("t-copy").textContent = "Copied"; setTimeout(() => { $("t-copy").textContent = "Copy"; }, 2000); count("shared"); } catch (e) { prompt("Copy this:", text); } };
  $("t-result").hidden = false;
}
function play(i, done) {
  const mine = ++run, race = raceStart(n, today.seed), began = performance.now(); race.first = true; race.mine = i; let top = Math.min(raceCamera(race, true, 480, null), Math.min(...race.balls.map((b) => b.y)) - 40), end = 0, said = "";
  $("t-picks").hidden = $("t-result").hidden = true; canvas.hidden = false; $("t-skip").hidden = false; canvas.scrollIntoView({ behavior: "smooth", block: "start" });
  const finish = () => { if (run !== mine) return; run++; done(); }; $("t-skip").onclick = finish;
  const frame = () => {
    if (run !== mine) return; const t = (performance.now() - began) / 1000 - 2;
    while (!race.order.length && race.time < t) { race.step(); top = raceCamera(race, true, 480, top); }
    paint(race, top, t < 0 ? String(Math.ceil(-t * 1.5)) : "");
    const s = raceStanding(race), now = t < 0 ? "Your marble has the white ring." : "In front: " + names[s[0]] + ". Your " + names[i] + " is " + todayPlace(s.indexOf(i) + 1) + "."; if (now !== said) $("t-now").textContent = said = now;
    if (race.order.length) { if (!end) end = performance.now(); if (performance.now() - end > 900) return finish(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
$("t-again").onclick = () => play(kept.pick, () => result(whole()));
if (kept && kept.no < today.no) count("back");
if (played()) { $("t-picks").hidden = true; result(whole()); }
else {
  $("t-lede").textContent = "Race " + today.no + ": " + set[1] + " One race a day, the same for everybody. Pick yours.";
  all.forEach((f, i) => {
    const b = document.createElement("button"), dot = document.createElement("i"); b.type = "button"; if (f.face && !f.text) dot.textContent = f.face; else { dot.className = "dot"; dot.style.background = colours[i]; } b.append(dot, f.label);
    b.onclick = () => {
      if (run) return; const race = whole(); kept = todayKeep(kept, today.no, i, race.order.indexOf(i) + 1);
      try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) {}
      count("picked"); play(i, () => { count("finished"); result(race); });
    };
    $("t-picks").append(b);
  });
}
count("home");
})();
</script>
</main></body></html>`;
}
