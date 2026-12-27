// /midnight: "Who gets to 2027 first?" for friends and family in different time zones. Everyone adds a first name, their browser adds the time
// zone, and the page counts down to each person's midnight. The group is a /fair link (src/fair.ts) seen another way, so the same people can
// go on to find a good time to call each other.
//
// Everyone with the link sees the names and when midnight is for each. The time zones themselves are never sent to the page.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { CITY_JS } from "./cities";
import { countJs } from "./days-off";
import { BROWSER_JS, styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { MAP_DATA_JS, MAP_HIGH, MAP_JS, MAP_WIDE } from "./midnight-map";
import { ANSWER_JS, firstOf, firstText, worldOf } from "./midnight-time";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export type MidnightView = { year: number; me: number | null; share_text: string; people: { id: number; name: string; at: string; mine: boolean; can_remove: boolean }[] };

const more = `
.m-in { background: var(--text) !important; color: var(--bg); }
.f-list li .m-say { opacity: 1; text-decoration: underline; min-width: 44px; min-height: 44px; margin: 0; padding: 0 4px; }
#m-map { display: block; width: 100%; height: auto; margin: 4px 0 10px; }
#m-when { font-variant-numeric: tabular-nums; min-height: 3em; margin: 0 0 8px; }
#m-left { font-variant-numeric: tabular-nums; margin: 0; }
`;
const cityField = `<label for="m-city">Somewhere else that night? Type a big city in that time zone</label><input id="m-city" list="f-cities" autocomplete="off" placeholder="Leave empty if you'll be here"><datalist id="f-cities"></datalist>`;
const PLACES_JS = `let ZONES = [];
try { ZONES = Intl.supportedValuesOf("timeZone"); } catch (e) {}
${CITY_JS}
$("f-cities").replaceChildren(...Object.keys(CITIES).concat(ZONES.map(placeName)).sort().map((c) => { const o = document.createElement("option"); o.value = c; return o; }));
const unknown = (id) => { $("f-say").textContent = "I don't know that place. Try the biggest city in that time zone."; $(id).focus(); return null; };
function who() {
  const name = firstName(), typed = $("m-city").value.trim(), timezone = typed ? cityZone(typed) : here;
  if (!name) return null;
  return timezone ? { name, timezone } : unknown("m-city");
}`;

export function midnightPage(origin: string, token: string, v: MidnightView): string {
  const path = `/midnight/${token}`, first = firstOf(v.people.map((p) => ({ name: p.name, at: Date.parse(p.at) }))), title = first.length ? firstText(first, v.year) : `Who gets to ${v.year} first?`;
  const cfg = JSON.stringify({ token, link: origin + path, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, title, "Friends or family in different time zones? Add yourself and see when it's midnight for each of you. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-midnight")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Who gets to ${v.year} first?</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="f-head" role="status"></p>
  <p class="muted" id="m-left"></p>
  <ul class="f-list" id="f-list"></ul>
  <div class="f-box" id="f-join">
    <label for="f-name">Your first name</label><input id="f-name" autocomplete="given-name" maxlength="60">
    ${cityField}
    <button class="f-btn primary big" id="f-add-me">Add me</button>
    <p class="muted" style="margin-top:10px">Everyone with this link sees your name and when it's midnight for you. Not where you are. Already on the list? Type the same name.</p>
  </div>
  <p id="f-say" role="alert"></p>
  <div id="f-mine" hidden>
    <p class="f-msg" id="f-msg"></p>
    <div class="f-row"><button class="f-btn primary" id="f-native" hidden>Share\u2026</button><a class="f-btn" id="f-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="f-sms">Messages</a><button class="f-btn" id="f-copy">Copy</button></div>
    <details id="f-more" style="margin-top:18px"><summary>Add someone yourself</summary>
      <div class="f-box" style="margin:0"><label for="f-who">Their first name</label><input id="f-who" maxlength="60" autocomplete="off">
      <label for="f-city">A big city in their time zone</label><input id="f-city" list="f-cities" autocomplete="off" placeholder="Tokyo">
      <div class="f-row"><button class="f-btn" id="f-add">Add them</button></div></div>
    </details>
    <div id="m-more"><a class="f-link" id="m-ics" download="midnights.ics" style="display:inline-block">Put everyone's midnight in my calendar (Apple, Outlook)</a><br>
    <a class="f-link" href="/fair/${token}?ref=midnight" style="display:inline-block">Find a good time to call each other</a></div>
    <button class="f-link" id="m-move">I'll be somewhere else that night</button>
  </div>
  <p style="margin-top:22px"><a href="/midnight?ref=midnight">Make one for another group</a></p>
  ${feedbackHtml("plan", "midnight", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const F = ${cfg};
${countJs("midnight")}
${BROWSER_JS}
${SHARE_LINKS_JS}
${PLACES_JS}
let v = F.view, drawn = "", moving = false;
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
const some = (l) => (l.length > 4 ? l.slice(0, 3).join(", ") + " and " + (l.length - 3) + " more" : list(l));
${ANSWER_JS}
const when = (at) => new Date(at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
// Everything that moves with the clock. It runs every second; the list is only built again when somebody's midnight has passed.
function tick() {
  const now = Date.now(), at = (p) => Date.parse(p.at), there = v.people.filter((p) => at(p) <= now), rest = v.people.filter((p) => at(p) > now), start = rest.length ? at(rest[0]) : 0;
  const next = rest.filter((p) => at(p) === start), names = next.map((p) => p.name), together = !there.length && next.length === v.people.length;
  text("f-head", !rest.length ? (v.people.length > 1 ? "You're all in " + v.year + ". Happy New Year!" : v.people.length ? "Happy New Year!" : "Nobody's here yet.") : there.length ? some(there.map((p) => p.name)) + (there.length === 1 ? " is" : " are") + " in " + v.year + " already."
    : together ? (next.length > 1 ? "You all get there together." : "Who else?") : some(names) + (names.length === 1 ? " gets" : " get") + " there first.");
  text("m-left", !rest.length ? "" : there.length ? some(names) + (names.length === 1 ? " is" : " are") + " next, in " + left(start - now) + "." : "In " + left(start - now) + ", at " + when(start) + " your time.");
  const key = JSON.stringify([v, there.length]);
  if (key !== drawn) { drawn = key; draw(now); }
  v.people.forEach((p) => { const t = $("m-t" + p.id), words = at(p) <= now ? String(v.year) : left(at(p) - now); if (t && t.textContent !== words) t.textContent = words; });
}
function draw(now) {
  const own = v.people.find((p) => p.mine);
  $("f-list").replaceChildren(...v.people.map((p) => {
    const there = Date.parse(p.at) <= now, li = node("li", there ? "m-in" : ""), n = node("span", "n", p.name + (p.mine ? " (you)" : "")), t = node("span", "t");
    n.append(node("small", "", p.mine ? "Midnight where you'll be" : when(p.at) + " your time"));
    t.id = "m-t" + p.id;
    li.append(n, t);
    if (there && !p.mine) {
      const b = node("button", "m-say", "Say it");
      b.setAttribute("aria-label", "Wish " + p.name + " a happy new year");
      b.onclick = () => wish(p, own, now);
      li.append(b);
    } else if (p.can_remove) {
      const b = node("button", "", "\\u00d7");
      b.setAttribute("aria-label", "Remove " + p.name);
      b.onclick = () => { if (window.confirm("Remove " + p.name + "?")) act({ action: "remove", id: p.id }, b); };
      li.append(b);
    }
    return li;
  }));
  $("f-join").hidden = !!own && !moving;
  $("f-mine").hidden = !own;
  $("m-more").hidden = v.people.length < 2;
  $("m-ics").hidden = v.people.every((p) => Date.parse(p.at) <= now);
  $("m-move").hidden = !own || Date.parse(own.at) <= now;
  if (own) $("f-add-me").textContent = "Move me";
  text("f-msg", v.share_text);
  const links = shareLinks(v.share_text);
  $("f-wa").href = links.whatsapp;
  $("f-sms").href = links.sms;
  calendar();
}
function wish(p, own) {
  const now = Date.now(), waiting = v.people.some((x) => Date.parse(x.at) > now), words = "Happy New Year, " + p.name + "!" + (own && Date.parse(own.at) > now ? " You're in " + v.year + " and I'm not yet." : "") + (waiting ? " See who's next: " : " All of us are in it now: ") + F.link;
  count("wished");
  if (navigator.share) navigator.share({ text: words }).catch(() => {}); else window.open(shareLinks(words).whatsapp, "_blank", "noopener");
}
let file = "";
function calendar() {
  const z = (ms) => new Date(ms).toISOString().replace(/[-:]|\\.\\d{3}/g, ""), line = (t) => t.replace(/([\\\\;,])/g, "\\\\$1"), times = [...new Set(v.people.map((p) => p.at))];
  const fold = (t) => { const parts = []; let part = "", size = 0; for (const c of t) { const b = new TextEncoder().encode(c).length; if (size + b > 73) { parts.push(part); part = ""; size = 0; } part += c; size += b; } return parts.concat(part).join("\\r\\n "); };
  const events = times.flatMap((at) => {
    const names = list(v.people.filter((p) => p.at === at).map((p) => (p.mine ? "you" : p.name))), title = "It's " + v.year + " for " + names, start = Date.parse(at);
    return ["BEGIN:VEVENT", "UID:midnight-" + F.token + "-" + z(start) + "@swish.vibe-research.net", "DTSTAMP:" + z(Date.now()), "DTSTART:" + z(start), "DTEND:" + z(start + 900000), "TRANSP:TRANSPARENT", "SUMMARY:" + line(title), "DESCRIPTION:" + line("See who's next: " + F.link), "URL:" + F.link,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + line(title), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"];
  });
  if (file) URL.revokeObjectURL(file);
  file = URL.createObjectURL(new Blob([["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Midnight//EN"].concat(events, "END:VCALENDAR").map(fold).join("\\r\\n") + "\\r\\n"], { type: "text/calendar;charset=utf-8" }));
  $("m-ics").href = file;
}
const send = (body) => call("/" + F.token, Object.assign({ page: "midnight", ref }, body)).then((d) => { v = d; tick(); });
async function act(body, button) {
  button.disabled = true;
  $("f-say").textContent = "";
  let done = false;
  try { await send(body); done = true; } catch (e) { if (e.status === 404 && body.action !== "remove") location.reload(); $("f-say").textContent = e.message; }
  button.disabled = false;
  return done;
}
const look = () => send({}).catch(() => {});
$("f-add-me").onclick = async () => {
  const w = who();
  if (!w || !(await act(Object.assign({ action: "join" }, w), $("f-add-me")))) return;
  if (moving) { moving = false; $("f-join").hidden = true; }
  $("f-head").scrollIntoView({ block: "center" });
};
$("m-move").onclick = () => { moving = true; $("f-join").hidden = false; $("f-join").scrollIntoView({ block: "center" }); $("m-city").focus(); };
$("f-name").onkeydown = $("m-city").onkeydown = (e) => { if (e.key === "Enter") $("f-add-me").click(); };
$("f-add").onclick = async () => {
  const name = $("f-who").value.trim(), timezone = cityZone($("f-city").value);
  if (!name) { $("f-say").textContent = "What's their first name?"; $("f-who").focus(); return; }
  if (!timezone) return unknown("f-city");
  if (await act({ action: "add", name, timezone }, $("f-add"))) { $("f-who").value = $("f-city").value = ""; $("f-who").focus(); }
};
$("f-city").onkeydown = (e) => { if (e.key === "Enter") $("f-add").click(); };
$("m-ics").addEventListener("click", () => count("calendar"));
$("f-wa").onclick = $("f-sms").onclick = () => count("shared");
$("f-native").hidden = !navigator.share;
$("f-native").onclick = () => navigator.share({ text: v.share_text }).then(() => count("shared")).catch(() => {});
$("f-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(v.share_text); $("f-copy").textContent = "Copied"; setTimeout(() => { $("f-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", v.share_text); }
  count("shared");
};
tick();
look();
count("link");
setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) look(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const utc = (at: number) => `${new Date(at).toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}, ${new Date(at).toISOString().slice(11, 16)} UTC`;
const FAQ = (year: number): [string, string][] => [
  ["Do people need an account?", "No. They open the link, type a first name, and their browser fills in the time zone."],
  ["What if someone will be away that night?", "They type a big city where they'll be, and their midnight moves."],
  ["Can I add my parents myself?", "Yes. Type a first name and a big city in their time zone. If they open the link later, they type the same name to take over their entry."],
  ["What can people with the link see?", `First names, and when each person's ${year} starts. Not where anyone is, though a time can hint at it.`],
  ["What happens after New Year?", "The same link finds a good time to call each other, and takes turns if no time suits everyone. It's deleted after 90 days without use."],
];

export function midnightMakerPage(origin: string, year: number, gone = false): string {
  const all = FAQ(year), faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: all.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/midnight", `Who gets to ${year} first? New Year's midnight for friends in every time zone \u00b7 Swish`, `One link where friends and family abroad add themselves, and you all see when it's midnight for each person and who's in ${year} already. Free, no account.`, `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}\n<style>${styles}${more}</style>`, "og-midnight")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Who gets to ${year} first?</h1>
  <p class="f-head" id="w-head"></p>
  <p class="muted" id="w-first" style="margin:0 0 18px"></p>
  <p class="lede">${gone ? "That link doesn't work any more. They're deleted after 90 days without use. You can make a new one here." : `Friends or family in other time zones? Everyone adds themselves, and you all see each other's midnight.`}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box">
    <label for="f-name">Your first name</label><input id="f-name" autocomplete="given-name" maxlength="60">
    ${cityField}
    <button class="f-btn primary big" id="f-make">Start with me</button>
  </div>
  <p id="f-say" role="alert"></p>
  <h2>Around the world</h2>
  <canvas id="m-map" role="img" aria-label="Map of the world. The dark part is in ${year} already." width="${MAP_WIDE * 10}" height="${MAP_HIGH * 10}"></canvas>
  <p class="muted" id="m-when"></p>
  <button class="f-btn" id="m-play" style="margin-bottom:18px">Watch ${year} arrive</button>
  <ul class="f-list" id="w-list">${worldOf(year).map((p) => `<li><span class="n">${escapeHtml(p.name)}<small>${utc(p.at)}</small></span><span class="t"></span></li>`).join("")}</ul>
  <h2>Questions</h2>
  ${all.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Something to do at the party? <a href="/bingo?ref=midnight">Make 2027 bingo cards together</a>. Just want to call? <a href="/fair?ref=midnight">Find the fairest time for everyone</a>. Hoping to meet in ${year}? <a href="/days-off?ref=midnight">See the days off you share</a>.</p>
  ${feedbackHtml("plan", "midnight-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("midnight")}
${BROWSER_JS}
${PLACES_JS}
$("f-make").onclick = async () => {
  const w = who();
  if (!w) return;
  $("f-make").disabled = true;
  $("f-say").textContent = "";
  try { location.href = "/midnight/" + (await call("", Object.assign({ page: "midnight", ref }, w))).token + (ref ? "?ref=" + encodeURIComponent(ref) : ""); } catch (e) { $("f-say").textContent = e.message; }
  $("f-make").disabled = false;
};
$("f-name").onkeydown = $("m-city").onkeydown = (e) => { if (e.key === "Enter") $("f-make").click(); };
${ANSWER_JS}
// Your own midnight, from this device's clock and time zone. Nothing is sent.
const YEAR = ${year}, WORLD = ${JSON.stringify(worldOf(year))}, mine = new Date(YEAR, 0, 1).getTime(), rows = WORLD.map((p) => ({ at: p.at, name: p.name })).concat({ at: mine, name: "You", me: true }).sort((a, b) => a.at - b.at || (a.me ? 1 : 0) - (b.me ? 1 : 0));
const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
$("w-list").replaceChildren(...rows.map((p) => {
  const li = document.createElement("li"), n = document.createElement("span"), small = document.createElement("small");
  p.t = document.createElement("span"); p.t.className = "t"; n.className = "n"; p.li = li;
  small.textContent = p.me ? "Midnight where you are" : new Date(p.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " your time";
  n.append(p.me ? "You" : p.name, small); li.append(n, p.t); if (p.me) li.style.outline = "2px solid var(--text)";
  return li;
}));
function world() {
  const now = Date.now(), a = answer(now, mine, WORLD[0].at, YEAR);
  put($("w-head"), a[0]); put($("w-first"), a[1]);
  rows.forEach((p) => { p.li.classList.toggle("m-in", now >= p.at); put(p.t, now >= p.at ? String(YEAR) : left(p.at - now)); });
}
${MAP_JS}
${MAP_DATA_JS}
// The map as it is now, or the whole night in 15 seconds. Dark is in the new year.
const START = Date.UTC(YEAR, 0, 1), FIRST = WORLD[0].at, LAST = WORLD[WORLD.length - 1].at;
let played = 0, drawnAt = 0;
const show = (at, words) => { put($("m-when"), words); if (Math.floor(at / 60000) !== drawnAt) { drawnAt = Math.floor(at / 60000); drawMap($("m-map"), DOTS, ${MAP_WIDE}, START, at); } };
const live = () => { if (!played) show(Date.now(), mapWords(Date.now(), WORLD, YEAR)); };
function play(time) {
  if (!played) return;
  const at = FIRST - 1800000 + (time - played) / 15000 * (LAST - FIRST + 1800000);
  if (at > LAST + 5400000) return stop();
  const step = Math.min(LAST, Math.floor(at / 900000) * 900000), on = WORLD.filter((p) => p.at <= step), just = on.filter((p) => p.at === on[on.length - 1].at).map((p) => p.name);
  show(at, new Date(step).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }) + " your time" + (just.length ? ": " + just.join(" and ") : ""));
  requestAnimationFrame(play);
}
function stop() { played = 0; put($("m-play"), "Watch " + YEAR + " arrive"); live(); }
$("m-play").onclick = () => { if (played) return stop(); count("played"); put($("m-play"), "Stop"); played = performance.now(); requestAnimationFrame(play); };
world();
live();
setInterval(() => { world(); live(); }, 1000);
count("home");
})();
</script>
</main></body></html>`;
}
