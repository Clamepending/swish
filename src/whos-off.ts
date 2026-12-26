// /whos-off: "Who's off when?" for a team, a family or a group of friends. One link, where everyone adds a first name, where they live and the
// days they're off in 2027. The page shows who's away month by month, with public holidays, and it's a calendar to subscribe to.
//
// Everyone with the link sees the names and the dates. There's no place for a reason, on purpose. index.ts keeps it (whosOffView).
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { and, countJs, styles } from "./days-off";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { COUNTRIES, type Country } from "./holidays";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";
import { nextDay, type Off, type Summary } from "./whos-off-days";

export const OFF_MAX_PEOPLE = 60, OFF_MAX_RANGES = 40, OFF_TITLE_MAX = 60, OFF_LAST = "2028-03-31";
export type OffLink = { token: string; title: string | null; owner_hash: string; created_at: number; last_used_at: number };
export type OffView = Summary & {
  title: string | null; owner: boolean; me: number | null; share_text: string; holidays: Record<string, { date: string; name: string }[]>;
  people: { id: number; name: string; country: string | null; mine: boolean; can_remove: boolean; days: { id: number; start: string; end: string; leave: number }[] }[];
};
export const offShareText = (title: string | null, link: string) => `${title ? `${title}: when` : "When"} are you off in 2027? Add your days and see who's away when: ${link}`;

const more = `
.w label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.w input, .w select { display: block; width: 100%; min-width: 0; min-height: 48px; box-sizing: border-box; font: inherit; font-size: 16px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); -webkit-appearance: none; appearance: none; }
.w select { -webkit-appearance: auto; appearance: auto; }
.w .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.w { border: 1px solid var(--line); border-radius: 12px; padding: 4px 18px 18px; margin: 22px 0; }
h1 { overflow-wrap: anywhere; }
.now { font-size: 21px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.m { margin: 26px 0 0; }
.m h3 { font-size: 17px; margin: 0 0 8px; }
.g { display: grid; grid-template-columns: repeat(31, 1fr); gap: 1px; margin: 2px 0 9px; }
.g i { height: 16px; background: var(--soft); border-radius: 2px; }
.g i.e { background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.g i.h { background: var(--muted); }
.g i.x { background: var(--text); }
.g.d { margin: 0 0 4px; font-size: 11px; color: var(--muted); }
.g.d span { grid-column: span 7; }
.g.d span:last-child { grid-column: span 3; }
.who { font-size: 14px; display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 12px; overflow-wrap: anywhere; }
.who span { color: var(--muted); }
.list li { display: flex; justify-content: space-between; align-items: center; gap: 10px; overflow-wrap: anywhere; }
.c-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
.x { color: var(--muted); }
#o-say { min-height: 1.4em; margin: 10px 0 0; }
.key { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; color: var(--muted); }
.key i { display: inline-block; width: 12px; height: 12px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; }
`;
const countries = `<option value="">Somewhere else, or skip</option>${COUNTRIES.map((c) => `<option value="${c.slug}">${escapeHtml(c.short)}</option>`).join("")}`;
const nameField = `<label for="o-name">Your first name</label><input id="o-name" autocomplete="given-name" maxlength="60">`;
const countryField = `<label for="o-country">Where you live, for the public holidays</label><select id="o-country">${countries}</select>`;

