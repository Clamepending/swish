// /race: "The last one pays." Everyone in the group is a marble, they race down a course, and the last one (or the first) is picked. Right now
// on one phone, or with a link and a start time, so the whole group watches the same race at the same moment.
//
// The names stay in the link, after the #, and never reach us. We keep how many marbles there are, a check on the names, and the start. The
// number that decides the race is only drawn once the start has passed (index.ts, raceByToken), so nobody can know the result before.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { RACE_JS } from "./race-js";
import { RACE_MAX, RACE_NAME_MAX, RACE_VIEW_JS, RACE_WHAT_MAX } from "./race-view-js";

export { RACE_MAX };
export const RACE_MIN_WAIT = 10, RACE_MAX_WAIT = 7 * 86400;
export type RaceView = { token: string; n: number; check: string; start: number; now: number; seed: number | null };

const more = `
.f-box textarea, .f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); min-height: 46px; }
.f-box textarea { min-height: 142px; resize: vertical; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
#r-canvas { display: block; width: 100%; aspect-ratio: 3 / 4; border-radius: 14px; margin: 18px 0 0; background: #121214; scroll-margin-top: 8px; }
#r-now { min-height: 1.5em; margin: 10px 0 0; overflow-wrap: anywhere; }
#r-win { font-size: 34px; font-weight: 700; color: var(--text); text-transform: none; letter-spacing: -0.02em; line-height: 1.12; margin: 14px 0 6px; overflow-wrap: anywhere; }
.r-order { padding: 0 0 0 28px; margin: 12px 0 0; }
.r-order li { padding: 3px 0; overflow-wrap: anywhere; }
.r-order li.on { font-weight: 700; }
.r-order i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; margin-right: 8px; }
#r-clock { font-size: 40px; font-weight: 700; font-variant-numeric: tabular-nums; margin: 12px 0 0; }
.f-say { min-height: 1.4em; margin: 10px 0 0; }
a.f-btn { text-decoration: none; }
`;

