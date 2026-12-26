// /which-days: "Find the dates that work for everyone." One calendar, everyone taps the whole days they can make, and it says which day,
// weekend or run of days suits the most people. Polls (/g/) ask about five times at most; this is for a trip that could be any time in two months.
//
// Everyone with the link sees first names and days. Whoever made it picks the dates, and then everyone can add them to their calendar.
// index.ts keeps it (whichDaysView). Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";
import { DAYS_JS } from "./which-days-js";

export const DATES_TITLE_MAX = 60, DATES_MAX_DAYS = 186, DATES_MAX_LENGTH = 14, DATES_MAX_PEOPLE = 50;
export type DatesLink = { token: string; title: string | null; first: string; last: string; length: number; weekend: number; picked: string | null; owner_hash: string; created_at: number };
export type DatesView = {
  title: string | null; first: string; last: string; length: number; weekend: boolean; picked: string | null; owner: boolean;
  people: { id: number; name: string; days: string; mine: boolean; can_remove: boolean }[];
};
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
export const lastDay = (first: string, length: number) => new Date(Date.parse(first) + (length - 1) * 86400000).toISOString().slice(0, 10);

const more = `
.f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; min-height: 46px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.cal h3 { font-size: 16px; margin: 20px 0 6px; }
.cal .g { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.cal button { font: inherit; font-size: 15px; min-width: 0; min-height: 44px; padding: 0; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); cursor: pointer; font-variant-numeric: tabular-nums; position: relative; user-select: none; }
.cal button.w { border: 0; min-height: 34px; font-size: 13px; color: var(--muted); background: none; text-decoration: underline; text-underline-offset: 3px; }
.cal button[aria-pressed=true] { background: var(--text); color: var(--bg); border-color: var(--text); font-weight: 600; }
.cal button.top { outline: 2px solid var(--text); outline-offset: 1px; }
.cal button:disabled { opacity: .3; cursor: default; }
.cal button i { position: absolute; left: 0; right: 0; bottom: 3px; font-size: 10px; line-height: 1; font-style: normal; font-weight: 400; opacity: .75; }
.b-top { list-style: none; padding: 0; margin: 14px 0 0; }
.b-top li { display: flex; gap: 12px; align-items: center; padding: 10px 14px; margin: 0 0 8px; border-radius: 10px; background: var(--soft); min-height: 48px; box-sizing: border-box; }
.b-top li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.b-top small { display: block; font-size: 13px; opacity: .75; }
.b-top button { font: inherit; background: none; border: 0; color: inherit; text-decoration: underline; min-height: 44px; padding: 0 4px; cursor: pointer; }
.box { border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 26px 0; }
.box h2 { margin-top: 0; }
.box .f-box { margin: 0; }
#d-say { min-height: 1.4em; margin: 10px 0 0; }
`;

const LENGTHS = `<option value="1">One day</option><option value="w">A weekend</option>${Array.from({ length: DATES_MAX_LENGTH - 1 }, (_, i) => `<option value="${i + 2}">${i + 2} days in a row</option>`).join("")}`;