// A random code that marks this browser, so it can change its own days, and the name and country used last time.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_off");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_off", me);
}
$("o-name").value = kept("swish_off_name") || "";
$("o-country").value = kept("swish_off_country") || "";
async function call(path, body) {
  const r = await fetch("/api/whos-off" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
function mine() {
  const name = $("o-name").value.trim(), country = $("o-country").value;
  if (!name) { $("o-say").textContent = "Add your first name."; $("o-name").focus(); return null; }
  keep("swish_off_name", name);
  keep("swish_off_country", country);
  return { name, country };
}`;

export function whosOffPage(origin: string, d: OffLink, v: OffView): string {
  const path = `/whos-off/${d.token}`, name = d.title ? `Who's off when: ${d.title}` : "Who's off when?";
  const cfg = JSON.stringify({ token: d.token, link: origin + path, name, last: OFF_LAST, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, name, "Add the days you're off in 2027 and see who's away when. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-whos-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(d.title ?? "Who's off when?")}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="now" id="o-now" role="status"></p>
  <p class="hint" id="o-next"></p>
  <div class="w">
    <div id="o-who">${nameField}${countryField}</div>
    <div class="two"><div><label for="o-from">First day off</label><input id="o-from" type="date" max="${OFF_LAST}"></div><div><label for="o-to">Last day off</label><input id="o-to" type="date" max="${OFF_LAST}"></div></div>
    <button class="c-btn primary big" id="o-add">Add my days</button>
    <p id="o-say" role="alert"></p>
    <button class="c-link" id="o-none">I haven't booked anything yet</button>
    <ul class="list" id="o-mine" hidden></ul>
    <p class="hint">Everyone with this link sees your name and these dates. Not booked yet? <a href="/time-off?ref=whosoff">See which days get you the most time off</a>.</p>
  </div>
  <div id="o-after" hidden>
    <h2>Send it to the others</h2>
    <p class="hint" id="o-text"></p>
    <div class="c-row"><button class="c-btn primary" id="o-native" hidden>Share\u2026</button><a class="c-btn" id="o-wa" target="_blank" rel="noopener">WhatsApp</a><a class="c-btn" id="o-sms">Messages</a><button class="c-btn" id="o-copy">Copy</button></div>
  </div>
  <h2>Who's away when</h2>
  <p class="hint" id="o-empty">Nobody has added any days yet.</p>
  <div id="o-key" class="key" hidden><span><i style="background:var(--text)"></i>Off</span><span><i style="background:var(--muted)"></i>Public holiday</span><span><i style="box-shadow:inset 0 0 0 1px var(--line)"></i>Weekend</span></div>
  <div id="o-months"></div>
  <h2>In your calendar</h2>
  <p>Add it once. Days people add later turn up by themselves, within hours or a day or so, depending on your calendar.</p>
  <div class="c-row"><a class="c-btn" id="k-google" target="_blank" rel="noopener">Google</a><a class="c-btn" id="k-apple">Apple</a><a class="c-btn" id="k-outlook" target="_blank" rel="noopener">Outlook</a></div>
  <h2>Who's here</h2>
  <ul class="list" id="o-people"></ul>
  <p class="hint">Deleted after 120 days without use. Keep the link inside the group: it says when people are away from home.</p>
  <button class="c-link" id="o-end" hidden>Delete this page for everyone</button>
  <p><a href="/whos-off?ref=whosoff">Make one for another group</a></p>
  ${feedbackHtml("plan", "whosoff", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const O = ${cfg};
${countJs("whosoff")}
${BROWSER_JS}
${SHARE_LINKS_JS}
let v = O.view;
const pad = (n) => String(n).padStart(2, "0"), now = new Date(), today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
const say = (d, o) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, o));
const day = (d) => say(d, { weekday: "short", month: "short", day: "numeric" }) + (d.slice(0, 4) === "2027" ? "" : ", " + d.slice(0, 4));
const span = (r) => (r.start === r.end ? day(r.start) : day(r.start) + " to " + day(r.end));
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
const some = (l) => (l.length > 5 ? l.slice(0, 4).join(", ") + " and " + (l.length - 4) + " more" : list(l));
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const weekend = (d) => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());
const holiday = (p, d) => p.country && !weekend(d) && (v.holidays[p.country] || []).find((h) => h.date === d);
const remove = (label, ask, tap) => { const b = node("button", "c-link x", "Remove"); b.setAttribute("aria-label", label); b.onclick = () => { if (!ask || window.confirm(ask)) tap(b); }; return b; };
function month(m) {
  const box = node("section", "m"), days = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate(), all = [...Array(days).keys()].map((i) => m + "-" + pad(i + 1));
  box.append(node("h3", "", say(m + "-01", { month: "long", year: "numeric" })));
  const marks = node("div", "g d");
  marks.setAttribute("aria-hidden", "true");
  [1, 8, 15, 22, 29].forEach((d) => marks.append(node("span", "", d <= days ? String(d) : "")));
  box.append(marks);
  v.people.forEach((p) => {
    const here = p.days.filter((r) => r.start <= all[days - 1] && r.end >= all[0]);
    if (!here.length) return;
    const who = node("div", "who", p.name);
    who.append(node("span", "", here.map(span).join("; ")));
    const g = node("div", "g");
    g.setAttribute("aria-hidden", "true");
    all.forEach((d) => g.append(node("i", here.some((r) => r.start <= d && d <= r.end) ? "x" : holiday(p, d) ? "h" : weekend(d) ? "e" : "")));
    box.append(who, g);
  });
  const by = {};
  Object.keys(v.holidays).forEach((c) => v.holidays[c].forEach((h) => { if (h.date.startsWith(m) && !weekend(h.date)) { const k = h.date + " " + h.name; (by[k] = by[k] || []).push($("o-country").querySelector('[value="' + c + '"]').textContent); } }));
  const lines = Object.keys(by).sort().map((k) => day(k.slice(0, 10)) + ": " + k.slice(11) + " (" + by[k].join(", ") + ")");
  if (lines.length) box.append(node("p", "hint", "Public holidays. " + lines.join("; ") + "."));
  return box;
}
function draw(d) {
  v = d;
  const own = v.people.find((p) => p.mine), t = v.today, m = v.most, booked = v.people.flatMap((p) => p.days).filter((r) => r.end >= today);
  text("o-now", t.length ? (t.length === v.people.length && t.length > 1 ? "Everyone's off today." : some(t) + (t.length === 1 ? " is" : " are") + " off today.") : v.people.length > 1 ? "Nobody's off today." : "When are you off in 2027?");
  text("o-next", [v.next ? "Next: " + some(v.next.names) + ", from " + day(v.next.start) + "." : "", m ? (m.all ? "You're all off " : "Most people away: ") + span(m) + (m.all ? "." : " (" + some(m.names) + ").") : ""].filter(Boolean).join(" "));
  $("o-who").hidden = !!own;
  $("o-none").hidden = !!own;
  $("o-after").hidden = !own;
  $("o-mine").hidden = !own || !own.days.length;
  $("o-add").textContent = own && own.days.length ? "Add more days" : "Add my days";
  $("o-mine").replaceChildren(...(own ? own.days : []).map((r) => {
    const li = node("li"), w = node("span", "", span(r));
    w.append(node("small", "", r.leave === 1 ? "1 day of leave" : r.leave + " days of leave"));
    li.append(w, remove("Remove " + span(r), "", (b) => act({ action: "drop", id: r.id }, b)));
    return li;
  }));
  const months = [...new Set(booked.flatMap((r) => { const l = []; for (let x = (r.start < today ? today : r.start).slice(0, 7); x <= r.end.slice(0, 7); x = x.slice(5) === "12" ? Number(x.slice(0, 4)) + 1 + "-01" : x.slice(0, 5) + pad(Number(x.slice(5)) + 1)) l.push(x); return l; }))].sort();
  $("o-empty").hidden = !!months.length;
  $("o-key").hidden = !months.length;
  $("o-months").replaceChildren(...months.map(month));
  $("o-people").replaceChildren(...v.people.map((p) => {
    const li = node("li"), w = node("span", "", p.name + (p.mine ? " (you)" : "")), left = p.days.filter((r) => r.end >= today).length;
    w.append(node("small", "", left ? "" : "Nothing booked yet"));
    li.append(w);
    if (p.can_remove) li.append(remove("Remove " + p.name, p.mine ? "Remove yourself and your days?" : "Remove " + p.name + " and their days?", (b) => act({ action: "remove", id: p.id }, b)));
    return li;
  }));
  $("o-end").hidden = !v.owner;
  text("o-text", v.share_text);
  const l = shareLinks(v.share_text);
  $("o-wa").href = l.whatsapp;
  $("o-sms").href = l.sms;
}
async function act(body, button) {
  button.disabled = true;
  $("o-say").textContent = "";
  let done = false;
  try { const d = await call("/" + O.token, Object.assign({ today }, body)); if (d.ended) location.href = "/whos-off"; else draw(d); done = true; }
  catch (e) { if (e.status === 404 && body.action !== "drop" && body.action !== "remove") location.reload(); $("o-say").textContent = e.message; }
  button.disabled = false;
  return done;
}
const joined = () => v.people.some((p) => p.mine);
$("o-from").min = $("o-to").min = today;
$("o-from").onchange = () => { const f = $("o-from").value; $("o-to").min = f || today; if (f && (!$("o-to").value || $("o-to").value < f)) $("o-to").value = f; };
$("o-add").onclick = async () => {
  const who = joined() ? {} : mine(), start = $("o-from").value, end = $("o-to").value;
  if (!who) return;
  if (!start || !end) { $("o-say").textContent = "Pick the first and the last day."; $(start ? "o-to" : "o-from").focus(); return; }
  const first = !joined();
  if (await act(Object.assign({ action: "add", start, end }, who), $("o-add"))) { $("o-from").value = $("o-to").value = ""; $("o-to").min = today; if (first) $("o-after").scrollIntoView({ block: "center" }); }
};
$("o-none").onclick = async () => { const who = mine(); if (who) await act(Object.assign({ action: "add" }, who), $("o-none")); };
$("o-end").onclick = () => { if (window.confirm("Delete this page and everyone's days? This can't be undone.")) act({ action: "end" }, $("o-end")); };
$("o-wa").onclick = $("o-sms").onclick = () => count("shared");
$("o-native").hidden = !navigator.share;
$("o-native").onclick = () => navigator.share({ text: v.share_text }).then(() => count("shared")).catch(() => {});
$("o-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(v.share_text); $("o-copy").textContent = "Copied"; setTimeout(() => { $("o-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", v.share_text); }
  count("shared");
};
// Each calendar's address has a random code of its own, so calendars can be counted without knowing whose they are.
const K = "swish_off_feed:" + O.token;
let feed = kept(K);
if (!/^[0-9a-f]{8}$/.test(feed || "")) { feed = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join(""); keep(K, feed); }
const address = O.link + ".ics?s=" + feed + (/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(ref || "") ? "&ref=" + ref : ""), webcal = address.replace(/^https?:/, "webcal:");
$("k-apple").href = webcal;
$("k-google").href = "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(webcal);
$("k-outlook").href = "https://outlook.live.com/calendar/0/addfromweb?url=" + encodeURIComponent(address) + "&name=" + encodeURIComponent(O.name);
const look = () => call("/" + O.token, { today }).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
draw(v);
look();
count("link");
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["Do people need an account?", "No. They open the link in a browser, type a first name and pick their dates."],
  ["Does it know public holidays?", `Yes, for 2027 in ${and(COUNTRIES.map((c) => c.name))}. Each person picks where they live, so a team in several countries sees who has which day off.`],
  ["Who can see it, and who can change it?", "Everyone with the link sees the names and dates, so keep it inside the group. You can only change your own days, in the browser you added them in. Whoever made the page can remove people and delete it."],
  ["Can I see it in my own calendar?", "Yes. Add it once to Google, Apple or Outlook, and days people add later turn up by themselves."],
  ["Is it for approving leave?", "No. It only shows who's away when. There's no place to give a reason, and it doesn't count how much leave anyone has left."],
  ["How long does it last?", "As long as someone uses it. After 120 days without a visit or a calendar that reads it, it's deleted."],
];
// The example on the front page: one month, three people.
const EXAMPLE: [string, string, number, number][] = [["Maya", "Aug 2 to 13", 2, 13], ["Jo", "Aug 9 to 20", 9, 20], ["Sam", "Aug 27 to 30", 27, 30]];

export function whosOffMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const strip = (a: number, b: number) => `<div class="g" aria-hidden="true">${Array.from({ length: 31 }, (_, i) => `<i class="${i + 1 >= a && i + 1 <= b ? "x" : [0, 6].includes(new Date(Date.UTC(2027, 7, i + 1)).getUTCDay()) ? "e" : ""}"></i>`).join("")}</div>`;
  return `${head(origin, "/whos-off", "Team holiday calendar 2027: see who's off when, with one link \u00b7 Swish", `One link where your team, family or friends add the days they're off in 2027. See who's away when, with public holidays in ${COUNTRIES.length} countries. Free, no account.`, `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}
<style>${styles}${more}</style>`, "og-whos-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Who's off when?</h1>
  <p class="lede">${gone ? "That link doesn't work any more. These pages are deleted after 120 days without use, or by whoever made them. You can make a new one here." : "One link for your team, family or friends. Everyone adds the days they're off in 2027, and you all see who's away when."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="w">
    ${nameField}${countryField}
    <label for="o-title">What's the group called? (optional)</label><input id="o-title" maxlength="${OFF_TITLE_MAX}" placeholder="Design team" autocomplete="off">
    <button class="c-btn primary big" id="o-make">Make the page</button>
    <p id="o-say" role="alert"></p>
    <p class="hint">Free, no account. You add your dates on the next page.</p>
  </div>
  <h2>For example</h2>
  <section class="m" style="margin-top:0"><h3>August 2027</h3><div class="g d" aria-hidden="true"><span>1</span><span>8</span><span>15</span><span>22</span><span>29</span></div>${EXAMPLE.map(([name, when, a, b]) => `<div class="who">${name}<span>${when}</span></div>${strip(a, b)}`).join("")}</section>
  <p>Most people away: Aug 9 to 13 (Maya and Jo).</p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Going away together? <a href="/which-days">Find the dates that work for everyone</a>. Not booked yet? <a href="/time-off?ref=whosoff">See which days get you the most time off</a>. Friends abroad? <a href="/days-off?ref=whosoff">See the public holidays you share</a>. Same group, for fun: <a href="/sealed?ref=whosoff">seal your 2027 predictions until New Year's Eve</a>.</p>
  ${feedbackHtml("plan", "whosoff-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("whosoff")}
${BROWSER_JS}
$("o-make").onclick = async () => {
  const who = mine();
  if (!who) return;
  $("o-make").disabled = true;
  $("o-say").textContent = "";
  try { location.href = "/whos-off/" + (await call("", Object.assign({ title: $("o-title").value.trim() }, who))).token + (ref ? "?ref=" + encodeURIComponent(ref) : ""); } catch (e) { $("o-say").textContent = e.message; }
  $("o-make").disabled = false;
};
count("home");
})();
</script>
</main></body></html>`;
}

