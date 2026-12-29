// /race/twitch: a marble race for a Twitch chat. The streamer types the channel name and gets a link for OBS or any browser (/race/live).
// Viewers type !race, their marbles race on the stream, the first one wins or the last one loses, and the next round opens.
//
// The streamer's browser reads the chat straight from Twitch (race-chat-js.ts). The channel name is in the link after the #, so we get neither
// that nor the chat. Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson, planHeaders } from "./guides";
import { escapeHtml } from "./pages";
import { CHAT_MAX, RACE_CHAT_JS } from "./race-chat-js";
import { RACE_JS } from "./race-js";
import { RACE_VIEW_JS } from "./race-view-js";

const TWITCH_CHAT = "wss://irc-ws.chat.twitch.tv";
export const raceLiveHeaders = { ...planHeaders, "content-security-policy": planHeaders["content-security-policy"].replace("connect-src 'self'", `connect-src 'self' ${TWITCH_CHAT}`), "x-robots-tag": "noindex" };

const FAQ: [string, string][] = [
  ["Do I have to log in or install anything?", "No. It's a web page. Add it to OBS as a browser source, or open it in a window and share that. It runs on Windows, Mac and Linux."],
  ["What do viewers type?", "!race, or another word you pick. Everyone who types it before the start gets a marble with their name. Those who come late are in the next race."],
  ["How do I start a race?", "It starts by itself a while after two people are in. You and your moderators can also type !start in chat to start right away."],
  ["How many viewers can race?", `Up to ${CHAT_MAX} in one race.`],
  ["Is it fair enough for a giveaway?", "Every marble is the same and who starts where is drawn at random, so everyone in a race has the same chance. It doesn't know who follows you or who is a real person, so check the winner before you hand anything over."],
  ["What about people I ban?", "Somebody you time out or ban is taken off the list for the next race. If their race is already on, it runs to the end."],
  ["What can you see?", "Nothing from your chat. Your browser reads it from Twitch directly, and your channel name is in the part of the link that browsers don't send to us."],
  ["How is this different from Marbles on Stream?", "That's a game you install on Windows, with a lot more to it. This is one simple race that opens in a browser, and it was made with AI."],
  ["Was this made with AI?", "Yes. AI agents wrote the code and the words of this page and the race. No AI runs during a race: it only moves marbles, and your chat isn't sent to any AI. If you'd rather not use things made with AI, this one isn't for you."],
  ["Does it work with YouTube or Kick?", "Not yet, only Twitch. With a few friends on any other stream you can type the names yourself."],
];

const more = `
.f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); min-height: 46px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.f-say { min-height: 1.4em; margin: 10px 0 0; }
a.f-btn { text-decoration: none; text-align: center; }
ol.steps { padding-left: 22px; } ol.steps li { padding: 4px 0; }
`;

