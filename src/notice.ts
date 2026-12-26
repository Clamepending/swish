// /notice: a page to print, with a QR code to an ordinary group link, for people with no shared chat (a building, an allotment, a
// climbing gym). Whoever scans it is a stranger to the rest, so only the organizer sees names: guestPlanView in index.ts.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { CAME_FROM_JS } from "./clean-links";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, styles as pageStyles } from "./pages";
import { qrMatrix } from "./qr";

export const NOTICE_CLIENT = "notice"; // as links made here are marked, and counted in stats
export const NOTICE_MAX_GUESTS = 150;
// The start of the group link's code, short enough to type from a wall. It only opens notices, and those hang in public anyway.
export const noticeCode = (token: string) => `${token.slice(0, 4)}-${token.slice(4, 8)}`;

const CALL = `const post = async (path, body) => {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-swish-client": "${NOTICE_CLIENT}" }, body: JSON.stringify(body), signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined })
    .catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
  return d;
};
${CAME_FROM_JS}
const ref = cameFrom();
function count(step) {
  const today = new Date().toISOString().slice(0, 10), k = "swish_notice_" + step;
  try { if (localStorage.getItem(k) === today) return; localStorage.setItem(k, today); } catch (e) {}
  fetch("/api/count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool: "notice", step, ref }), keepalive: true }).catch(() => {});
}`;