// Lines for the calendar; index.ts folds them. changed: when each stretch was last changed, by its id.
export function whosOffIcs(origin: string, d: OffLink, people: Off[], changed: Map<number, number>): string[] {
  const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, ""), plain = (day: string) => day.replace(/-/g, ""), link = `${origin}/whos-off/${d.token}`, name = `Who's off${d.title ? `: ${d.title}` : ""}`;
  const entry = (id: string, at: number, start: string, end: string, summary: string, text: string) => [
    "BEGIN:VEVENT", `UID:off-${d.token}-${id}@swish.vibe-research.net`, `DTSTAMP:${z(at)}`, `DTSTART;VALUE=DATE:${plain(start)}`, `DTEND;VALUE=DATE:${plain(nextDay(end))}`,
    "TRANSP:TRANSPARENT", `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(text)}`, `URL:${link}`, "END:VEVENT"];
  const live = (c: Country) => people.filter((p) => p.country === c).map((p) => p.name);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Who's off//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `NAME:${icsText(name)}`, `X-WR-CALNAME:${icsText(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    ...people.flatMap((p) => p.days.flatMap((r) => entry(String(r.id), changed.get(r.id) ?? d.created_at, r.start, r.end, `${p.name} is off`, `See everyone, or add your own days: ${link}`))),
    ...COUNTRIES.filter((c) => live(c).length).flatMap((c) => c.days.filter((h) => ![0, 6].includes(new Date(h.date).getUTCDay()))
      .flatMap((h, i) => entry(`${c.slug}-${h.date}-${i}`, d.created_at, h.date, h.date, `Public holiday in ${c.name}: ${h.name}`, `For ${and(live(c))}.${h.note ? ` Note: ${h.note}.` : ""}`))),
    "END:VCALENDAR",
  ];
}