const COMMON_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_dates");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_dates", me);
}
$("d-name").value = kept("swish_dates_name") || "";
const pad = (n) => String(n).padStart(2, "0"), iso = (t) => t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()), today = iso(new Date());
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
async function call(path, body) {
  const r = await fetch("/api/which-days" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
${DAYS_JS}
let monday = false;
try { const l = new Intl.Locale(navigator.language); monday = (l.getWeekInfo ? l.getWeekInfo() : l.weekInfo).firstDay === 1; } catch (e) {}
const WEEK = monday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6], NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], weekday = (d) => new Date(d).getUTCDay();
// The calendar. on: the days you can make. counts(day) says how many others can, tops(day) if it's in the best dates.
function calendar(first, last, on, changed, counts, tops) {
  const days = daysFrom(first, last), cells = {}, box = $("d-cal");
  let paint = null;
  const show = (d) => {
    const b = cells[d], n = counts ? counts(d) : null;
    b.setAttribute("aria-pressed", on.has(d));
    b.setAttribute("aria-label", short(d) + (n ? ", " + n + " can" : ""));
    b.classList.toggle("top", !!tops && tops(d));
    b.replaceChildren(document.createTextNode(Number(d.slice(8))));
    if (n) b.append(node("i", "", n));
  };
  const set = (l, want) => { l.forEach((d) => { if (want) on.add(d); else on.delete(d); show(d); }); changed(); };
  const live = days.filter((d) => d >= today);
  box.replaceChildren();
  for (const m of [...new Set(days.map((d) => d.slice(0, 7)))]) {
    const grid = node("div", "g"), l = days.filter((d) => d.slice(0, 7) === m), open = l.filter((d) => d >= today);
    WEEK.forEach((w) => {
      const b = node("button", "w", NAMES[w]), all = open.filter((d) => weekday(d) === w);
      b.setAttribute("aria-label", "Every " + NAMES[w] + " this month");
      b.onclick = () => set(all, all.some((d) => !on.has(d)));
      grid.append(b);
    });
    l.forEach((d, i) => {
      const b = cells[d] = node("button");
      if (!i) b.style.gridColumnStart = WEEK.indexOf(weekday(d)) + 1;
      b.disabled = d < today;
      b.dataset.d = d;
      b.onclick = (e) => { if (paint === null || e.detail === 0) set([d], !on.has(d)); paint = null; };
      // With a mouse you can also drag over days. On a phone that has to stay scrolling.
      b.onpointerdown = (e) => { if (e.pointerType === "mouse" && e.button === 0) { paint = !on.has(d); set([d], paint); } };
      b.onpointerenter = (e) => { if (e.pointerType === "mouse" && paint !== null && e.buttons === 1) set([d], paint); };
      grid.append(b);
      show(d);
    });
    box.append(node("h3", "", new Date(m + "-01").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })), grid);
  }
  window.addEventListener("pointerup", () => setTimeout(() => { paint = null; }, 0));
  $("d-weekends").onclick = () => { const l = live.filter((d) => weekday(d) === 0 || weekday(d) === 6); set(l, l.some((d) => !on.has(d))); };
  $("d-all").onclick = () => set(live, live.some((d) => !on.has(d)));
  return { redraw: () => days.forEach(show), text: () => days.map((d) => (on.has(d) ? "1" : "0")).join("") };
}`;
const TOOLS = `<div class="f-row"><button class="f-btn" id="d-weekends">All weekends</button><button class="f-btn" id="d-all">Every day</button></div>`;

const FAQ: [string, string][] = [
  ["How is this different from When2meet?", "When2meet is a grid of hours, made for meetings. This is a calendar of whole days, for trips, visits and days out. It can look for a weekend, or for several days in a row that everyone can make."],
  ["Do my friends need an account?", "No, and neither do you. They open the link, tap the days they can make and type a first name."],
  ["How far ahead can we look?", "Up to 6 months on one calendar, and up to a year from now."],
  ["What if no date suits everyone?", "You see the dates that suit the most people, and who can't make each of them."],
  ["What happens when we've decided?", "Whoever made the link picks the dates. The page then shows them at the top, with a calendar file for everyone."],
  ["Who can see it?", "Everyone with the link sees the first names and the days, so keep it in the group. You can remove yourself, and whoever made it can remove anyone or delete it. It's deleted 30 days after the last day on the calendar."],
];

export function whichDaysMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/which-days", "Find the dates that work for everyone: a date poll for whole days, free, no sign-up \u00b7 Swish", "Like When2meet, but for whole days. Everyone taps the days they can make on one calendar, and you see the day, weekend or week that suits the most people. Free, no account.", `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}\n<style>${styles}${more}</style>`, "og-which-days")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Find the dates that work for everyone</h1>
  <p class="lede">${gone ? "That link doesn't work any more. Calendars are deleted 30 days after their last day, or by whoever made them. You can make a new one here." : "Tap the days you can make, then send the link. Everyone adds theirs, and you see which dates suit the most people."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box">
    <label for="d-length">How long is it?</label><select id="d-length">${LENGTHS}</select>
    <div class="two"><div><label for="d-first">Any time from</label><input id="d-first" type="date"></div><div><label for="d-last">until</label><input id="d-last" type="date"></div></div>
  </div>
  <h2>Which days can you make?</h2>
  ${TOOLS}
  <div class="cal" id="d-cal"></div>
  <p class="muted" id="d-count" role="status"></p>
  <div class="box">
    <h2>Now ask the others</h2>
    <div class="f-box">
      <label for="d-title">What's it for? (optional)</label><input id="d-title" maxlength="${DATES_TITLE_MAX}" placeholder="Cabin trip" autocomplete="off">
      <label for="d-name">Your first name</label><input id="d-name" autocomplete="given-name" maxlength="60">
      <button class="f-btn primary big" id="d-make">Get the link</button>
    </div>
    <p id="d-say" role="alert"></p>
    <p class="muted">Free, no account for you or for them.</p>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Already know the day, but not the time? <a href="/plan/find-a-time-with-friends">Ask about a few times instead</a>. Friends in other countries? <a href="/days-off">See the days off you share</a>.</p>
  ${feedbackHtml("plan", "which-days-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("whichdays")}
${COMMON_JS}
const on = new Set();
let cal;
const say = (t) => { $("d-say").textContent = t; };
function draw() {
  const a = $("d-first").value, b = $("d-last").value;
  if (!a || !b || b < a || a < today) return;
  if (daysFrom(a, b).length > ${DATES_MAX_DAYS}) { $("d-last").value = plus(a, ${DATES_MAX_DAYS - 1}); return draw(); }
  [...on].forEach((d) => { if (d < a || d > b) on.delete(d); });
  cal = calendar(a, b, on, () => { $("d-count").textContent = on.size === 1 ? "1 day." : on.size + " days."; if (on.size) count("marked"); });
}
$("d-first").min = today;
$("d-first").value = today; $("d-last").value = plus(today, 60);
$("d-first").onchange = () => { if ($("d-first").value < today) $("d-first").value = today; if ($("d-last").value < $("d-first").value) $("d-last").value = plus($("d-first").value, 60); draw(); };
$("d-last").onchange = draw;
$("d-make").onclick = async () => {
  const name = $("d-name").value.trim(), long = $("d-length").value;
  if (!cal || $("d-last").value < $("d-first").value) return say("Pick a last day that comes after the first.");
  if (!on.size) return say("Tap the days you can make first.");
  if (!name) { say("Add your first name."); $("d-name").focus(); return; }
  keep("swish_dates_name", name);
  $("d-make").disabled = true;
  say("");
  try {
    const d = await call("", { name, title: $("d-title").value.trim(), first: $("d-first").value, last: $("d-last").value, length: long === "w" ? 2 : Number(long), weekend: long === "w", days: cal.text() });
    location.href = "/which-days/" + d.token + (ref ? "?ref=" + encodeURIComponent(ref) : "");
  } catch (e) { say(e.message); }
  $("d-make").disabled = false;
};
draw();
count("home");
})();
</script>
</main></body></html>`;
}