const makerStyles = `
main { max-width: 600px; }
label { display: block; font-size: 15px; margin: 18px 0 4px; }
label small, .hint { display: block; font-size: 14px; color: var(--muted); }
#n-form input { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; min-height: 46px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.n-time { display: flex; gap: 8px; margin: 0 0 8px; }
#n-form .n-time input { flex: 1; min-width: 0; }
#n-form button { font: inherit; min-height: 44px; padding: 10px 14px; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
#n-form .n-time button { width: 46px; }
#n-form #n-make { width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 24px; background: var(--text); color: var(--bg); }
#n-form button:disabled { opacity: .5; }
#n-say { min-height: 1.5em; margin: 10px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

const FAQ: [string, string][] = [
  ["Who sees the names?", "Only you. People who scan the notice may not know each other, so they see how many can make each time and never who. That stays true once you've picked a time, and in the calendar file."],
  ["How do I see the answers?", "With your private link. You get it with the notice, and this browser remembers it. Anyone who has it can see the names and pick the time, so keep it to yourself and don't print it."],
  ["What if someone can't scan it?", "The notice has a short address to type on any phone or computer. It opens the same page."],
  ["Does anyone need an app or an account?", "No. The phone's camera opens the page. People tap the times they can make and add a first name, or a flat number."],
  ["When do I take it down?", "The notice says so at the bottom: after its last time. When you've picked a time, print it again with that time on it, or write it on the one that's up."],
  ["What size is it?", "One page, black and white, on A4 or US Letter. In a big hallway, a larger print of the same page scans from further away."],
];

export function noticeMakerPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/notice", "Print a notice with a QR code that asks when people are free \u00b7 Swish", "For a building, an allotment or a club with no group chat. Type the question and a few times, print one page and put it up. People scan it and tap the times they can make. No account.", `${ldJson(faq)}
<style>${makerStyles}</style>`, "og-notice")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Ask when people are free, with a notice on the wall.</h1>
  <p class="lede">For neighbours, allotments, clubs and staff rooms with no group chat. Type the question, print one page and put it up. People scan it and tap the times they can make.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <form id="n-form" novalidate>
    <label for="n-what">What are you asking?</label>
    <input id="n-what" maxlength="120" placeholder="Building meeting: which evening?" autocomplete="off">
    <label id="n-times-label">Times to choose from <small>Up to 5. Leave a few days for people to walk past.</small></label>
    <div id="n-times" role="group" aria-labelledby="n-times-label"></div>
    <button type="button" id="n-more">Add a time</button>
    <label for="n-where">Where <small>Optional</small></label>
    <input id="n-where" maxlength="80" placeholder="Laundry room" autocomplete="off">
    <label for="n-name">Who's asking <small>This is printed on the notice. A first name, or something like Residents' group.</small></label>
    <input id="n-name" maxlength="60" autocomplete="off">
    <button id="n-make" type="submit">Make the notice</button>
    <p id="n-say" role="alert"></p>
    <p class="hint">Only you see names. Everyone else who scans it sees how many can make each time.</p>
  </form>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Have a group chat after all? <a href="/plan/find-a-time-with-friends">Send a link there instead</a>. Meet every month? <a href="/club?ref=notice">Get a calendar that asks</a>.</p>
  ${feedbackHtml("plan", "notice", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${CALL}
const $ = (id) => document.getElementById(id), pad = (n) => String(n).padStart(2, "0"), MAX = 5;
const wall = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
const inputs = () => [...document.querySelectorAll("#n-times input")];
function tidy() {
  const all = inputs();
  all.forEach((x, i) => { x.setAttribute("aria-label", "Time " + (i + 1)); x.nextSibling.setAttribute("aria-label", "Remove time " + (i + 1)); x.nextSibling.hidden = all.length === 1; });
  $("n-more").hidden = all.length >= MAX;
}
function add(d) {
  const row = document.createElement("div"), x = document.createElement("input"), b = document.createElement("button");
  row.className = "n-time"; x.type = "datetime-local"; x.value = wall(d); b.type = "button"; b.textContent = "\u00d7";
  b.onclick = () => { row.remove(); tidy(); };
  row.append(x, b); $("n-times").append(row); tidy();
}
const first = new Date(); first.setDate(first.getDate() + 7); first.setHours(19, 0, 0, 0);
for (let i = 0; i < 3; i++) { const d = new Date(first); d.setDate(d.getDate() + i); add(d); }
$("n-more").onclick = () => { const v = inputs().map((x) => x.value).filter(Boolean).pop(), d = v ? new Date(v) : new Date(first); d.setDate(d.getDate() + 1); add(d); };
$("n-form").onsubmit = async (e) => {
  e.preventDefault();
  const what = $("n-what").value.trim(), name = $("n-name").value.trim(), where = $("n-where").value.trim();
  const times = [...new Set(inputs().map((x) => x.value).filter(Boolean))].sort().map((v) => new Date(v).toISOString());
  const stop = (text, id) => { $("n-say").textContent = text; if (id) $(id).focus(); };
  if (!what) return stop("Add what you're asking.", "n-what");
  if (!times.length) return stop("Add at least one time.");
  if (!name) return stop("Add who's asking, so people know who sees their name.", "n-name");
  $("n-make").disabled = true; stop("");
  try {
    const d = await post("/api/group-links", { name, what, times, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", duration_minutes: 60, ...(where ? { where } : {}) });
    count("made");
    location.href = "/notice/" + d.organizer_link.split("/g/")[1];
  } catch (err) { stop(err.message); }
  $("n-make").disabled = false;
};
count("home");
})();
</script>
</main></body></html>`;
}

// ---------- the sheet ----------

