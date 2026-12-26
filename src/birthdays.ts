// /birthdays: "What day is your birthday in 2027?" answered on the spot, then one link where a group keeps everyone's. The link is a calendar
// to subscribe to, and two weeks before each birthday it asks if you want to plan something, which is the normal group poll.
//
// Everyone with the link sees first names, days and months. We never ask for the year. index.ts keeps it (birthdaysView).
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { feedDays } from "./birthday-days";
import { BIRTHDAY_JS } from "./birthday-js";
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";

export const BIRTHDAYS_MAX_PEOPLE = 100, BIRTHDAYS_TITLE_MAX = 60;
export type BirthdayLink = { token: string; title: string | null; owner_hash: string; created_at: number; last_used_at: number };
export type BirthdayRow = { id: number; name: string; month: number; day: number; person_hash: string | null; added_by: string; changed_at: number };
export type BirthdaysView = { title: string | null; owner: boolean; me: number | null; share_text: string; people: { id: number; name: string; month: number; day: number; mine: boolean; can_remove: boolean }[] };
export const birthdaysShareText = (title: string | null, link: string) => `${title ? `${title}: when` : "When"}'s your birthday? Add it once and we'll all have it in our calendars: ${link}`;

const more = `
.f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; min-height: 46px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.two { display: grid; grid-template-columns: 3fr 2fr; gap: 10px; }
.f-list .b-plan { opacity: 1; text-decoration: underline; min-width: 44px; min-height: 44px; margin: 0; padding: 0 4px; }
#b-say { min-height: 1.4em; margin: 10px 0 0; }
.box { border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 22px 0; }
.box h2 { margin-top: 0; }
.box .f-box { margin: 0; }
`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateFields = (id: string, label: string) => `<div class="two"><div><label for="${id}-m">${label}</label><select id="${id}-m"><option value="">Month</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("")}</select></div>
      <div><label for="${id}-d">Day</label><select id="${id}-d"><option value="">Day</option>${Array.from({ length: 31 }, (_, i) => `<option>${i + 1}</option>`).join("")}</select></div></div>`;
const widget = (heading: string) => groupLinkWidget({ what: "Birthday dinner", ref: "birthdays", days: "evenings", hour: 19, minutes: 120, oneField: true, heading, intro: "Get a link for the group chat. Everyone taps the evenings they can make, with no app and no account." });