export function whichDaysPage(origin: string, d: DatesLink, v: DatesView): string {
  const path = `/which-days/${d.token}`, name = d.title ?? "Which days can you make?", end = d.picked && lastDay(d.picked, d.length), when = d.picked && end ? (d.picked === end ? day(d.picked) : `${day(d.picked)} to ${day(end)}`) : "";
  const cfg = JSON.stringify({ token: d.token, link: origin + path, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, d.title ? (when ? `${d.title}: ${when}` : `${d.title}: which days can you make?`) : when ? `It's settled: ${when}` : name, when ? "See the dates and add them to your calendar." : "Tap the days you can make. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-which-days")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(name)}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="d-head" role="status"></p>
  <p class="muted" id="d-sub"></p>
  <div class="f-row" id="d-done" hidden><a class="f-btn primary" id="d-ics">Add to my calendar</a><button class="f-btn" id="d-unpick" hidden>Pick other dates</button></div>
  <ul class="b-top" id="d-top"></ul>
  <h2 id="d-ask">Which days can you make?</h2>
  ${TOOLS}
  <div class="cal" id="d-cal"></div>
  <p class="muted">Black is you. The small number is how many people can make it. Outlined days are the best so far.</p>
  <div class="f-box"><label for="d-name">Your first name</label><input id="d-name" autocomplete="given-name" maxlength="60"><button class="f-btn primary big" id="d-save">Add my days</button></div>
  <p id="d-say" role="alert"></p>
  <div id="d-share">
    <h2>Send it to the others</h2>
    <p class="f-msg" id="d-msg" style="margin-top:0"></p>
    <div class="f-row"><button class="f-btn primary" id="d-native" hidden>Share\u2026</button><a class="f-btn" id="d-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="d-sms">Messages</a><button class="f-btn" id="d-copy">Copy</button></div>
  </div>
  <h2>Who's answered</h2>
  <ul class="f-list" id="d-people"></ul>
  <p class="muted">Everyone with this link sees the names and days. Deleted 30 days after the last day on the calendar.</p>
  <button class="f-link" id="d-end" hidden>Delete this for everyone</button>
  <p><a href="/which-days?ref=whichdays">Find dates for something else</a></p>
  ${feedbackHtml("plan", "which-days", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const D = ${cfg};
${countJs("whichdays")}
${COMMON_JS}
${SHARE_LINKS_JS}
let v = D.view, top = [], dirty = false;
const on = new Set(), days = daysFrom(v.first, v.last), at = (d) => days.indexOf(d);
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
const end = () => plus(v.picked, v.length - 1), inside = (d, x) => x.start <= d && d <= x.end;
// The person looking isn't counted from the server but from what's on the screen, so the numbers move as they tap.
const others = () => v.people.filter((p) => !p.mine);
const cal = calendar(v.first, v.last, on, () => { dirty = true; numbers(); count("marked"); }, (d) => others().filter((p) => p.days[at(d)] === "1").length + (on.has(d) ? 1 : 0), (d) => (v.picked ? inside(d, { start: v.picked, end: end() }) : top.some((x) => x.can.length === top[0].can.length && x.can.length > 1 && inside(d, x))));
let busy = false;
function numbers() {
  if (busy) return;
  busy = true;
  requestAnimationFrame(() => {
    busy = false;
    const mine = v.people.find((p) => p.mine), all = others().concat(on.size || mine ? [{ name: mine ? mine.name : "You", days: cal.text() }] : []);
    top = best(all, v.first, v.length, v.weekend, today);
    cal.redraw();
    const t = top[0], long = v.weekend ? "weekend" : v.length > 1 ? v.length + " days in a row" : "day";
    if (v.picked) { text("d-head", "It's settled: " + span(v.picked, end())); text("d-sub", ""); }
    else if (!t) { text("d-head", "No " + long + " yet"); text("d-sub", "Nobody has marked " + (v.length > 1 ? "enough days in a row." : "a day.")); }
    else { text("d-head", (all.length > 1 && t.can.length === all.length ? "Everyone can: " : "Best so far: ") + span(t.start, t.end)); text("d-sub", all.length < 2 ? "Only one person has answered." : t.not.length ? t.can.length + " of " + all.length + ". Can't: " + list(t.not) + "." : all.length === 2 ? "Both of you." : "All " + all.length + " of you."); }
    $("d-top").replaceChildren(...(v.picked || all.length < 2 ? [] : top).map((x) => {
      const li = node("li"), s = node("span", "", span(x.start, x.end));
      s.append(node("small", "", x.not.length ? x.can.length + " of " + all.length + ". Can't: " + list(x.not) : "Everyone can"));
      li.append(s);
      if (v.owner && !dirty) { const b = node("button", "", "Pick"); b.setAttribute("aria-label", "Pick " + span(x.start, x.end)); b.onclick = () => act({ action: "pick", start: x.start }, b); li.append(b); }
      return li;
    }));
  });
}
function draw(d) {
  v = d;
  const mine = v.people.find((p) => p.mine);
  if (!dirty) { on.clear(); if (mine) days.forEach((x, i) => { if (mine.days[i] === "1") on.add(x); }); }
  if (mine && document.activeElement !== $("d-name")) $("d-name").value = mine.name;
  text("d-save", mine ? "Save my days" : "Add my days");
  $("d-done").hidden = !v.picked;
  $("d-ics").href = "/which-days/" + D.token + ".ics";
  $("d-unpick").hidden = $("d-end").hidden = !v.owner;
  text("d-ask", mine ? "Your days" : "Which days can you make?");
  const say = (v.title ? v.title + ": " : "") + (v.picked ? "it's " + span(v.picked, end()) + ". Add it to your calendar: " : "which days can you make? Tap them here, no sign-up: ") + D.link;
  text("d-msg", say[0].toUpperCase() + say.slice(1));
  const l = shareLinks($("d-msg").textContent);
  $("d-wa").href = l.whatsapp;
  $("d-sms").href = l.sms;
  $("d-people").replaceChildren(...v.people.map((p) => {
    const li = node("li"), n = node("span", "n", p.name + (p.mine ? " (you)" : "")), k = p.days.split("1").length - 1;
    n.append(node("small", "", k === 1 ? "1 day" : k + " days"));
    li.append(n);
    if (p.can_remove) { const x = node("button", "", "\\u00d7"); x.setAttribute("aria-label", "Remove " + p.name); x.onclick = () => { if (window.confirm("Remove " + p.name + "?")) act({ action: "remove", id: p.id }, x); }; li.append(x); }
    return li;
  }));
  numbers();
}
async function act(body, button) {
  button.disabled = true;
  $("d-say").textContent = "";
  let done = false;
  try { const d = await call("/" + D.token, body); if (d.ended) location.href = "/which-days"; else { if (body.action === "save" || body.action === "remove") dirty = false; draw(d); } done = true; }
  catch (e) { if (e.status === 404) location.reload(); $("d-say").textContent = e.message; }
  button.disabled = false;
  return done;
}
$("d-save").onclick = async () => {
  const name = $("d-name").value.trim(), first = !v.people.some((p) => p.mine);
  if (!name) { $("d-say").textContent = "Add your first name."; $("d-name").focus(); return; }
  keep("swish_dates_name", name);
  if (!(await act({ action: "save", name, days: cal.text() }, $("d-save")))) return;
  $("d-say").textContent = "Saved.";
  if (first) $("d-head").scrollIntoView({ block: "center" });
};
$("d-unpick").onclick = () => act({ action: "unpick" }, $("d-unpick"));
$("d-end").onclick = () => { if (window.confirm("Delete this and everyone's days? This can't be undone.")) act({ action: "end" }, $("d-end")); };
$("d-wa").onclick = $("d-sms").onclick = () => count("shared");
$("d-native").hidden = !navigator.share;
$("d-native").onclick = () => navigator.share({ text: $("d-msg").textContent }).then(() => count("shared")).catch(() => {});
$("d-copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("d-msg").textContent); $("d-copy").textContent = "Copied"; setTimeout(() => { $("d-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", $("d-msg").textContent); }
  count("shared");
};
const look = () => call("/" + D.token, {}).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
draw(v);
look();
count("link");
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

// The settled dates, for a calendar; index.ts folds the lines.
export function whichDaysIcs(origin: string, d: DatesLink, picked: string, at: number): string[] {
  const plain = (s: string) => s.replace(/-/g, ""), link = `${origin}/which-days/${d.token}`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Which days//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:dates-${d.token}@swish.vibe-research.net`, `DTSTAMP:${new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, "")}`, `DTSTART;VALUE=DATE:${plain(picked)}`, `DTEND;VALUE=DATE:${plain(lastDay(picked, d.length + 1))}`,
    `SUMMARY:${icsText(d.title ?? "Our dates")}`, `DESCRIPTION:${icsText(`Who's coming: ${link}`)}`, `URL:${link}`, "END:VEVENT", "END:VCALENDAR",
  ];
}