// Sizes are in --u, a hundredth of the sheet's width: of the preview on a screen, and 2.1mm on paper. The code takes the height that is
// left, so one page is enough for a short question and for the longest one. Nothing relies on a printed background.
const sheetStyles = `
main { max-width: 760px; padding-top: 24px; }
.bar { margin: 0 0 20px; }
.bar h1 { font-size: 24px; line-height: 1.25; margin: 0 0 8px; }
.bar p { margin: 0 0 12px; }
.row { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
.btn { font: inherit; display: inline-block; min-height: 44px; box-sizing: border-box; padding: 11px 16px; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); text-decoration: none; cursor: pointer; }
.btn.primary { background: var(--text); color: var(--bg); font-weight: 600; }
.frame { container-type: inline-size; border: 1px solid var(--line); }
.sheet { --u: 1vw; box-sizing: border-box; height: calc(var(--u) * 129); padding: calc(var(--u) * 7) calc(var(--u) * 8); display: flex; flex-direction: column; background: #fff; color: #000; font-size: calc(var(--u) * 3); line-height: 1.3; overflow-wrap: anywhere; }
@supports (width: 1cqw) { .sheet { --u: 1cqw; } }
.sheet h2 { font-size: calc(var(--u) * 8.4); line-height: 1.08; font-weight: 700; letter-spacing: -0.02em; margin: 0; color: #000; }
.sheet.mid h2 { font-size: calc(var(--u) * 6.4); }
.sheet .where { font-size: calc(var(--u) * 3.4); margin: calc(var(--u) * 1.6) 0 0; }
.sheet ul { list-style: none; margin: calc(var(--u) * 3.4) 0 0; padding: 0; border-top: calc(var(--u) * .3) solid #000; }
.sheet li { font-size: calc(var(--u) * 3.9); font-weight: 600; padding: calc(var(--u) * .75) 0; margin: 0; border-bottom: calc(var(--u) * .12) solid #000; }
.scan { flex: 1; min-height: 0; display: flex; gap: calc(var(--u) * 4); align-items: center; margin: calc(var(--u) * 2) 0; }
.scan svg { flex: none; height: 100%; max-height: calc(var(--u) * 56); aspect-ratio: 1; margin-left: calc(var(--u) * -3); }
.scan div { flex: 1; min-width: 0; }
.scan p { margin: 0 0 calc(var(--u) * 1.8); }
.scan .do { font-size: calc(var(--u) * 4.8); line-height: 1.12; font-weight: 700; }
.type { margin: 0 0 calc(var(--u) * 2.2); }
.type b { display: block; font: 700 calc(var(--u) * 3.3)/1.4 ui-monospace, Menlo, Consolas, monospace; }
.foot { font-size: calc(var(--u) * 2.3); margin: 0; border-top: calc(var(--u) * .12) solid #000; padding-top: calc(var(--u) * 1.4); }
.sheet.tight { padding-top: calc(var(--u) * 5.5); padding-bottom: calc(var(--u) * 5.5); }
.sheet.tight h2 { font-size: calc(var(--u) * 4.3); line-height: 1.12; letter-spacing: -0.01em; }
.sheet.tight .where { font-size: calc(var(--u) * 2.8); margin-top: calc(var(--u) * 1.2); }
.sheet.tight ul { margin-top: calc(var(--u) * 2.4); }
.sheet.tight li { font-size: calc(var(--u) * 3.2); padding: calc(var(--u) * .4) 0; }
.sheet.tight .scan .do { font-size: calc(var(--u) * 4.2); }
.sheet.tight .foot { font-size: calc(var(--u) * 2.1); }
[hidden] { display: none !important; }
@page { margin: 0; }
@media print {
  html, body { background: #fff; margin: 0; padding: 0; min-height: 0; }
  main { max-width: none; padding: 0; margin: 0; }
  .bar { display: none; }
  .frame { container-type: normal; border: 0; }
  .sheet { --u: 2.1mm; height: 270mm; break-inside: avoid; }
}
/* A4 is taller for its width than Letter, so the code can be bigger. */
@media print and (max-aspect-ratio: 74/100) { .sheet { height: 288mm; } }
`;

function qrSvg(link: string): string {
  const q = qrMatrix(link, "M");
  if (!q) return "";
  const path = q.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join(""), size = q.length + 8;
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code that opens the page"><path d="${path}" fill="#000"/></svg>`;
}

export type NoticeSheet = { token: string; what: string; where: string | null; name: string; timezone: string; starts: number[]; chosen: number | null; cancelled: boolean };

