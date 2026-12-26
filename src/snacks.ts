// /snack-schedule: names and game dates in, whose turn it is out, to print, copy or open in a spreadsheet. All of that stays in the browser.
// Then one link for the team, where the other parents take a date, say what they're bringing, or give theirs up. It works like a sheet of
// paper on the wall: whoever has the link can write on it. Only whoever made it adds and drops games. index.ts keeps it (snacksView).
//
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";
import { SNACK_JS } from "./snack-js";
import { snackDays, type SnackSlot } from "./snack-text";

export const SNACKS_TITLE_MAX = 60, SNACKS_NOTE_MAX = 120, SNACKS_BRINGING_MAX = 60, SNACKS_MAX_SLOTS = 120;
export type SnackLink = { token: string; title: string | null; note: string | null; owner_hash: string; created_at: number };
export type SnacksView = { title: string | null; note: string | null; owner: boolean; share_text: string; slots: SnackSlot[] };

const more = `
.f-box textarea, .f-box select { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; min-height: 46px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.f-box textarea { min-height: 116px; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.f-list li.open { background: none; box-shadow: inset 0 0 0 1px var(--line); }
.f-list input[type=date] { font: inherit; font-size: 15px; border: 0; background: none; color: inherit; padding: 6px 0; min-height: 40px; width: 9.4em; }
.f-list .s-do { opacity: 1; text-decoration: underline; margin: 0; padding: 0 4px; white-space: nowrap; }
.f-list li.edit { display: block; padding: 4px 14px 14px; }
.f-list li.edit .f-box { margin: 0; }
.f-list li.edit .f-row button { opacity: 1; margin: 0; padding: 10px 16px; background: var(--bg); min-height: 44px; }
.f-list li.edit .f-row button.primary { background: var(--text); color: var(--bg); }
.s-note { font-weight: 600; margin: 6px 0 0; overflow-wrap: anywhere; }
.box { border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 26px 0; }
.box h2 { margin-top: 0; }
#s-say { min-height: 1.4em; margin: 10px 0 0; }
table { border-collapse: collapse; width: 100%; font-size: 15px; }
th, td { text-align: left; padding: 8px 10px 8px 0; border-bottom: 1px solid var(--line); }
#s-paper { display: none; }
@media print {
  body { background: #fff; color: #000; }
  main > *:not(#s-paper) { display: none !important; }
  #s-paper { display: block; }
  #s-paper table { font-size: 13pt; }
  #s-paper th, #s-paper td { border-bottom: 1px solid #888; padding: 7pt 10pt 7pt 0; }
  #s-paper tr { break-inside: avoid; }
}
`;

