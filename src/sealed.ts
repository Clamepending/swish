// /sealed: a group answers one question now and reads the answers together on a day they pick, by default New Year's Eve.
//
// Answers are encrypted in the browser (src/seal-js.ts). The key is only in the link, after the #, which browsers don't send, so we can't read
// them. The server keeps the time: it gives nobody else's answer out before the day. index.ts keeps the rest (sealedView).
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { countJs, styles } from "./days-off";
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, inboxHeaders, SHARE_LINKS_JS } from "./pages";
import { SEAL_JS } from "./seal-js";

export const SEALED_MAX_PEOPLE = 100, SEALED_QUESTION_MAX = 120, SEALED_KEEP_DAYS = 60;
export type SealedLink = { token: string; question: string; opens_on: string; opens_at: number; owner_hash: string; check_hash: string; created_at: number };
export type SealedView = {
  question: string; opens_on: string; opens_at: string; open: boolean; owner: boolean; me: number | null;
  people: { id: number; name: string; mine: boolean; can_remove: boolean; box?: string }[]; // box: yours, or everyone's once it's open
};

// The address of these pages holds the key, so no script from anywhere else runs on them, not even the one that counts page views.
export const sealedHeaders = { ...inboxHeaders, "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" };

const longDay = (day: string) => new Date(day).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
const more = `
.w { border: 1px solid var(--line); border-radius: 12px; padding: 4px 18px 18px; margin: 22px 0; }
.w label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.w input, .w textarea { display: block; width: 100%; min-width: 0; min-height: 48px; box-sizing: border-box; font: inherit; font-size: 16px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); -webkit-appearance: none; appearance: none; }
.w textarea { min-height: 120px; resize: vertical; }
h1, #s-msg { overflow-wrap: anywhere; }
.now { font-size: 21px; font-weight: 600; line-height: 1.35; }
.list li { display: flex; justify-content: space-between; align-items: center; gap: 10px; overflow-wrap: anywhere; }
.said { margin: 0; padding: 16px 0; border-bottom: 1px solid var(--line); }
.said b { display: block; font-size: 14px; color: var(--muted); font-weight: 500; }
.said p { margin: 4px 0 0; font-size: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }
.ideas { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 0; }
.ideas button { max-width: 100%; font: inherit; font-size: 14px; min-height: 44px; padding: 8px 14px; border: 1px solid var(--line); border-radius: 22px; background: none; color: var(--text); cursor: pointer; text-align: left; }
.c-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
.x { color: var(--muted); }
#s-say { min-height: 1.4em; margin: 10px 0 0; }
`;
const nameField = `<label for="s-name">Your first name</label><input id="s-name" autocomplete="given-name" maxlength="60">`;
const answerField = (label: string) => `<label for="s-text">${label}</label><textarea id="s-text" maxlength="1000"></textarea>`;