export function noticeSheetPage(origin: string, s: NoticeSheet): string {
  const day = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: s.timezone, weekday: "long", month: "long", day: "numeric" }).format(t);
  const time = (t: number) => `${day(t)}, ${new Intl.DateTimeFormat("en-US", { timeZone: s.timezone, hour: "numeric", minute: "2-digit" }).format(t)}`;
  const on = s.chosen !== null, starts = on ? [s.starts[s.chosen!]] : s.starts, name = escapeHtml(s.name), long = [...s.what].length;
  const place = [...(s.where ?? "")], where = place.length > 90 ? place.slice(0, 89).join("") + "\u2026" : place.join("");
  // Roughly what the words take of the page's 129 units. Under 40 left for the code, everything else gets smaller.
  const mid = long > 26, words = (mid ? Math.ceil(long / 23) * 7 : Math.ceil(long / 17) * 9) + (where ? 2 + Math.ceil(where.length / 46) * 4.4 : 0) + starts.length * 6.6 + 42;
  const code = noticeCode(s.token);
  const sheet = `<div class="frame"><article class="sheet${words > 89 ? " tight" : mid ? " mid" : ""}">
    <h2 dir="auto">${escapeHtml(s.what)}</h2>
    ${where ? `<p class="where" dir="auto">${escapeHtml(where)}</p>` : ""}
    ${on ? `<p class="where"><b>It&#39;s on:</b></p>` : ""}
    <ul>${starts.map((t) => `<li>${escapeHtml(time(t))}</li>`).join("")}</ul>
    <div class="scan">${qrSvg(`${origin}/g/${s.token}?ref=notice`)}<div>
      <p class="do">${on ? "Scan to add it to your calendar." : "Scan to say when you can come."}</p>
      <p>${on ? "Point your phone's camera at the code." : "Point your phone's camera at the code and tap the times you can make. No app, no account."}</p>
    </div></div>
    <p class="type">Can't scan it? Type this in any browser:<b>${escapeHtml(new URL(origin).host)}/n/${code}</b></p>
    <p class="foot">Asked by ${name}.${on ? "" : ` Only they see names. Everyone else sees how many can make each time.`} Please take this down after ${escapeHtml(day(Math.max(...starts)))}.</p>
  </article></div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(s.what)}</title>
<style>${pageStyles}${sheetStyles}</style></head>
<body><main>
  <div class="bar">
    <p><a href="/notice">Swish</a></p>
    ${s.cancelled ? `<h1>This was cancelled</h1><p>If the notice is still up, take it down.</p>` : `<h1 id="s-title">Your notice is ready to print</h1>
    <div class="row"><button class="btn primary" id="s-print">Print it</button><a class="btn" id="s-answers" href="/g/${s.token}" hidden>See the answers</a><button class="btn" id="s-copy" hidden>Copy your private link</button></div>
    <p id="s-keep" hidden>Keep the private link. It's how you see who answered and pick the time, and how you get back here from another device. It isn't on the notice.</p>
    <p id="s-say" role="status"></p>
    <p class="muted">One page, A4 or US Letter. Try the code with your own phone before you put it up.</p>`}
  </div>
  ${s.cancelled ? "" : sheet}
<script>
(() => {
${CALL}
const $ = (id) => document.getElementById(id), ORG = "swish_org_${s.token}";
// Out of the address bar, which some browsers print, and into this browser, where the answers page looks for it.
const inHash = location.hash.match(/^#organizer=([0-9a-f]{32})$/);
let secret = null;
try { secret = localStorage.getItem(ORG); } catch (e) {}
if (inHash) {
  secret = inHash[1];
  try { localStorage.setItem(ORG, secret); } catch (e) {}
  history.replaceState(null, "", location.pathname);
}
if (!$("s-print")) return;
$("s-print").onclick = () => window.print();
window.addEventListener("beforeprint", () => count("printed"));
if (!secret) { $("s-title").textContent = "A notice to print"; return; }
const link = location.origin + "/g/${s.token}#organizer=" + secret;
$("s-answers").href = link;
for (const id of ["s-answers", "s-copy", "s-keep"]) $(id).hidden = false;
$("s-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(link); $("s-say").textContent = "Copied. Send it to yourself, not to the group."; } catch (e) { $("s-say").textContent = link; }
};
})();
</script>
</main></body></html>`;
}