export function raceTwitchPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/race/twitch", "Marble race for Twitch chat: free, in your browser or OBS \u00b7 Swish", "Viewers type !race in your Twitch chat and their marbles race on your stream. Free, no login, nothing to install. Works in OBS as a browser source, on Windows, Mac and Linux.", `${ldJson(faq)}\n<style>${styles}${more}</style>`, "og-race")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>A marble race for your Twitch chat</h1>
  <p class="lede">Viewers type <b>!race</b> and their marbles race on your stream. Free, no login, nothing to install.</p>
  <p><b>Made with AI:</b> AI agents wrote the code and the words. No AI runs during a race.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p style="margin-top:18px"><a class="f-btn" id="l-demo" href="/race/live#demo=1" target="_blank" rel="noopener">See it with made-up viewers</a></p>
  <div class="f-box">
    <label for="l-channel">Your Twitch channel</label><input id="l-channel" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="80" placeholder="yourchannel">
    <div class="two"><div><label for="l-word">Viewers type</label><input id="l-word" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="20" value="!race"></div>
    <div><label for="l-pick">Who gets picked</label><select id="l-pick"><option value="first">First one wins</option><option value="last">Last one loses</option></select></div></div>
    <label for="l-wait">When a race starts</label><select id="l-wait"><option value="30">30 seconds after two are in</option><option value="60" selected>1 minute after two are in</option><option value="180">3 minutes after two are in</option><option value="0">Only when I type !start</option></select>
    <button class="f-btn primary big" id="l-copy">Copy the link for OBS</button>
    <div class="f-row"><button class="f-btn" id="l-open">Open it in a window</button></div>
    <p class="f-say" id="l-say" role="status"></p>
  </div>
  <h2>In OBS</h2>
  <ol class="steps"><li>Under Sources, press + and choose Browser.</li><li>Paste the link as the URL.</li><li>For the whole screen set 1920 by 1080, for a column at the side 600 by 1000.</li></ol>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Not streaming? <a href="/race?ref=twitch">Race your friends</a>, on one phone or with a link. Or <a href="/race/video?ref=twitch">make a race video</a> to post.</p>
  <p class="muted">Swish isn't part of Twitch.</p>
  ${feedbackHtml("plan", "race-twitch", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("racelive")}
${RACE_CHAT_JS}
const $ = (id) => document.getElementById(id);
const FIELDS = ["l-channel", "l-word", "l-pick", "l-wait"];
try { const was = JSON.parse(localStorage.getItem("swish_racelive_form") || "[]"); FIELDS.forEach((f, i) => { if (typeof was[i] === "string" && was[i]) $(f).value = was[i]; if (!$(f).value && $(f).options) $(f).selectedIndex = 0; }); } catch (e) {}
function link() {
  const c = chatChannel($("l-channel").value);
  if (!c) { $("l-say").textContent = "Type your channel name first, as it is in your Twitch address."; $("l-channel").focus(); return ""; }
  $("l-channel").value = c; $("l-word").value = chatWord($("l-word").value);
  try { localStorage.setItem("swish_racelive_form", JSON.stringify(FIELDS.map((f) => $(f).value))); } catch (e) {}
  return "${origin}/race/live#" + new URLSearchParams({ c, w: $("l-word").value, p: $("l-pick").value, t: $("l-wait").value });
}
$("l-copy").onclick = async () => { const l = link(); if (!l) return; count("copied"); try { await navigator.clipboard.writeText(l); $("l-say").textContent = "Copied. Paste it in OBS as a Browser source."; } catch (e) { prompt("Copy this link:", l); } };
$("l-open").onclick = () => { const l = link(); if (l) { $("l-say").textContent = ""; window.open(l, "_blank", "noopener"); } };
count("home");
})();
</script>
</main></body></html>`;
}

const liveCss = `* { box-sizing: border-box; margin: 0; } html, body { height: 100%; background: #121214; color: #fff; font-family: system-ui, sans-serif; overflow: hidden; } [hidden] { display: none !important; }
body { --u: 1.55vw; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); }
#side { padding: calc(2 * var(--u)) calc(2.4 * var(--u)); display: flex; flex-direction: column; gap: calc(1 * var(--u)); min-height: 0; min-width: 0; overflow: hidden; }
#v-canvas { width: 100%; height: 100%; display: block; min-height: 0; }
#v-top { font-weight: 800; font-size: calc(5.4 * var(--u)); line-height: 1.1; letter-spacing: -.02em; overflow-wrap: anywhere; } #v-top b { color: #ffc933; }
#v-sub { font-weight: 600; font-size: calc(3.2 * var(--u)); color: #d5d5dc; overflow-wrap: anywhere; min-height: 1.25em; }
#v-names { display: flex; flex-wrap: wrap; gap: calc(.8 * var(--u)) calc(1.4 * var(--u)); font-size: calc(2.7 * var(--u)); font-weight: 600; overflow: hidden; list-style: none; padding: 0; max-height: calc(8 * var(--u)); }
#v-names i { display: inline-block; width: .7em; height: .7em; border-radius: 50%; margin-right: .35em; }
#v-ours { font-size: calc(2.3 * var(--u)); color: #a9a9b3; font-weight: 600; } #v-ours span { white-space: nowrap; } #v-go { font: inherit; font-size: 16px; font-weight: 600; padding: 10px 16px; border: 0; border-radius: 8px; background: #fff; color: #111; align-self: flex-start; cursor: pointer; }
@media (min-aspect-ratio: 1/1) { body { --u: min(1vh, .72vw); grid-template: minmax(0, 1fr) / minmax(0, 62vh) minmax(0, 1fr); } #side { order: 2; padding: calc(6 * var(--u)) calc(5 * var(--u)); gap: calc(2.4 * var(--u)); } #v-top { font-size: calc(8.4 * var(--u)); } #v-sub { font-size: calc(4.6 * var(--u)); } #v-names { flex: 1; max-height: none; align-content: flex-start; font-size: calc(3.6 * var(--u)); } #v-ours { font-size: calc(3 * var(--u)); } }`;

export function raceLivePage(origin: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marble race for Twitch chat \u00b7 Swish</title><meta name="robots" content="noindex"><style>${liveCss}</style></head>
<body><section id="side"><h1 id="v-top"></h1><p id="v-sub" role="status"></p><ul id="v-names"></ul><button id="v-go" hidden>Start now</button><p id="v-ours">Race your own friends: <span>${escapeHtml(new URL(origin).host)}/race/tv</span></p></section>
<canvas id="v-canvas" role="img" aria-label="The marble race. Who's in front is written next to it."></canvas>
<script>
(() => {
${countJs("racelive")}
${RACE_JS}
${RACE_VIEW_JS}
${RACE_CHAT_JS}
const $ = (id) => document.getElementById(id), given = new URLSearchParams(location.hash.slice(1)), demo = given.get("demo") === "1", channel = chatChannel(given.get("c") || "");
const word = chatWord(given.get("w") || ""), first = given.get("p") !== "last", asked = Number(given.get("t") ?? 60), WAIT = demo ? 12 : asked >= 10 && asked <= 600 ? asked : asked === 0 ? 0 : 60;
const list = chatList(${CHAT_MAX}), canvas = $("v-canvas"), ctx = canvas.getContext("2d");
// phase: "join" while people get in, "race", then "end" for a few seconds. at: when the phase began or, in "join", when the race starts (0: not yet).
let phase = "join", at = 0, race = null, names = [], colours = [], top = 0, chat = demo ? "in" : "wait", began = performance.now(), shown = "", tried = performance.now();
const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
function people(l, tints) {
  const key = l.join("\\n"); if (key === shown) return; shown = key;
  $("v-names").replaceChildren(...l.map((n, i) => { const li = document.createElement("li"), dot = document.createElement("i"); if (tints) { dot.style.background = tints[i]; li.append(dot); } li.append(n); return li; }));
}
function size() { const q = Math.min(2, window.devicePixelRatio || 1), W = Math.max(1, Math.round(canvas.clientWidth * q)), H = Math.max(1, Math.round(canvas.clientHeight * q)); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } return H / (W / 360); }
function begin() {
  if (phase !== "join" || list.people.length < 2) return;
  names = list.people.map((p) => p.name); colours = names.map((n, i) => raceColour(i)); list.clear();
  race = raceStart(names.length, crypto.getRandomValues(new Int32Array(1))[0]); race.first = first; top = raceCamera(race, first, size(), null); phase = "race"; at = performance.now() + 3000;
  if (!demo) { count("raced"); if (names.length >= 10) count("big"); }
}
function join(id, name) { if (list.add(id, name) && phase === "join" && WAIT && !at && list.people.length === 2) at = performance.now() + WAIT * 1000; }
function heard(l) {
  if (l.type === "gone") { list.remove(l.id); if (list.people.length < 2 && phase === "join") at = 0; return; }
  const w = l.text.split(/\\s+/)[0].toLowerCase();
  if (w === word) join(l.id, l.name); else if (w === "!start" && l.boss) begin();
}
const inline = (t, b, rest) => { const key = t + b + rest; if ($("v-top").dataset.key === key) return; $("v-top").dataset.key = key; const s = document.createElement("b"); s.textContent = b; $("v-top").replaceChildren(t, s, rest); };
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), high = size(), n = list.people.length;
  $("v-go").hidden = !!window.obsstudio || phase !== "join" || n < 2;
  if (phase === "join") {
    if (at && now >= at) { begin(); return; }
    if (!channel && !demo) { inline("This link has no channel in it", "", ""); put("v-sub", "Make a new one at ${escapeHtml(new URL(origin).host)}/race/twitch"); }
    else {
      inline("Type ", word, " to race");
      const left = Math.max(0, Math.ceil((at - now) / 1000)), start = at ? "Starts in " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") : n ? "One more and it's on" : first ? "The first marble wins" : "The last marble loses";
      put("v-sub", chat === "in" ? (n ? n + " in. " : "") + (n > 1 && !WAIT ? "Waiting for !start" : start) : now - tried > 12000 ? "No answer from Twitch chat for " + channel + ". Is the name right? Still trying." : "Connecting to chat");
    }
    people(list.people.slice(-60).reverse().map((p) => p.name));
    const m = Math.max(2, n), still = raceStart(m, 1); raceDraw(ctx, still, Array.from({ length: m }, (_, i) => n > 1 ? list.people[i].name : ""), Array.from({ length: m }, (_, i) => n > 1 ? raceColour(i) : "#3a3a40"), canvas.width, canvas.height, raceCamera(still, first, high, null));
    return;
  }
  const t = (now - at) / 1000;
  if (phase === "race") {
    // Behind by a lot (the window was hidden): catch up, but not all in one go.
    for (let i = 0; i < 240 && !race.over && race.time < t; i++) { race.step(); top = raceCamera(race, first, high, top); }
    raceDraw(ctx, race, names, colours, canvas.width, canvas.height, top);
    const s = raceStanding(race), who = s[first ? 0 : s.length - 1];
    if (t < 0) { const k = canvas.width / 360; ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "800 " + 90 * k + "px system-ui, sans-serif"; ctx.fillText(String(Math.ceil(-t)), canvas.width / 2, canvas.height * 0.62); }
    inline(t < 0 ? names.length + " marbles. " : first ? "In front: " : "Last: ", t < 0 ? (first ? "First one wins" : "Last one loses") : names[who], "");
    put("v-sub", n ? "Next race: " + n + " in. Type " + word : "Type " + word + " for the next race");
    const some = first ? s.slice(0, 8) : s.slice(-8).reverse(); people(some.map((i) => names[i]), some.map((i) => colours[i]));
    if (first ? race.order.length >= Math.min(3, names.length) : race.over) { phase = "end"; at = now; }
    return;
  }
  const s = raceStanding(race), who = s[first ? 0 : s.length - 1];
  raceDraw(ctx, race, names, colours, canvas.width, canvas.height, top);
  if (t > 0.5) { raceEnd(ctx, names[who], first ? "wins!" : "loses!", colours[who], canvas.width, canvas.height); inline("", names[who], first ? " wins!" : " loses!"); }
  if (t > 11) { phase = "join"; race = null; at = n > 1 && WAIT ? now + WAIT * 1000 : 0; $("v-top").dataset.key = ""; }
}
$("v-go").onclick = begin;
if (demo) {
  const all = ["PixelPanda", "Moss_Goblin", "tea4two", "NightOwl_92", "Bixby", "CaptainWaffle", "lunar_fox", "SirToast", "Quokka", "MidnightMango", "zigzag", "Noodle_King", "PennyLane7", "okapi", "Turbo_Snail", "Clementine", "RetroRae", "Bean", "GravyTrain", "soft_static", "Kiwi", "DustyDice", "Maple", "Otterly"];
  let i = 0; setInterval(() => { if (phase === "join" && list.people.length < all.length) { const k = i++ % all.length; join(String(k), all[k]); } }, 420); count("demo");
} else if (channel) { chatConnect(channel, heard, (s) => { if (s === "in") { chat = "in"; count("live"); } else if (chat === "in") { chat = "out"; tried = performance.now(); } }); }
requestAnimationFrame(frame);
})();
</script></body></html>`;
}