// A random code that marks this browser, so it can change its own answer, and the name used last time.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_sealed");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_sealed", me);
}
$("s-name").value = kept("swish_sealed_name") || "";
async function call(path, body) {
  const r = await fetch("/api/sealed" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
const missing = (id, words) => { $("s-say").textContent = words; $(id).focus(); return null; };
function written(named) {
  const name = $("s-name").value.trim(), text = $("s-text").value.trim();
  if (!named && !name) return missing("s-name", "Add your first name.");
  if (!text) return missing("s-text", "Write your answer first.");
  if (!named) keep("swish_sealed_name", name);
  return named ? { text } : { name, text };
}
${SEAL_JS}`;

export function sealedPage(origin: string, d: SealedLink, open: boolean): string {
  const path = `/sealed/${d.token}`, on = longDay(d.opens_on);
  const cfg = JSON.stringify({ token: d.token, link: origin + path, question: d.question, on, day: d.opens_on, at: d.opens_at, open }).replace(/</g, "\\u003c");
  return `${head(origin, path, `${d.question} ${open ? "The answers are open" : `Sealed until ${on}`}`, open ? "Everyone's answers can be read now." : `Write your answer now. Nobody can read any of them until ${on}. No app, no account.`, `<meta name="robots" content="noindex">\n<style>${styles}${widgetStyles}${more}</style>`, "og-sealed")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(d.question)}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="now" id="s-now" role="status"></p>
  <p class="hint" id="s-when"></p>
  <div id="s-all" hidden>
    <div id="s-answers"></div>
    <div class="w" id="s-form"${open ? " hidden" : ""}>
      <div id="s-who">${nameField}</div>
      ${answerField("Your answer")}
      <button class="c-btn primary big" id="s-add">Seal my answer</button>
      <p id="s-say" role="alert"></p>
      <p class="hint">On ${on}, everyone with this link sees your name and your answer. You can change it until then, in this browser.</p>
    </div>
    <div id="s-after" hidden>
      <h2>${open ? "Tell the others" : "Your answer is sealed. Send it to the others"}</h2>
      <p class="hint" id="s-msg"></p>
      <div class="c-row"><button class="c-btn primary" id="s-native" hidden>Share\u2026</button><a class="c-btn" id="s-wa" target="_blank" rel="noopener">WhatsApp</a><a class="c-btn" id="s-sms">Messages</a><button class="c-btn" id="s-copy">Copy</button></div>
      ${open ? "" : `<h2>Don't forget it</h2>
      <p>Put the day in your calendar, with the link. We can't remind you, and we can't get the link back for you: without it nobody can read the answers.</p>
      <div class="c-row"><a class="c-btn" id="s-google" target="_blank" rel="noopener">Google</a><a class="c-btn" id="s-ics" download="sealed-answers.ics">Apple or Outlook</a></div>`}
    </div>
    <div id="s-here"><h2>${open ? "Remove an answer" : "Sealed so far"}</h2><ul class="list" id="s-people"></ul></div>
    <button class="c-link" id="s-end" hidden>Delete this page for everyone</button>
  </div>
  ${open ? groupLinkWidget({ what: "Read our answers together", ref: "sealed", days: "evenings", hour: 19, minutes: 120, oneField: true, heading: "Read them together?", intro: "Get a link for the same chat. Everyone taps the times they can make, with no app and no account." }) : ""}
  <p class="hint" style="margin-top:22px">Answers are encrypted in your browser, and only the whole link opens them, so we can't read them. Everything here is deleted ${SEALED_KEEP_DAYS} days after ${on}.</p>
  <p><a href="/sealed?ref=sealed">Make one for another group</a></p>
  ${feedbackHtml("plan", "sealed", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const S = ${cfg};
${countJs("sealed")}
${BROWSER_JS}
${SHARE_LINKS_JS}
const key = location.hash.slice(1), whole = S.link + "#" + key;
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const message = S.open ? S.question + " Our answers are open: " + whole : S.question + " Write your answer now. Nobody can read any of them until " + S.on + ": " + whole;
let v = null, check = "";
async function draw(d) {
  if (d.open !== S.open) { location.reload(); return; }
  const own = d.people.find((p) => p.mine), first = !v || !v.people.some((p) => p.mine), n = d.people.length, left = Math.ceil((S.at - Date.now()) / 86400000);
  v = d;
  $("s-all").hidden = false;
  text("s-now", S.open ? (n ? "The answers are open." : "There are no answers here.") : "Sealed until " + S.on + ". " + (left < 2 ? "That's very soon." : left + " days to go."));
  text("s-when", S.open ? "" : "Opens " + new Date(S.at).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) + ", your time. Until then you only see who has written.");
  $("s-who").hidden = !!own;
  $("s-after").hidden = !own && !S.open;
  $("s-end").hidden = !d.owner;
  $("s-here").hidden = S.open ? !d.people.some((p) => p.can_remove) : !n;
  if (own && !S.open) $("s-form").before($("s-after")); // sending it is the next thing to do
  if (!S.open) {
    text("s-add", own ? "Save my changes" : "Seal my answer");
    if (own && first) $("s-text").value = await unseal(key, own.box).catch(() => "");
  } else {
    const said = await Promise.all(d.people.map(async (p) => ({ name: p.name, text: await unseal(key, p.box).catch(() => "This one can't be opened.") })));
    $("s-answers").replaceChildren(...said.map((s) => { const b = node("div", "said"); b.append(node("b", "", s.name), node("p", "", s.text)); return b; }));
  }
  $("s-people").replaceChildren(...d.people.map((p) => {
    const li = node("li"), w = node("span", "", p.name + (p.mine ? " (you)" : ""));
    li.append(w);
    if (p.can_remove) {
      const b = node("button", "c-link x", "Remove");
      b.setAttribute("aria-label", "Remove " + p.name);
      b.onclick = () => { if (window.confirm(p.mine ? "Remove yourself and your answer?" : "Remove " + p.name + " and their answer?")) act({ action: "remove", id: p.id }, b); };
      li.append(b);
    }
    return li;
  }));
}
async function act(body, button) {
  button.disabled = true;
  $("s-say").textContent = "";
  let done = false;
  try { const d = await call("/" + S.token, Object.assign({ check }, body)); if (d.ended) location.href = "/sealed"; else await draw(d); done = true; }
  catch (e) { if (e.status === 404 && body.action !== "remove") location.reload(); $("s-say").textContent = e.message; if (S.open) window.alert(e.message); }
  button.disabled = false;
  return done;
}
$("s-add").onclick = async () => {
  const named = v.people.some((p) => p.mine), w = written(named);
  if (!w) return;
  const box = await seal(key, w.text);
  if (await act(Object.assign({ action: "add", box }, named ? {} : { name: w.name }), $("s-add"))) {
    if (named) $("s-say").textContent = "Saved.";
    else $("s-after").scrollIntoView({ block: "center" });
  }
};
$("s-end").onclick = () => { if (window.confirm("Delete this page and everyone's answers? This can't be undone.")) act({ action: "end" }, $("s-end")); };
$("s-msg").textContent = message;
const l = shareLinks(message);
$("s-wa").href = l.whatsapp;
$("s-sms").href = l.sms;
$("s-wa").onclick = $("s-sms").onclick = () => count("shared");
$("s-native").hidden = !navigator.share;
$("s-native").onclick = () => navigator.share({ text: message }).then(() => count("shared")).catch(() => {});
$("s-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(message); $("s-copy").textContent = "Copied"; setTimeout(() => { $("s-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", message); }
  count("shared");
};
if (!S.open) {
  // Made here, not by our server, because the link in it has the key.
  const plain = (d) => d.replace(/-/g, ""), from = plain(S.day), to = plain(new Date(Date.parse(S.day) + 86400000).toISOString().slice(0, 10)), title = "Open our answers: " + S.question;
  const line = (t) => t.replace(/([\\\\;,])/g, "\\\\$1");
  const fold = (t) => { const parts = []; let part = "", size = 0; for (const c of t) { const b = new TextEncoder().encode(c).length; if (size + b > 73) { parts.push(part); part = ""; size = 0; } part += c; size += b; } return parts.concat(part).join("\\r\\n "); };
  $("s-google").href = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) + "&dates=" + from + "/" + to + "&details=" + encodeURIComponent(whole);
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Sealed//EN", "BEGIN:VEVENT", "UID:sealed-" + S.token + "@swish.vibe-research.net", "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\\.\\d{3}/g, ""),
    "DTSTART;VALUE=DATE:" + from, "DTEND;VALUE=DATE:" + to, "TRANSP:TRANSPARENT", "SUMMARY:" + line(title), "DESCRIPTION:" + line(whole), "URL:" + whole, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + line(title), "TRIGGER:PT10H", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].map(fold).join("\\r\\n") + "\\r\\n";
  $("s-ics").href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
}
const lost = () => { text("s-now", "Part of this link is missing."); text("s-when", "The end of it, after the #, is the key to the answers. Ask whoever sent it for the whole link, or tap it where it was sent instead of typing it."); };
const look = () => call("/" + S.token, { check }).then(draw).catch((e) => { if (e.status === 403) lost(); else if (e.status === 404) location.reload(); else if (!v) text("s-now", e.message); });
window.addEventListener("hashchange", () => location.reload());
(async () => {
  if (!/^[A-Za-z0-9_-]{22}$/.test(key)) return lost();
  check = await keyCheck(key);
  await look();
  if (v) count(S.open ? "opened" : "link");
  document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["Can anyone read the answers early?", "No. Until the day comes, you only see who has written. You can read and change your own answer, and nobody else's, even if you made the page."],
  ["Can you read them?", "No. Answers are encrypted in your browser, and the key is only in the link, in the part after the #, which browsers don't send to us. We do keep the question, the first names and the day."],
  ["What if we lose the link?", "Then nobody can open the answers, and we can't either. It stays in your group chat, and you can put it in your calendar on the day it opens."],
  ["Do people need an account?", "No. They open the link in a browser, type a first name and write."],
  ["Who sees what I wrote?", "From the day it opens, everyone who has the whole link sees your name and your answer. So keep the link inside the group."],
  ["How long does it last?", `You can pick a day up to 3 years away. Everything is deleted ${SEALED_KEEP_DAYS} days after it opens, or when whoever made it deletes it.`],
];
const IDEAS = ["What will happen in 2027?", "What will change for each of us in 2027?", "What do you want to have done by then?"];

export function sealedMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/sealed", "2027 predictions with friends, sealed until New Year's Eve \u00b7 Swish", "Everyone in the group writes their predictions for 2027 now. Nobody can read them until New Year's Eve, then you open them together. One link, free, no account.", `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}
<style>${styles}${more}</style>`, "og-sealed")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Write it now. Read it together on New Year's Eve.</h1>
  <p class="lede">${gone ? `That link doesn't work any more. These pages are deleted ${SEALED_KEEP_DAYS} days after they open, or by whoever made them. You can make a new one here.` : "Ask your friends or family what 2027 will bring. Everyone writes an answer now, and nobody can read any of them until the day you pick."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="w">
    <label for="s-question">The question</label><input id="s-question" maxlength="${SEALED_QUESTION_MAX}" value="${escapeHtml(IDEAS[0])}" autocomplete="off">
    <div class="ideas" role="group" aria-label="Ideas">${IDEAS.slice(1).map((i) => `<button type="button">${escapeHtml(i)}</button>`).join("")}</div>
    ${nameField}
    ${answerField("Your own answer (you can change it until the day)")}
    <label for="s-day">Opens on</label><input id="s-day" type="date">
    <button class="c-btn primary big" id="s-make">Seal it and get the link</button>
    <p id="s-say" role="alert"></p>
    <p class="hint">Free, no account. Then send the link to the group, and everyone adds theirs.</p>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Rather play it all year? <a href="/bingo?ref=sealed">Make a 2027 bingo card</a> with friends. Planning the year too? <a href="/whos-off?ref=sealed">See who's off when</a>, or <a href="/birthdays?ref=sealed">keep everyone's birthdays</a>. Can't agree on something? <a href="/decide?ref=sealed">Give everyone one veto</a>.</p>
  ${feedbackHtml("plan", "sealed-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("sealed")}
${BROWSER_JS}
const now = new Date(), pad = (n) => String(n).padStart(2, "0"), ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
$("s-day").value = (now.getFullYear() + (now.getMonth() > 9 ? 1 : 0)) + "-12-31"; // from November on, the end of next year
$("s-day").min = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
document.querySelectorAll(".ideas button").forEach((b) => { b.onclick = () => { $("s-question").value = b.textContent; }; });
$("s-make").onclick = async () => {
  const question = $("s-question").value.trim();
  if (!question) return missing("s-question", "Add a question.");
  const w = written(false);
  if (!w) return;
  if (!$("s-day").value) return missing("s-day", "Pick the day it opens.");
  $("s-make").disabled = true;
  $("s-say").textContent = "";
  try {
    const key = newKey(), d = await call("", { check: await keyCheck(key), name: w.name, question, opens_on: $("s-day").value, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, box: await seal(key, w.text) });
    location.href = "/sealed/" + d.token + (ref ? "?ref=" + encodeURIComponent(ref) : "") + "#" + key;
  } catch (e) { $("s-say").textContent = e.message; }
  $("s-make").disabled = false;
};
count("home");
})();
</script>
</main></body></html>`;
}
