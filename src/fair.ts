// /fair: "Who has it worst?" for friends in different time zones. Everyone adds a first name, their browser adds the time zone,
// and the page shows the least painful time for the group and who suffers for it. Next time it's someone else's turn.
//
// Everyone with the link sees the names and local times. The time zones themselves are never sent to the page.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export const FAIR_MAX_PEOPLE = 20;
export type FairView = {
  people: { id: number; name: string; local: string | null; day: string | null; turns: number; mine: boolean; can_remove: boolean }[];
  me: number | null;
  start: string | null;
  worst: { id: number; name: string; local: string } | null;
  next: { name: string; local: string } | null;
  share_text: string;
};

const listed = (all: string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`);
export function fairShareText(v: Pick<FairView, "people" | "worst" | "start">, link: string): string {
  if (!v.start) return `Who has it worst? Add yourself and see the fairest time for all of us: ${link}`;
  const some = v.people.length > 6 ? v.people.slice(-6) : v.people, more = v.people.length - some.length;
  return `The fairest time for us: ${listed([...some.map((p) => `${p.local} for ${p.name}`), ...(more ? [`${more} more`] : [])])}. ${v.worst ? `${v.worst.name} has it worst.` : "Nobody has it bad."} Not in it yet? ${link}`;
}

const styles = `
main { max-width: 560px; }
h1 { overflow-wrap: anywhere; }
.f-head { font-size: 23px; font-weight: 600; line-height: 1.25; margin: 20px 0 4px; overflow-wrap: anywhere; }
.f-list { list-style: none; padding: 0; margin: 16px 0 0; }
.f-list li { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 6px 14px; margin: 0 0 8px; border-radius: 10px; background: var(--soft); }
.f-list li.worst { background: var(--text); color: var(--bg); }
.f-list .n { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.f-list .n small { display: block; opacity: .7; font-size: 13px; }
.f-list .t { font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
.f-list .t small { font-weight: 400; opacity: .7; font-size: 13px; }
.f-list button { font: inherit; background: none; border: 0; color: inherit; opacity: .7; min-width: 40px; min-height: 40px; margin: 0 -10px 0 -6px; cursor: pointer; }
.f-box { margin: 22px 0 0; }
.f-box label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.f-box input { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.f-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 0; }
.f-btn { font: inherit; display: inline-block; min-height: 44px; padding: 10px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
.f-btn.primary { background: var(--text); color: var(--bg); }
.f-btn.big { width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 14px; }
.f-btn:disabled { opacity: .5; }
.f-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
.f-msg { background: var(--soft); border-radius: 8px; padding: 12px; font-size: 14px; margin: 18px 0 0; overflow-wrap: anywhere; }
#f-say { min-height: 1.5em; margin: 10px 0 0; }
main details { border-bottom: 1px solid var(--line); padding: 10px 0; }
.widget details { border: 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

// A random code that marks this browser, so it can come back to a link, and the first name typed last time.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_fair");
const known = /^[0-9a-f]{32}$/.test(me || "");
if (!known) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_fair", me);
}
const here = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const clock = () => new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
$("f-name").value = kept("swish_fair_name") || "";
async function call(path, body) {
  const r = await fetch("/api/fair" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me }, body)) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; e.code = d.code; throw e; }
  return d;
}
function firstName() {
  const name = $("f-name").value.trim();
  if (!name) { $("f-say").textContent = "Add your first name."; $("f-name").focus(); return null; }
  keep("swish_fair_name", name);
  return name;
}`;

// Places people type that aren't the name of a time zone.
const CITIES: Record<string, string> = {
  ...Object.fromEntries(["San Francisco", "Seattle", "San Diego", "Las Vegas", "Portland", "California"].map((c) => [c, "America/Los_Angeles"])),
  ...Object.fromEntries(["Boston", "Washington", "Miami", "Atlanta", "Philadelphia", "Orlando"].map((c) => [c, "America/New_York"])),
  ...Object.fromEntries(["Austin", "Dallas", "Houston", "Minneapolis", "Nashville", "New Orleans"].map((c) => [c, "America/Chicago"])),
  ...Object.fromEntries(["Mumbai", "Delhi", "New Delhi", "Bangalore", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Pune", "India"].map((c) => [c, "Asia/Kolkata"])),
  ...Object.fromEntries(["Beijing", "Shenzhen", "Guangzhou", "China"].map((c) => [c, "Asia/Shanghai"])),
  ...Object.fromEntries(["Osaka", "Kyoto", "Japan"].map((c) => [c, "Asia/Tokyo"])),
  ...Object.fromEntries(["Munich", "Hamburg", "Frankfurt", "Cologne", "Germany"].map((c) => [c, "Europe/Berlin"])),
  ...Object.fromEntries(["Manchester", "Edinburgh", "Birmingham", "UK"].map((c) => [c, "Europe/London"])),
  ...Object.fromEntries(["Barcelona"].map((c) => [c, "Europe/Madrid"])), ...Object.fromEntries(["Milan", "Naples"].map((c) => [c, "Europe/Rome"])),
  "Montreal": "America/Toronto", "Ottawa": "America/Toronto", "Calgary": "America/Edmonton", "Rio de Janeiro": "America/Sao_Paulo", "Tel Aviv": "Asia/Jerusalem", "Abu Dhabi": "Asia/Dubai",
  "Hanoi": "Asia/Bangkok", "Ho Chi Minh City": "Asia/Ho_Chi_Minh", "Kathmandu": "Asia/Kathmandu", "Cape Town": "Africa/Johannesburg", "Geneva": "Europe/Zurich", "Canberra": "Australia/Sydney", "Wellington": "Pacific/Auckland", "Hawaii": "Pacific/Honolulu", "Kyiv": "Europe/Kiev",
};
const CITY_JS = `const CITIES = ${JSON.stringify(CITIES)};
const placeName = (z) => z.split("/").pop().replace(/_/g, " ");
// A typed place -> a time zone, or null. The start of a name is enough only when a single place starts that way.
function cityZone(typed) {
  const t = typed.trim().toLowerCase();
  if (!t) return null;
  const all = Object.keys(CITIES).map((c) => [c, CITIES[c]]).concat(ZONES.map((z) => [placeName(z), z]));
  const exact = all.find((p) => p[0].toLowerCase() === t) || all.find((p) => p[1].toLowerCase() === t);
  if (exact) return exact[1];
  const starts = [...new Set(all.filter((p) => t.length > 2 && p[0].toLowerCase().startsWith(t)).map((p) => p[1]))];
  return starts.length === 1 ? starts[0] : null;
}`;

export function fairPage(origin: string, token: string, v: FairView): string {
  const path = `/fair/${token}`, title = v.worst ? `${v.worst.name} has it worst: ${v.worst.local}` : v.start ? `The fairest time: ${listed([...new Set(v.people.map((p) => p.local!))].slice(0, 4))}` : "Who has it worst?";
  const cfg = JSON.stringify({ token, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, title, "Friends in different time zones? See the least painful time for everyone, and who has it worst. Add yourself in one tap.", `<meta name="robots" content="noindex">\n<style>${widgetStyles}${styles}</style>`, "og-fair")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Who has it worst?</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="f-head" role="status"></p>
  <p class="muted" id="f-next"></p>
  <ul class="f-list" id="f-list"></ul>
  <div class="f-box" id="f-join">
    <label for="f-name">Your first name</label><input id="f-name" autocomplete="given-name" maxlength="60">
    <button class="f-btn primary big" id="f-add-me">Add me</button>
    <p class="muted" style="margin-top:10px">Everyone with this link sees your name and what time it would be for you. Not where you are. Already on the list? Type the same name.</p>
  </div>
  <p id="f-say" role="alert"></p>
  <div id="f-mine" hidden>
    <details id="f-more"><summary>Add someone yourself</summary>
      <div class="f-box" style="margin:0"><label for="f-who">Their first name</label><input id="f-who" maxlength="60" autocomplete="off">
      <label for="f-city">A big city in their time zone</label><input id="f-city" list="f-cities" autocomplete="off" placeholder="Tokyo"><datalist id="f-cities"></datalist>
      <div class="f-row"><button class="f-btn" id="f-add">Add them</button></div></div>
    </details>
    <p class="f-msg" id="f-msg"></p>
    <div class="f-row"><button class="f-btn primary" id="f-native" hidden>Share\u2026</button><a class="f-btn" id="f-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="f-sms">Messages</a><button class="f-btn" id="f-copy">Copy</button></div>
    <div id="f-after"><button class="f-link" id="f-turn"></button><br><button class="f-link" id="f-poll">Ask which day works, at this time</button></div>
    <div id="f-widget" hidden>${groupLinkWidget({ what: "Call", ref: "fair", days: "evenings", hour: 19, minutes: 60, oneField: true, heading: "Which day works?", intro: "The fairest time, on three days. Everyone taps the ones they can make and sees them in their own time zone." })}</div>
  </div>
  <p style="margin-top:22px"><a href="/fair">Make one for another group</a></p>
  ${feedbackHtml("plan", "fair", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const F = ${cfg};
${BROWSER_JS}
${SHARE_LINKS_JS}
let ZONES = [];
try { ZONES = Intl.supportedValuesOf("timeZone"); } catch (e) {}
${CITY_JS}
let v = F.view;
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
function draw(d) {
  v = d;
  const inIt = v.me !== null;
  text("f-head", v.worst ? v.worst.name + " has it worst." : v.start ? "Nobody has it bad." : v.people.length ? "Who else?" : "Nobody's here yet.");
  text("f-next", v.worst ? "No time is good for everyone, so take turns." + (v.next ? " Next time it's " + v.next.name + "'s turn, at " + v.next.local + "." : "")
    : v.start ? "This time is fine for everyone." : "Add people in at least two time zones and you'll see the least painful time.");
  $("f-list").replaceChildren(...v.people.map((p) => {
    const li = node("li", v.worst && v.worst.id === p.id ? "worst" : ""), n = node("span", "n", p.name + (p.mine ? " (you)" : ""));
    if (p.turns) n.append(node("small", "", "Has taken " + (p.turns === 1 ? "one turn" : p.turns + " turns")));
    li.append(n);
    if (p.local) { const t = node("span", "t", p.local + " "); t.append(node("small", "", p.day)); li.append(t); }
    if (p.can_remove) {
      const b = node("button", "", "\\u00d7");
      b.setAttribute("aria-label", "Remove " + p.name);
      b.onclick = () => { if (window.confirm("Remove " + p.name + "?")) act({ action: "remove", id: p.id }, b); };
      li.append(b);
    }
    return li;
  }));
  $("f-join").hidden = inIt;
  $("f-mine").hidden = !inIt;
  $("f-after").hidden = !v.start;
  $("f-turn").hidden = !v.worst;
  if (v.worst) $("f-turn").textContent = "We used this time: that was " + v.worst.name + "'s turn";
  text("f-msg", v.share_text);
  const links = shareLinks(v.share_text);
  $("f-wa").href = links.whatsapp;
  $("f-sms").href = links.sms;
}
async function act(body, button) {
  button.disabled = true;
  $("f-say").textContent = "";
  let done = false;
  try { draw(await call("/" + F.token, body)); done = true; }
  catch (e) {
    if (e.status === 404 && body.action !== "remove") location.reload();
    $("f-say").textContent = e.message;
    if (e.code === "turn_taken") look();
  }
  button.disabled = false;
  return done;
}
const look = () => call("/" + F.token, {}).then(draw).catch(() => {});
$("f-add-me").textContent = "Add me, it's " + clock() + " here";
$("f-add-me").onclick = () => { const name = firstName(); if (name) act({ action: "join", name, timezone: here }, $("f-add-me")); };
$("f-name").onkeydown = (e) => { if (e.key === "Enter") $("f-add-me").click(); };
$("f-cities").replaceChildren(...Object.keys(CITIES).concat(ZONES.map(placeName)).sort().map((c) => { const o = node("option"); o.value = c; return o; }));
$("f-add").onclick = async () => {
  const name = $("f-who").value.trim(), timezone = cityZone($("f-city").value);
  if (!name) { $("f-say").textContent = "What's their first name?"; $("f-who").focus(); return; }
  if (!timezone) { $("f-say").textContent = "I don't know that place. Try the biggest city in their time zone."; $("f-city").focus(); return; }
  if (await act({ action: "add", name, timezone }, $("f-add"))) { $("f-who").value = $("f-city").value = ""; $("f-who").focus(); }
};
$("f-city").onkeydown = (e) => { if (e.key === "Enter") $("f-add").click(); };
$("f-turn").onclick = () => { if (window.confirm("Count this as " + v.worst.name + "'s turn? The time changes for everyone.")) act({ action: "turn", id: v.worst.id }, $("f-turn")); };
$("f-poll").onclick = () => {
  const starts = [1, 2, 3].map((n) => { const d = new Date(v.start); d.setDate(d.getDate() + n); return d; });
  document.dispatchEvent(new CustomEvent("swish:suggest", { detail: { starts, minutes: 60, lead: "At the fairest time for all of us. " } }));
  $("f-poll").hidden = true;
  $("f-widget").hidden = false;
  if (!$("w-name").value) $("w-name").value = $("f-name").value;
  $("f-widget").scrollIntoView({ block: "start" });
};
$("f-native").hidden = !navigator.share;
$("f-native").onclick = () => navigator.share({ text: v.share_text }).catch(() => {});
$("f-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(v.share_text); $("f-copy").textContent = "Copied"; setTimeout(() => { $("f-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", v.share_text); }
};
draw(v);
if (known) look();
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["How is the fairest time picked?", "Every half hour of the day gets a score for each person: evenings are best, working hours are fine, the middle of the night is worst. The fairest time is the one where whoever has it worst has it least bad."],
  ["What does taking turns mean?", "If no time is good for everyone, someone has to get up early or stay up late. After you've used a time, mark whose turn it was, and next time it's someone else's."],
  ["Do people need an account?", "No. They open the link, type a first name, and their browser fills in the time zone."],
  ["What can people with the link see?", "First names, and what time it would be for each person. Not where anyone is, though a time can hint at it."],
  ["Does it handle clock changes?", "Yes. It works from places, not fixed offsets, so the time is worked out again when clocks change."],
];

export function fairMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/fair", "Fairest time across time zones: see who has it worst, and take turns \u00b7 Swish", "Friends, family or a raid group in different time zones? One link finds the least painful time for everyone and keeps track of whose turn it is to suffer. Free, no account.", `${gone ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}\n<style>${styles}</style>`, "og-fair")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Who has it worst? The fairest time across time zones</h1>
  <p class="lede">${gone ? "That link doesn't work any more. They're deleted after 90 days without use. You can make a new one here." : "Friends in different time zones? Get one link. Everyone adds themselves, and you see the least painful time and who suffers for it. Next time, it's someone else's turn."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box">
    <label for="f-name">Your first name</label><input id="f-name" autocomplete="given-name" maxlength="60">
    <button class="f-btn primary big" id="f-make">Start with me</button>
  </div>
  <p id="f-say" role="alert"></p>
  <h2>For example</h2>
  <p class="f-head" style="margin-top:0">Jo has it worst.</p>
  <ul class="f-list"><li><span class="n">Maya</span><span class="t">2 PM</span></li><li><span class="n">Sam</span><span class="t">10 PM</span></li><li class="worst"><span class="n">Jo</span><span class="t">7 AM</span></li></ul>
  <p class="muted">Next time it's Sam's turn, at 11 PM.</p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Already have a time? <a href="/at">Share it</a> so everyone sees it in their own time zone.</p>
  ${feedbackHtml("plan", "fair-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${BROWSER_JS}
$("f-make").textContent = "Start with me, it's " + clock() + " here";
$("f-make").onclick = async () => {
  const name = firstName();
  if (!name) return;
  $("f-make").disabled = true;
  $("f-say").textContent = "";
  try { location.href = "/fair/" + (await call("", { name, timezone: here })).token; } catch (e) { $("f-say").textContent = e.message; }
  $("f-make").disabled = false;
};
$("f-name").onkeydown = (e) => { if (e.key === "Enter") $("f-make").click(); };
})();
</script>
</main></body></html>`;
}