const COMMON_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_snacks");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_snacks", me);
}
const pad = (n) => String(n).padStart(2, "0"), now = new Date(), today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
const short = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
async function call(path, body) {
  const r = await fetch("/api/snacks" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
async function copy(button, text) {
  const was = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; setTimeout(() => { button.textContent = was; }, 2000); } catch (e) { window.prompt("Copy this:", text); }
}
// What the printer gets, and nothing else on the page.
function paper(title, note, rows) {
  const t = node("table"), line = (cells, tag) => { const r = node("tr"); r.append(...cells.map((c) => node(tag, "", c))); return r; };
  t.append(line(["Date", "Who", "Bringing"], "th"), ...rows.map((r) => line(r, "td")));
  $("s-paper").replaceChildren(node("h1", "", title), ...(note ? [node("p", "", note)] : []), t);
}
function save(name, rows) {
  const a = node("a");
  a.href = URL.createObjectURL(new Blob(["\\ufeff" + csv(rows)], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
${SNACK_JS}`;
const OUT = `<div class="f-row"><button class="f-btn" id="s-print">Print</button><button class="f-btn" id="s-text">Copy as text</button><button class="f-btn" id="s-csv">Spreadsheet</button></div>`;

const FAQ: [string, string][] = [
  ["How does it decide whose turn it is?", "It goes down your list and starts again at the top, so nobody is ever more than one turn ahead of anyone else. Press Shuffle for another order."],
  ["Do the other parents need an account?", "No, and neither do you. They open the link, tap a date and type a name."],
  ["What if someone can't make their date?", "They tap their date and give it up. It shows as open, and the message to send to the group says which dates still need someone."],
  ["Can parents pick their own dates?", "Yes. Leave the names empty and get the link. Every date starts open, and people pick."],
  ["Can I use it in Google Sheets or Excel?", "Yes. Press Spreadsheet to save a CSV file, which opens in Google Sheets, Excel and Numbers."],
  ["Is it only for sports?", "No. It works for a classroom, a preschool, a church group or an office. Choose how often you meet and how many people bring something each time."],
  ["Who can see it?", "Everyone with the link, and any of them can change who has a date, like a sheet on the wall. So keep the link in the group, and use parents' first names, not the children's. It's deleted 60 days after the last date."],
];
const EXAMPLE: [string, string, string][] = [["Sat, Mar 6", "Priya", "Orange slices, water"], ["Sat, Mar 13", "Sam", "Granola bars"], ["Sat, Mar 20", "Jo", "Grapes, pretzels"], ["Sat, Mar 27", "Ken", "Bananas, water"]];

export function snacksMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/snack-schedule", "Snack schedule maker for soccer, baseball and basketball teams: free, no sign-up \u00b7 Swish", "Type the names and the first game, and get a fair snack schedule for the season. Print it, open it in Google Sheets or Excel, or send one link where parents pick and swap dates. Free, no account.", `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}\n<style>${styles}${more}</style>`, "og-snack-schedule")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Snack schedule maker</h1>
  ${gone ? `<p class="lede">That schedule doesn't work any more. Schedules are deleted 60 days after the last date, or by whoever made them. You can make a new one here.</p>` : `<p class="lede">Type the names and your first game. You get a fair schedule for the season to print or send to the other parents.</p>`}
  <noscript><p>The maker needs JavaScript. There's an example below you can copy.</p></noscript>
  <div class="f-box">
    <label for="s-names">Who brings snacks? One name per line</label><textarea id="s-names" rows="4" placeholder="Priya&#10;Sam&#10;Jo" autocomplete="off"></textarea>
    <p class="muted" style="margin:6px 0 0">Or leave it empty and let the parents pick their own dates.</p>
    <div class="two">
      <div><label for="s-first">First game</label><input id="s-first" type="date"></div>
      <div><label for="s-every">How often</label><select id="s-every"><option value="7">Every week</option><option value="14">Every 2 weeks</option><option value="1">Every day</option></select></div>
      <div><label for="s-count">How many games</label><select id="s-count">${Array.from({ length: 40 }, (_, i) => `<option${i === 9 ? " selected" : ""}>${i + 1}</option>`).join("")}</select></div>
      <div><label for="s-per">People per game</label><select id="s-per"><option>1</option><option>2</option><option>3</option></select></div>
    </div>
  </div>
  <p class="f-head" id="s-head" role="status"></p>
  <p class="muted" id="s-sub"></p>
  <ul class="f-list" id="s-list"></ul>
  <div id="s-out" hidden>
    <div class="f-row"><button class="f-btn" id="s-add">Add a date</button><button class="f-btn" id="s-shuffle">Shuffle</button></div>
    ${OUT}
  </div>
  <div class="box">
    <h2>Send it to the parents</h2>
    <p>One link for the team chat. They see who has which date, say what they're bringing, and swap when they can't make it. You don't have to be asked.</p>
    <div class="f-box" style="margin:0">
      <label for="s-title">Team or class (optional)</label><input id="s-title" maxlength="${SNACKS_TITLE_MAX}" placeholder="Tigers U8" autocomplete="off">
      <label for="s-note">Something everyone should know (optional)</label><input id="s-note" maxlength="${SNACKS_NOTE_MAX}" placeholder="No nuts. 14 kids." autocomplete="off">
      <button class="f-btn primary big" id="s-make">Get the team link</button>
    </div>
    <p id="s-say" role="alert"></p>
    <p class="muted">Free, no account for you or for them.</p>
  </div>
  <h2>Example: a soccer team snack schedule</h2>
  <table><tr><th>Date</th><th>Who</th><th>Bringing</th></tr>${EXAMPLE.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">End of season party to plan? <a href="/plan/find-a-time-with-friends">Ask which evening works</a>. Meeting every month? <a href="/club?ref=snacks">Get a calendar that asks for the next date</a>.</p>
  ${feedbackHtml("plan", "snacks-maker", "Not what you need? Tell us why")}
  ${footer}
  <div id="s-paper"></div>
<script>
(() => {
${countJs("snacks")}
${COMMON_JS}
let who = [], days = [];
const per = () => Number($("s-per").value), plan = () => rota(days, who, per());
const rows = () => { const p = plan(); return days.map((d, i) => [short(d), p[i].filter(Boolean).join(", "), ""]); };
const title = () => ($("s-title").value.trim() ? $("s-title").value.trim() + " snack schedule" : "Snack schedule");
function draw() {
  const p = plan();
  $("s-out").hidden = !days.length;
  $("s-head").textContent = days.length ? (days.length === 1 ? "1 game" : days.length + " games") + ", " + short(days[0]) + (days.length > 1 ? " to " + short(days[days.length - 1]) : "") : "Pick the first game.";
  $("s-sub").textContent = turns(p, who) || (days.length ? "Every date is open. Add names above, or let the parents pick." : "");
  $("s-shuffle").hidden = who.length < 2;
  $("s-list").replaceChildren(...days.map((d, i) => {
    const li = node("li", who.length ? "" : "open"), date = node("input"), x = node("button", "", "\\u00d7");
    date.type = "date"; date.value = d; date.setAttribute("aria-label", "Date of game " + (i + 1));
    date.onchange = () => { if (date.value) { days[i] = date.value; days.sort(); draw(); } else date.value = d; };
    x.setAttribute("aria-label", "Take " + short(d) + " off");
    x.onclick = () => { days.splice(i, 1); draw(); };
    li.append(date, node("span", "n", p[i].filter(Boolean).join(", ") || "Open"), x);
    return li;
  }));
}
function season() { days = dates($("s-first").value, Number($("s-every").value), Number($("s-count").value)); draw(); }
const saturday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7));
if (!$("s-first").value) $("s-first").value = saturday.getFullYear() + "-" + pad(saturday.getMonth() + 1) + "-" + pad(saturday.getDate());
$("s-names").oninput = () => { who = names($("s-names").value); draw(); if (who.length > 1) count("filled"); };
$("s-first").onchange = $("s-every").onchange = $("s-count").onchange = season;
$("s-per").onchange = draw;
$("s-add").onclick = () => { days.push(dates(days[days.length - 1], Number($("s-every").value), 2)[1]); draw(); };
$("s-shuffle").onclick = () => { for (let i = who.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = who[i]; who[i] = who[j]; who[j] = t; } $("s-names").value = who.join("\\n"); draw(); };
const sheet = () => paper(title(), $("s-note").value.trim(), rows());
window.addEventListener("beforeprint", sheet);
$("s-print").onclick = () => { count("took"); sheet(); window.print(); };
$("s-text").onclick = () => { count("took"); copy($("s-text"), title() + "\\n" + rows().map((r) => r[0] + ": " + (r[1] || "open")).join("\\n")); };
$("s-csv").onclick = () => { count("took"); save("snack-schedule.csv", [["Date", "Who", "Bringing"], ...rows()]); };
$("s-make").onclick = async () => {
  if (!days.length) { $("s-say").textContent = "Pick the first game."; $("s-first").focus(); return; }
  const p = plan();
  $("s-make").disabled = true;
  $("s-say").textContent = "";
  try {
    const d = await call("", { title: $("s-title").value.trim(), note: $("s-note").value.trim(), slots: days.flatMap((day, i) => p[i].map((name) => ({ day, name }))) });
    location.href = "/snack-schedule/" + d.token + (ref ? "?ref=" + encodeURIComponent(ref) : "");
  } catch (e) { $("s-say").textContent = e.message; }
  $("s-make").disabled = false;
};
who = names($("s-names").value); // a browser may have filled it in again
season();
count("home");
})();
</script>
</main></body></html>`;
}

export function snacksPage(origin: string, d: SnackLink, v: SnacksView): string {
  const path = `/snack-schedule/${d.token}`, name = d.title ? `${d.title} snack schedule` : "Snack schedule";
  const cfg = JSON.stringify({ token: d.token, link: origin + path, name, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, name, "See whose turn it is, take a date, or give yours up if you can't make it. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-snack-schedule")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(name)}</h1>
  ${d.note ? `<p class="s-note">${escapeHtml(d.note)}</p>` : ""}
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="s-head" role="status"></p>
  <p class="muted" id="s-sub"></p>
  <ul class="f-list" id="s-list"></ul>
  <button class="f-link" id="s-past" hidden></button>
  <p id="s-say" role="alert"></p>
  <div class="f-box" id="s-owner" hidden><label for="s-new">Add a game</label><div class="f-row" style="margin:0"><input id="s-new" type="date" style="flex:1;width:auto"><button class="f-btn" id="s-add">Add</button></div></div>
  <h2>Send it to the team</h2>
  <p class="f-msg" id="s-msg" style="margin-top:0"></p>
  <div class="f-row"><button class="f-btn primary" id="s-native" hidden>Share\u2026</button><a class="f-btn" id="s-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="s-sms">Messages</a><button class="f-btn" id="s-copy">Copy</button></div>
  <h2>In your calendar</h2>
  <p>Add it once and see who brings what before each game. Changes turn up by themselves, within hours or a day or so.</p>
  <div class="f-row"><a class="f-btn" id="k-google" target="_blank" rel="noopener">Google</a><a class="f-btn" id="k-apple">Apple</a><a class="f-btn" id="k-outlook" target="_blank" rel="noopener">Outlook</a></div>
  <h2>On paper</h2>
  ${OUT}
  <p class="muted" style="margin-top:22px">Anyone with this link can change who has a date, like a sheet on the wall. Deleted 60 days after the last date.</p>
  <button class="f-link" id="s-end" hidden>Delete this schedule for everyone</button>
  <p><a href="/snack-schedule?ref=snacks">Make one for another team or class</a></p>
  ${feedbackHtml("plan", "snacks", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
  <div id="s-paper"></div>
<script>
(() => {
const S = ${cfg};
${countJs("snacks")}
${COMMON_JS}
${SHARE_LINKS_JS}
let v = S.view, editing = null, all = false;
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
const rows = () => v.slots.map((s) => [short(s.day), s.name || "", s.bringing || ""]);
function field(label, value, max, auto) {
  const id = "e-" + label.length, l = node("label", "", label), i = node("input");
  l.htmlFor = i.id = id; i.value = value; i.maxLength = max; i.autocomplete = auto;
  return [l, i];
}
function editor(s) {
  const li = node("li", "edit"), box = node("div", "f-box"), row = node("div", "f-row");
  const name = field(s.name ? "Who's bringing snacks?" : "Your first name", s.name || kept("swish_snacks_name") || "", 60, "given-name"), what = field("What are you bringing? (optional)", s.bringing || "", ${SNACKS_BRINGING_MAX}, "off");
  const button = (words, cls, fn) => { const b = node("button", cls, words); b.onclick = () => fn(b); row.append(b); };
  button(s.name ? "Save" : "I'll bring snacks", "f-btn primary", (b) => {
    const n = name[1].value.trim();
    if (!n) { $("s-say").textContent = "Add your first name."; name[1].focus(); return; }
    if (!s.name) keep("swish_snacks_name", n);
    act({ action: "set", id: s.id, from: s.name, name: n, bringing: what[1].value.trim() }, b);
  });
  if (s.name) button(s.name + " can't make it", "f-btn", (b) => act({ action: "set", id: s.id, from: s.name, name: "" }, b));
  if (v.owner) button("Take it off", "f-btn", (b) => { if (window.confirm("Take " + short(s.day) + " off the schedule?")) act({ action: "remove", id: s.id }, b); });
  button("Close", "f-btn", () => { editing = null; draw(v); });
  box.append(node("label", "", short(s.day)), ...name, ...what, row);
  li.append(box);
  return li;
}
function draw(d) {
  v = d;
  const coming = v.slots.filter((s) => s.day >= today), gone = v.slots.length - coming.length, next = coming.filter((s) => s.day === coming[0].day), has = next.filter((s) => s.name), open = coming.filter((s) => !s.name).length;
  text("s-head", !coming.length ? "That was the last game." : (coming[0].day === today ? "Today: " : "Next up: ") + (has.length ? list(has.map((s) => s.name)) : "nobody yet"));
  text("s-sub", !coming.length ? "" : [short(coming[0].day), has.filter((s) => s.bringing).map((s) => s.bringing).join(", "), open ? (open === 1 ? "1 place is" : open + " places are") + " still open." : "Every date has someone."].filter(Boolean).join(". "));
  if (editing === null || !v.slots.some((s) => s.id === editing)) {
    editing = null;
    $("s-list").replaceChildren(...(all ? v.slots : coming).map((s) => {
      const li = node("li", s.name ? "" : "open"), n = node("span", "n", s.name || "Open"), b = node("button", "s-do", s.name ? "Change" : "I'll do it");
      n.append(node("small", "", short(s.day) + (s.bringing ? ": " + s.bringing : "")));
      b.setAttribute("aria-label", (s.name ? "Change " : "Take ") + short(s.day));
      b.onclick = () => { editing = null; $("s-say").textContent = ""; draw(v); editing = s.id; const at = (all ? v.slots : coming).findIndex((x) => x.id === s.id), e = editor(s); $("s-list").children[at].replaceWith(e); e.querySelector("input").focus(); };
      li.append(n, b);
      return li;
    }));
  }
  $("s-past").hidden = !gone || all;
  text("s-past", gone === 1 ? "Show 1 earlier date" : "Show " + gone + " earlier dates");
  $("s-owner").hidden = $("s-end").hidden = !v.owner;
  text("s-msg", v.share_text);
  const l = shareLinks(v.share_text);
  $("s-wa").href = l.whatsapp;
  $("s-sms").href = l.sms;
}
async function act(body, button) {
  button.disabled = true;
  $("s-say").textContent = "";
  try { const d = await call("/" + S.token, body); if (d.ended) location.href = "/snack-schedule"; else { editing = null; draw(d); } }
  catch (e) {
    if (e.status === 404) location.reload();
    if (e.status === 409 && body.action === "set") { editing = null; await look(); }
    $("s-say").textContent = e.message;
  }
  button.disabled = false;
}
const look = () => call("/" + S.token, {}).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
$("s-past").onclick = () => { all = true; editing = null; draw(v); };
$("s-add").onclick = () => { if ($("s-new").value) act({ action: "add", day: $("s-new").value }, $("s-add")); else $("s-new").focus(); };
$("s-end").onclick = () => { if (window.confirm("Delete this schedule for everyone? This can't be undone.")) act({ action: "end" }, $("s-end")); };
$("s-wa").onclick = $("s-sms").onclick = () => count("shared");
$("s-native").hidden = !navigator.share;
$("s-native").onclick = () => navigator.share({ text: v.share_text }).then(() => count("shared")).catch(() => {});
$("s-copy").onclick = () => { copy($("s-copy"), v.share_text); count("shared"); };
const sheet = () => paper(S.name, v.note, rows());
window.addEventListener("beforeprint", sheet);
$("s-print").onclick = () => { count("took"); sheet(); window.print(); };
$("s-text").onclick = () => { count("took"); copy($("s-text"), S.name + "\\n" + rows().map((r) => r[0] + ": " + (r[1] || "open") + (r[2] ? " (" + r[2] + ")" : "")).join("\\n")); };
$("s-csv").onclick = () => { count("took"); save("snack-schedule.csv", [["Date", "Who", "Bringing"], ...rows()]); };
// Each calendar's address has a random code of its own, so calendars can be counted without knowing whose they are.
const K = "swish_snacks_feed:" + S.token;
let feed = kept(K);
if (!/^[0-9a-f]{8}$/.test(feed || "")) { feed = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join(""); keep(K, feed); }
const address = S.link + ".ics?s=" + feed + (/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(ref || "") ? "&ref=" + ref : ""), webcal = address.replace(/^https?:/, "webcal:");
$("k-apple").href = webcal;
$("k-google").href = "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(webcal);
$("k-outlook").href = "https://outlook.live.com/calendar/0/addfromweb?url=" + encodeURIComponent(address) + "&name=" + encodeURIComponent(S.name);
draw(v);
look();
count("link");
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

// Lines for the calendar; index.ts folds them.
export function snacksIcs(origin: string, d: SnackLink, slots: SnackSlot[], at: number): string[] {
  const plain = (ms: number) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, ""), stamp = new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const link = `${origin}/snack-schedule/${d.token}`, name = icsText(d.title ? `${d.title} snacks` : "Snack schedule");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Snacks//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `NAME:${name}`, `X-WR-CALNAME:${name}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    ...snackDays(slots).flatMap((x) => [
      "BEGIN:VEVENT", `UID:snacks-${d.token}-${x.day}@swish.vibe-research.net`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${plain(Date.parse(x.day))}`, `DTEND;VALUE=DATE:${plain(Date.parse(x.day) + 86400000)}`,
      "TRANSP:TRANSPARENT", `SUMMARY:${icsText(x.summary)}`, `DESCRIPTION:${icsText(`${d.note ? `${d.note}. ` : ""}Take a date or change yours: ${link}`)}`, `URL:${link}`, "END:VEVENT"]),
    "END:VCALENDAR",
  ];
}