// A random code that marks this browser, so it can change its own birthday, and the name and date typed last time.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_birthdays");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_birthdays", me);
}
$("b-name").value = kept("swish_birthdays_name") || "";
const pad = (n) => String(n).padStart(2, "0"), now = new Date(), today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
const say = (d, o) => new Date(d).toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, o)), short = (d) => say(d, { weekday: "short", month: "short", day: "numeric" });
const away = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days");
async function call(path, body) {
  const r = await fetch("/api/birthdays" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
const missing = (id, words) => { $("b-say").textContent = words; $(id).focus(); return null; };
function entry(id, whose) {
  const name = $(id + "-name").value.trim(), month = Number($(id + "-m").value), day = Number($(id + "-d").value);
  if (!name) return missing(id + "-name", "Add " + whose + " first name.");
  if (!month || !day) return missing(month ? id + "-d" : id + "-m", "Pick the month and the day.");
  return { name, month, day };
}
function suggest(on, lead) {
  const starts = nights(on, today).map((d) => { const p = d.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2], 19); });
  document.dispatchEvent(new CustomEvent("swish:suggest", { detail: { starts, minutes: 120, lead, dated: true } }));
}
document.addEventListener("swish:link-made", () => count("poll"));
${BIRTHDAY_JS}`;

export function birthdaysPage(origin: string, d: BirthdayLink, v: BirthdaysView): string {
  const path = `/birthdays/${d.token}`, name = d.title ? `Birthdays: ${d.title}` : "When's your birthday?";
  const cfg = JSON.stringify({ token: d.token, link: origin + path, name: d.title ? name : "Birthdays", view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, name, "Add yours once, and everyone here has it in their calendar. Day and month only. No app, no account.", `<meta name="robots" content="noindex">\n<style>${widgetStyles}${styles}${more}</style>`, "og-birthdays")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(d.title ? `${d.title}: birthdays` : "Our birthdays")}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="b-head" role="status"></p>
  <p class="muted" id="b-sub"></p>
  <ul class="f-list" id="b-list"></ul>
  <div id="b-poll" hidden>${widget("Which evening works?")}</div>
  <div class="f-box" id="b-join">
    <label for="b-name">Your first name</label><input id="b-name" autocomplete="given-name" maxlength="60">
    ${dateFields("b", "Your birthday")}
    <button class="f-btn primary big" id="b-add">Add my birthday</button>
    <p class="muted" style="margin-top:10px">Everyone with this link sees your name, the day and the month. We don't ask for the year. Already on the list? Type the same name.</p>
  </div>
  <p id="b-say" role="alert"></p>
  <div id="b-mine" hidden>
    <details id="b-more"><summary>Add someone yourself</summary>
      <div class="f-box" style="margin:0"><label for="o-name">Their first name</label><input id="o-name" maxlength="60" autocomplete="off">
      ${dateFields("o", "Their birthday")}
      <div class="f-row"><button class="f-btn" id="o-add">Add them</button></div></div>
    </details>
    <h2>Send it to the others</h2>
    <p class="f-msg" id="b-msg" style="margin-top:0"></p>
    <div class="f-row"><button class="f-btn primary" id="b-native" hidden>Share\u2026</button><a class="f-btn" id="b-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="b-sms">Messages</a><button class="f-btn" id="b-copy">Copy</button></div>
  </div>
  <h2>In your calendar</h2>
  <p>Add it once. Birthdays people add later turn up by themselves, within hours or a day or so, and two weeks before each one there's a line that asks if you want to plan something.</p>
  <div class="f-row"><a class="f-btn" id="k-google" target="_blank" rel="noopener">Google</a><a class="f-btn" id="k-apple">Apple</a><a class="f-btn" id="k-outlook" target="_blank" rel="noopener">Outlook</a></div>
  <p class="muted" style="margin-top:22px">Deleted after 180 days without use. A calendar that has it counts as use.</p>
  <button class="f-link" id="b-end" hidden>Delete this page for everyone</button>
  <p><a href="/birthdays?ref=birthdays">Make one for another group</a></p>
  ${feedbackHtml("plan", "birthdays", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const B = ${cfg};
${countJs("birthdays")}
${BROWSER_JS}
${SHARE_LINKS_JS}
let v = B.view;
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
function plan(p) {
  $("b-poll").hidden = false;
  $("w-title").value = "Dinner for " + p.name + "'s birthday";
  suggest(p.on, "It's on " + short(p.on) + ". ");
  if (!$("w-name").value) $("w-name").value = $("b-name").value;
  $("b-poll").scrollIntoView({ block: "center" });
  count("plan");
}
const coming = () => v.people.map((p) => Object.assign({}, p, { on: nextBirthday(p.month, p.day, today) })).sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.id - b.id));
function draw(d) {
  v = d;
  const all = coming(), own = all.find((p) => p.mine), next = all.filter((p) => p.on === all[0].on), days = all.length ? daysTo(all[0].on, today) : 0;
  text("b-head", !all.length ? "Nobody's here yet." : days ? "Next up: " + list(next.map((p) => p.name)) + "." : "Happy birthday, " + list(next.map((p) => p.name)) + "!");
  text("b-sub", days ? short(all[0].on) + ", " + away(days) + "." : "");
  $("b-list").replaceChildren(...all.map((p) => {
    const li = node("li"), n = node("span", "n", p.name + (p.mine ? " (you)" : "")), b = node("button", "b-plan", "Plan");
    n.append(node("small", "", short(p.on) + ", " + away(daysTo(p.on, today))));
    b.setAttribute("aria-label", "Plan something for " + p.name + "'s birthday");
    b.onclick = () => plan(p);
    li.append(n, b);
    if (p.can_remove) {
      const x = node("button", "", "\\u00d7");
      x.setAttribute("aria-label", "Remove " + p.name);
      x.onclick = () => { if (window.confirm("Remove " + p.name + "?")) act({ action: "remove", id: p.id }, x); };
      li.append(x);
    }
    return li;
  }));
  $("b-join").hidden = !!own;
  $("b-mine").hidden = !own && !v.owner;
  $("b-end").hidden = !v.owner;
  text("b-msg", v.share_text);
  const l = shareLinks(v.share_text);
  $("b-wa").href = l.whatsapp;
  $("b-sms").href = l.sms;
}
async function act(body, button) {
  button.disabled = true;
  $("b-say").textContent = "";
  let done = false;
  try { const d = await call("/" + B.token, body); if (d.ended) location.href = "/birthdays"; else draw(d); done = true; }
  catch (e) { if (e.status === 404 && body.action !== "remove") location.reload(); $("b-say").textContent = e.message; }
  button.disabled = false;
  return done;
}
$("b-add").onclick = async () => {
  const p = entry("b", "your");
  if (!p) return;
  keep("swish_birthdays_name", p.name);
  if (await act(Object.assign({ action: "join" }, p), $("b-add"))) $("b-mine").scrollIntoView({ block: "center" });
};
$("o-add").onclick = async () => {
  const p = entry("o", "their");
  if (p && (await act(Object.assign({ action: "add" }, p), $("o-add")))) { $("o-name").value = $("o-m").value = $("o-d").value = ""; $("o-name").focus(); }
};
$("b-end").onclick = () => { if (window.confirm("Delete this page and everyone's birthdays? This can't be undone.")) act({ action: "end" }, $("b-end")); };
$("b-wa").onclick = $("b-sms").onclick = () => count("shared");
$("b-native").hidden = !navigator.share;
$("b-native").onclick = () => navigator.share({ text: v.share_text }).then(() => count("shared")).catch(() => {});
$("b-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(v.share_text); $("b-copy").textContent = "Copied"; setTimeout(() => { $("b-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", v.share_text); }
  count("shared");
};
// Each calendar's address has a random code of its own, so calendars can be counted without knowing whose they are.
const K = "swish_birthdays_feed:" + B.token;
let feed = kept(K);
if (!/^[0-9a-f]{8}$/.test(feed || "")) { feed = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join(""); keep(K, feed); }
const address = B.link + ".ics?s=" + feed + (/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(ref || "") ? "&ref=" + ref : ""), webcal = address.replace(/^https?:/, "webcal:");
$("k-apple").href = webcal;
$("k-google").href = "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(webcal);
$("k-outlook").href = "https://outlook.live.com/calendar/0/addfromweb?url=" + encodeURIComponent(address) + "&name=" + encodeURIComponent(B.name);
const look = () => call("/" + B.token, {}).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
// The line in the calendar leads to #plan-<number>: straight to that person's evening.
const asked = () => { const p = coming().find((x) => location.hash === "#plan-" + x.id); if (p) plan(p); };
draw(v);
look().then(asked);
count("link");
window.addEventListener("hashchange", asked);
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["Do people need an account?", "No. They open the link in a browser, type a first name and pick a day and a month."],
  ["Do you ask for the year?", "No. There's no place for it, so nobody's age is shown or kept."],
  ["Which calendars does it work with?", "Google, Apple and Outlook. You add it once, and birthdays people add later turn up by themselves."],
  ["Can I add friends myself?", "Yes. Add as many as you like, up to 100 people. When a friend opens the link and types the same name, the entry becomes theirs."],
  ["What about February 29?", "In a year without one it's shown on February 28."],
  ["Who can see it?", "Everyone with the link, so keep it inside the group. You can remove yourself and anyone you added, and whoever made the page can remove anyone or delete it."],
];

export function birthdaysMakerPage(origin: string, year: number, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/birthdays", `What day is your birthday in ${year}? And one calendar for your friends' \u00b7 Swish`, `Pick a day and see which weekday your ${year} birthday falls on and the closest Saturday. Then get one link that puts all your friends' birthdays in everyone's calendar. Free, no account.`, `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}\n<style>${widgetStyles}${styles}${more}</style>`, "og-birthdays")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>What day is your birthday in ${year}?</h1>
  ${gone ? `<p class="lede">That link doesn't work any more. These pages are deleted after 180 days without use, or by whoever made them. You can make a new one here.</p>` : ""}
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="f-box">${dateFields("b", "Your birthday")}</div>
  <div id="b-answer" hidden>
    <p class="f-head" id="b-head" role="status"></p>
    <p class="muted" id="b-sub"></p>
    <div class="f-row" id="b-tell"><button class="f-btn" id="t-native" hidden>Ask a friend theirs</button><a class="f-btn" id="t-wa" target="_blank" rel="noopener">Ask on WhatsApp</a><a class="f-btn" id="t-sms">Messages</a><button class="f-btn" id="t-copy">Copy</button></div>
  </div>
  <div class="box" id="b-group">
    <h2>Now your friends'</h2>
    <p>One link for the group. Everyone adds their birthday once, and it's in everyone's calendar, with a nudge to plan something two weeks before.</p>
    <div class="f-box">
      <label for="b-name">Your first name</label><input id="b-name" autocomplete="given-name" maxlength="60">
      <label for="b-title">What's the group called? (optional)</label><input id="b-title" maxlength="${BIRTHDAYS_TITLE_MAX}" placeholder="Book club" autocomplete="off">
      <button class="f-btn primary big" id="b-make">Get our birthday link</button>
    </div>
    <p id="b-say" role="alert"></p>
    <p class="muted">Free, no account. Day and month only, never the year.</p>
  </div>
  <button class="f-link" id="b-ask" hidden>Ask friends which evening works for yours</button>
  <div id="b-poll" hidden>${widget("Which evening works for yours?")}</div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">What else will 2027 bring? <a href="/bingo?ref=birthdays">Make your bingo card</a>. Meet every month? <a href="/club?ref=birthdays">Get a calendar that asks for the next date</a>. Friends abroad? <a href="/days-off?ref=birthdays">See the days off you share</a>.</p>
  ${feedbackHtml("plan", "birthdays-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const YEAR = ${year};
${countJs("birthdays")}
${BROWSER_JS}
${SHARE_LINKS_JS}
let told = "";
function ask(on) {
  suggest(on, "It's my birthday on " + short(on) + ". ");
  if (!$("w-name").value) $("w-name").value = $("b-name").value;
  $("b-ask").hidden = true;
  $("b-poll").hidden = false;
}
function answer() {
  const m = Number($("b-m").value), d = Number($("b-d").value);
  if (!m || !d) return;
  $("b-say").textContent = "";
  $("b-answer").hidden = false;
  if (d > lastOf(m, 2028)) { $("b-head").textContent = "That month doesn't have " + d + " days."; $("b-sub").textContent = ""; $("b-tell").hidden = $("b-ask").hidden = $("b-poll").hidden = true; return; }
  const on = onYear(m, d, YEAR), next = nextBirthday(m, d, today), left = daysTo(next, today), sat = closestSaturday(on), word = (x) => say(x, { month: "long", day: "numeric" });
  $("b-head").textContent = "In " + YEAR + " it" + (on < today ? " was" : "'s") + " on a " + say(on, { weekday: "long" }) + ".";
  $("b-sub").textContent = [left === 0 ? "And it's today. Happy birthday!" : next === on ? "That's " + away(left) + "." : "Your next one is on a " + say(next, { weekday: "long" }) + ", " + away(left) + ".",
    d === 29 && m === 2 && on.slice(8) === "28" ? "There's no February 29 in " + YEAR + ", so that's the 28th." : "", sat === on ? "A Saturday! The next one after that is in " + nextSaturday(m, d, YEAR) + "." : "The closest Saturday is " + word(sat) + ". It's next on a Saturday in " + nextSaturday(m, d, YEAR) + "."].filter(Boolean).join(" ");
  told = "My birthday" + (on < today ? " was" : "'s") + " on a " + say(on, { weekday: "long" }) + " in " + YEAR + ". What day is yours? " + location.origin + "/birthdays?ref=friend";
  const l = shareLinks(told);
  $("t-wa").href = l.whatsapp;
  $("t-sms").href = l.sms;
  $("b-tell").hidden = false;
  // Close enough to plan now: that comes first. Otherwise it waits behind a line, and the calendar will ask in time.
  if (left <= 60) { ask(next); $("b-group").before($("b-poll")); } else { $("b-ask").hidden = false; $("b-poll").hidden = true; $("b-group").after($("b-ask"), $("b-poll")); }
  $("b-ask").onclick = () => { ask(next); count("plan"); $("b-poll").scrollIntoView({ block: "center" }); };
  count("answered");
}
$("b-m").onchange = $("b-d").onchange = answer;
$("t-wa").onclick = $("t-sms").onclick = () => count("told");
$("t-native").hidden = !navigator.share;
$("t-native").onclick = () => navigator.share({ text: told }).then(() => count("told")).catch(() => {});
$("t-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(told); $("t-copy").textContent = "Copied"; setTimeout(() => { $("t-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", told); }
  count("told");
};
$("b-make").onclick = async () => {
  const p = entry("b", "your");
  if (!p) return;
  keep("swish_birthdays_name", p.name);
  $("b-make").disabled = true;
  $("b-say").textContent = "";
  try { location.href = "/birthdays/" + (await call("", Object.assign({ title: $("b-title").value.trim() }, p))).token + (ref ? "?ref=" + encodeURIComponent(ref) : ""); } catch (e) { $("b-say").textContent = e.message; }
  $("b-make").disabled = false;
};
answer(); // a browser may have filled it in again
count("home");
})();
</script>
</main></body></html>`;
}

// Lines for the calendar; index.ts folds them.
export function birthdaysIcs(origin: string, d: BirthdayLink, people: BirthdayRow[], today: string): string[] {
  const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, ""), plain = (day: string) => day.replace(/-/g, ""), after = (day: string) => plain(new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10));
  const link = `${origin}/birthdays/${d.token}`, name = d.title ? `Birthdays: ${d.title}` : "Birthdays";
  const event = (id: string, at: number, on: string, summary: string, text: string, url: string) => [
    "BEGIN:VEVENT", `UID:birthday-${d.token}-${id}@swish.vibe-research.net`, `DTSTAMP:${z(at)}`, `DTSTART;VALUE=DATE:${plain(on)}`, `DTEND;VALUE=DATE:${after(on)}`,
    "TRANSP:TRANSPARENT", `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(text)}`, `URL:${url}`, "END:VEVENT"];
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Birthdays//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `NAME:${icsText(name)}`, `X-WR-CALNAME:${icsText(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H",
    ...people.flatMap((p) => feedDays(p.month, p.day, today).flatMap((x) => [
      ...event(`${p.id}-${x.year}`, p.changed_at, x.on, `${p.name}'s birthday`, `Everyone's birthdays, or add yours: ${link}`, link),
      ...event(`${p.id}-${x.year}-plan`, p.changed_at, x.nudge, `${p.name}'s birthday is in 2 weeks. Plan something?`, `Ask everyone which evening works: ${link}#plan-${p.id}`, `${link}#plan-${p.id}`),
    ])),
    "END:VCALENDAR",
  ];
}