const SCRIPT = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
${SHARE_LINKS_JS}
${RACE_JS}
${RACE_VIEW_JS}
async function call(path, body) {
  const r = await fetch("/api/race" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
  return d;
}
const canvas = $("r-canvas"), ctx = canvas.getContext("2d");
let run = 0, again = () => {}, wide = 0;
// Phones fire "resize" when the address bar comes and goes, so only a new width counts.
window.addEventListener("resize", () => { if (canvas.clientWidth !== wide) again(); });
function paint(race, d, top, big) {
  again = () => paint(race, d, top, big);
  const w = wide = canvas.clientWidth, q = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * q), H = Math.round(w * q * 4 / 3);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  raceDraw(ctx, race, d.names, d.names.map((n, i) => raceColour(i)), W, H, top);
  if (big) { ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 " + Math.round(W / 4) + "px system-ui, sans-serif"; ctx.fillText(big, W / 2, H * 0.6); }
}
const still = (d, big) => { const race = raceStart(d.names.length, 1); paint(race, d, raceCamera(race, d.first, 480, null), big); };
const picked = (race, d) => race.order[d.first ? 0 : race.n - 1];
// Plays a race. clock() says how many seconds in we are, so a phone that was away catches up, and everyone with a link sees the same.
function play(d, seed, clock, done) {
  const mine = ++run, race = raceStart(d.names.length, seed);
  race.first = d.first;
  let top = raceCamera(race, d.first, 480, null), end = 0, said = "";
  $("r-skip").hidden = false;
  const finish = () => { if (run !== mine) return; run++; $("r-skip").hidden = true; $("r-now").textContent = ""; race.finish(); top = race.course.finish - 480 * 0.72; paint(race, d, top); done(race); };
  $("r-skip").onclick = finish;
  const frame = () => {
    if (run !== mine) return;
    const t = clock();
    while (!race.over && race.time < t) { race.step(); top = raceCamera(race, d.first, 480, top); }
    paint(race, d, top);
    const s = raceStanding(race), now = race.order.length && d.first ? "" : (d.first ? "In front: " : "Last right now: ") + d.names[s[d.first ? 0 : race.n - 1]];
    if (now !== said) $("r-now").textContent = said = now;
    if (race.over || (d.first && race.order.length)) { if (!end) end = performance.now(); if (performance.now() - end > 700) return finish(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function result(race, d) {
  const who = picked(race, d), before = again, end = () => { before(); raceEnd(ctx, d.names[who], d.what ? d.what + "!" : "", raceColour(who), canvas.width, canvas.height); };
  end(); again = end;
  $("r-win").textContent = (d.names[who] + " " + d.what).trim() + "!";
  $("r-order").replaceChildren(...race.order.map((i) => { const li = document.createElement("li"), dot = document.createElement("i"); dot.style.background = raceColour(i); li.append(dot, d.names[i]); if (i === who) li.className = "on"; return li; }));
  $("r-result").hidden = false;
}
const resultText = (race, d) => (d.names[picked(race, d)] + " " + d.what).trim() + "! " + (d.first ? "First" : "Last") + " of " + race.n + " in the marble race.";
function sharing(id, text) {
  const l = shareLinks(text());
  $(id + "-wa").href = l.whatsapp; $(id + "-sms").href = l.sms;
  [$(id + "-wa"), $(id + "-sms")].forEach((a) => { a.onclick = () => count("shared"); });
  $(id + "-share").hidden = !navigator.share;
  $(id + "-share").onclick = () => { navigator.share({ text: text() }).then(() => count("shared")).catch(() => {}); };
  $(id + "-copy").onclick = async () => { try { await navigator.clipboard.writeText(text()); $(id + "-copy").textContent = "Copied"; setTimeout(() => { $(id + "-copy").textContent = "Copy"; }, 2000); count("shared"); } catch (e) { prompt("Copy this:", text()); } };
}`;
const shareRow = (id: string) => `<div class="f-row"><button class="f-btn primary" id="${id}-share" hidden>Share\u2026</button><a class="f-btn" id="${id}-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="${id}-sms">Messages</a><button class="f-btn" id="${id}-copy">Copy</button></div>`;
const STAGE = `<canvas id="r-canvas" role="img" aria-label="The marble race. The result is written below it."></canvas>
  <p id="r-now"></p>
  <button class="f-link" id="r-skip" hidden>Skip to the result</button>`;

const FAQ: [string, string][] = [
  ["Is it fair?", "Yes. Every marble is the same, and who starts where is drawn at random each time. In thousands of test races no place in the list lost more often than chance."],
  ["Can the person who made the link cheat?", "Not with a link sent before the start. What decides the race is drawn by our server after the start time has passed, so nobody can know who loses, not even whoever made it. If somebody changes the names in the link, the page says so."],
  ["Does everyone see the same race?", "Yes, with a link. Everyone who has it open sees the same race at the same moment, on any phone. If you come late you can still watch it."],
  ["How many people can race?", `2 to ${RACE_MAX}.`],
  ["What do you do with the names?", "Nothing. They stay in your browser and in the link you send, after the #, and browsers don't send that part to us."],
];

export function raceMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/race", "Marble race with your names: the last one pays \u00b7 Swish", "Type your friends' names and race. The last marble pays, or the first one wins. On one phone, or with a link everyone watches at the same moment. Free, no account, no app.", `${gone ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>The last marble pays</h1>
  <p class="lede">${gone ? "That race doesn't exist any more. Races are deleted after 30 days. You can start a new one here." : "Put your friends in and race. For the bill, the dishes, or who sits in the middle."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box">
    <label for="r-names">Who's in? One name on each line</label><textarea id="r-names" autocomplete="off" spellcheck="false" maxlength="1500"></textarea>
    <div class="two"><div><label for="r-who">Pick</label><select id="r-who"><option value="last">The last one</option><option value="first">The first one</option></select></div>
    <div><label for="r-what">who then</label><input id="r-what" maxlength="${RACE_WHAT_MAX}" autocomplete="off" list="r-ideas" value="pays"><datalist id="r-ideas"><option value="pays"><option value="does the dishes"><option value="drives"><option value="gets the middle seat"><option value="wins"></datalist></div></div>
    <button class="f-btn primary big" id="r-go">Race now</button>
    <p class="f-say" id="r-say" role="alert"></p>
  </div>
  ${STAGE}
  <div id="r-result" hidden>
    <h2 id="r-win" role="status"></h2>
    <div class="f-row"><button class="f-btn primary" id="r-again">Race again</button></div>
    <ol class="r-order" id="r-order"></ol>
    <h3>Tell the group</h3>
    ${shareRow("rs")}
  </div>
  <h2>Not in the same room?</h2>
  <p>Send a link. Everyone watches the same race at the same moment, and nobody can know the result before it starts, not even you.</p>
  <div class="f-box">
    <label for="r-when">Start</label><select id="r-when"><option value="60">in 1 minute</option><option value="300" selected>in 5 minutes</option><option value="900">in 15 minutes</option><option value="3600">in 1 hour</option><option value="at">at a time I pick</option></select>
    <div id="r-at-box" hidden><label for="r-at">Day and time</label><input type="datetime-local" id="r-at"></div>
    <button class="f-btn primary big" id="r-make">Get the link</button>
    <p class="f-say" id="r-say2" role="alert"></p>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">On Twitch? <a href="/race/twitch?ref=race">Let your chat race on your stream</a>. Making Shorts? <a href="/race/video?ref=race">Get the race as a video</a>. Just for fun? <a href="/race/today?ref=race">Pick a marble in today's race</a>, or <a href="/race/2027?ref=race">see what 2027 brings you</a>. Can't agree where to go? <a href="/decide?ref=race">Give everyone one veto</a>. No date yet? <a href="/plan/group-dinner?ref=race">Find a time for dinner</a>.</p>
  ${feedbackHtml("plan", "race", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("race")}
${SCRIPT}
const given = raceUnpack(location.hash.slice(1)), was = given || raceUnpack(kept("swish_race_last") || "");
$("r-names").value = (was ? was.names : ["Ava", "Ben", "Cleo", "Dev", "Emi"]).join("\\n");
if (was) { $("r-who").value = was.first ? "first" : "last"; $("r-what").value = was.what; }
const read = () => ({ key: hex(16), first: $("r-who").value === "first", what: $("r-what").value.replace(/\\s+/g, " ").trim(), names: raceNames($("r-names").value) });
// What's typed, if it can race. Otherwise it says why not.
function ready(say) {
  const d = read();
  $(say).textContent = "";
  if (d.names.length < 2) { $(say).textContent = "Add at least 2 names."; $("r-names").focus(); return null; }
  if (!raceUnpack(racePack(d))) { $(say).textContent = "Use plain words, without a web address."; return null; }
  keep("swish_race_last", racePack(d));
  return d;
}
const idle = () => { const d = read(); if (d.names.length > 1 && !racing) still(d); };
let racing = false;
$("r-names").oninput = () => { if (!racing) $("r-result").hidden = true; idle(); };
$("r-who").onchange = () => { const w = $("r-what"); if (w.value === "pays" && $("r-who").value === "first") w.value = "wins"; else if (w.value === "wins" && $("r-who").value === "last") w.value = "pays"; };
function go() {
  const d = ready("r-say"); if (!d) return;
  racing = true; $("r-result").hidden = true; $("r-go").disabled = true;
  if (document.activeElement) document.activeElement.blur();
  canvas.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const from = performance.now() + 900;
  count("raced");
  play(d, crypto.getRandomValues(new Int32Array(1))[0], () => (performance.now() - from) / 1000, (race) => {
    racing = false; $("r-go").disabled = false;
    result(race, d);
    sharing("rs", () => resultText(race, d) + " Race your own friends: ${origin}/race?ref=raceshare");
  });
}
$("r-go").onclick = go;
$("r-again").onclick = () => { count("again"); go(); };
const pad = (n) => String(n).padStart(2, "0"), local = (t) => t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()) + "T" + pad(t.getHours()) + ":" + pad(t.getMinutes());
$("r-when").onchange = () => { const at = $("r-when").value === "at"; $("r-at-box").hidden = !at; if (at && !$("r-at").value) { const t = new Date(Date.now() + 7200000); t.setMinutes(0); $("r-at").value = local(t); } };
$("r-make").onclick = async () => {
  const d = ready("r-say2"); if (!d) return;
  const w = $("r-when").value, wait = w === "at" ? Math.round((new Date($("r-at").value).getTime() - Date.now()) / 1000) : Number(w);
  if (!(wait >= ${RACE_MIN_WAIT} && wait <= ${RACE_MAX_WAIT})) { $("r-say2").textContent = "Pick a time from now to a week ahead."; return; }
  $("r-make").disabled = true;
  try {
    const made = await call("", { n: d.names.length, check: await raceCheck(d), wait });
    keep("swish_race_" + made.token, "1");
    location.href = "/race/" + made.token + (ref ? "?ref=" + encodeURIComponent(ref) : "") + "#" + racePack(d);
  } catch (e) { $("r-say2").textContent = e.message; }
  $("r-make").disabled = false;
};
idle();
count("home");
})();
</script>
</main></body></html>`;
}

export function racePage(origin: string, r: RaceView): string {
  const path = `/race/${r.token}`, cfg = JSON.stringify(r).replace(/</g, "\\u003c");
  return `${head(origin, path, `${r.n} marbles, one race. Which one are you?`, "Open it before the start: everyone sees the same race at the same moment. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1 id="r-title">${r.n} marbles, one race</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-msg" id="r-warn" role="alert" hidden></p>
  <p id="r-sub"></p>
  <p id="r-clock" hidden></p>
  <div class="f-row" id="r-late" hidden><button class="f-btn primary" id="r-watch">Watch the race</button><button class="f-btn" id="r-tell">Just tell me</button></div>
  <div id="r-invite" hidden>${shareRow("ri")}</div>
  ${STAGE}
  <div id="r-result" hidden>
    <h2 id="r-win" role="status"></h2>
    <ol class="r-order" id="r-order"></ol>
    <h3>Tell the group</h3>
    ${shareRow("rs")}
    <p><a class="f-btn primary" id="r-rematch">Race again</a></p>
  </div>
  <p class="muted" id="r-fair">What decides the race is drawn after the start, so nobody can know the result before.</p>
  <p class="muted"><a href="/race?ref=racelink">Race your own friends</a>. Free, no account. We never get the names: they're only in the link.</p>
  ${footer}
<script>
(() => {
${countJs("race")}
${SCRIPT}
const R = ${cfg};
let ahead = R.now - Date.now(), seed = R.seed, d = raceUnpack(location.hash.slice(1));
const link = "${origin}/race/" + R.token + location.hash, mine = kept("swish_race_" + R.token) === "1", LEAD = 1.5;
const warn = (t) => { $("r-warn").textContent = t; $("r-warn").hidden = false; };
if (!d || d.names.length !== R.n) {
  warn("The names are missing from this link. Ask for the whole link, with the long part after the #. The race still works without them.");
  d = { key: "", first: false, what: "is last", names: Array.from({ length: R.n }, (_, i) => "Marble " + (i + 1)) };
} else raceCheck(d).then((c) => { if (c !== R.check) warn("Somebody changed this link after the race was made. The names here aren't the ones that were entered, so don't trust the result."); }).catch(() => {});
$("r-title").textContent = (d.first ? "The first one " : "The last one ") + (d.what || "is picked");
$("r-rematch").href = "/race?ref=raceagain" + (d.key ? "#" + racePack(d) : "");
$("r-rematch").onclick = () => count("again");
const since = () => (Date.now() + ahead - R.start) / 1000, begin = new Date(R.start - ahead), sameDay = begin.toDateString() === new Date().toDateString();
const at = begin.toLocaleString([], sameDay ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" });
sharing("ri", () => $("r-title").textContent + ". The race starts at " + at + " my time. Watch it here: " + link);
const done = (race) => { $("r-sub").textContent = "The race is over."; result(race, d); sharing("rs", () => resultText(race, d) + " Watch it: " + link); count("watched"); };
// The phone's clock can be wrong, so the server's counts. It's asked once more when the race starts.
async function look() { const t = Date.now(), v = await call("/" + R.token, {}); ahead = v.now - (t + Date.now()) / 2; seed = v.seed; }
function started() {
  $("r-clock").hidden = true; $("r-invite").hidden = true;
  const all = raceStart(R.n, seed).finish();
  if (since() - LEAD < all.time) { $("r-sub").textContent = R.n + " marbles. Everyone with the link sees this now."; return play(d, seed, () => since() - LEAD, done); }
  still(d);
  $("r-sub").textContent = "This race is over. It started at " + at + ".";
  $("r-late").hidden = false;
  $("r-watch").onclick = () => { $("r-late").hidden = true; const from = performance.now() + 600; play(d, seed, () => (performance.now() - from) / 1000, done); };
  $("r-tell").onclick = () => { $("r-late").hidden = true; all.finish(); paint(all, d, all.course.finish - 480 * 0.72); done(all); };
}
let asking = false, tries = 0, shown = "";
function wait() {
  if (seed !== null) return started();
  const left = Math.ceil(-since());
  if (left > 0) {
    const h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60, s = String(left % 60).padStart(2, "0"), text = left > 86400 ? at : h ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
    if (text !== shown) { $("r-clock").textContent = shown = text; still(d, left <= 3 ? String(left) : ""); }
  } else if (!asking) {
    asking = true;
    look().then(() => { asking = false; }).catch(() => { tries++; if (tries > 3) $("r-sub").textContent = "No connection. Trying again\\u2026"; setTimeout(() => { asking = false; }, 1500); });
  }
  setTimeout(wait, 100);
}
if (seed === null) { $("r-sub").textContent = d.names.join(", ") + ". Keep this open: the race starts in"; $("r-clock").hidden = false; $("r-invite").hidden = false; look().catch(() => {}); }
wait();
count("link");
if (!mine) count("joined");
})();
</script>
</main></body></html>`;
}
