// /decide: "Where should we eat?" as a link for a group chat. Say yes to everything you'd be happy with, and veto one option if you
// must. The first thing everyone can live with wins. Then the page asks when.
//
// Nobody sees how it stands until they've answered, and nobody ever sees who said what: the server sends counts only (decideView in
// index.ts). Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { CAME_FROM_JS } from "./clean-links";
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export const DECIDE_MIN = 2, DECIDE_MAX = 6, DECIDE_TEXT_MAX = 60, DECIDE_MAX_PEOPLE = 100;
export const DECIDE_STEPS = ["home", "link", "shared"] as const; // what a browser may count; also column names
export const decideShareText = (question: string, link: string) => `${question} Say yes to what you'd be happy with, and veto one if you must: ${link}`;

export type DecideLink = { token: string; question: string; options: string; maker_hash: string; settled: number | null; created_at: number };
export type Vote = { yes: number[]; veto: number | null };

// No veto beats any veto, then the most yeses, then the order they were written in.
export function tally(count: number, votes: Vote[]): { yes: number[]; vetoes: number[]; lead: number | null; allVetoed: boolean } {
  const all = Array.from({ length: count }, (_, i) => i);
  const yes = all.map((i) => votes.filter((v) => v.yes.includes(i)).length), vetoes = all.map((i) => votes.filter((v) => v.veto === i).length);
  const lead = votes.length ? [...all].sort((a, b) => vetoes[a] - vetoes[b] || yes[b] - yes[a] || a - b)[0] : null;
  return { yes, vetoes, lead, allVetoed: vetoes.every((v) => v > 0) };
}

const styles = `
main { max-width: 560px; }
h1 { overflow-wrap: anywhere; }
label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.d-in { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); margin: 0 0 8px; }
.d-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 0; }
.d-btn { font: inherit; display: inline-block; min-height: 44px; padding: 10px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
.d-btn.primary { background: var(--text); color: var(--bg); }
.d-btn.big { width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 14px; }
.d-btn.big { white-space: normal; overflow-wrap: anywhere; }
.d-btn:disabled { opacity: .5; }
.d-ideas button { min-height: 40px; padding: 8px 14px; border-radius: 999px; font-size: 14px; }
.d-opt { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin: 10px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.d-opt > b { flex: 1 1 100%; font-weight: 600; overflow-wrap: anywhere; }
.d-opt button[aria-pressed=true] { background: var(--text); color: var(--bg); }
.d-opt button { flex: 1; }
.d-opt.gone > b { text-decoration: line-through; }
.d-opt.lead { border: 2px solid var(--text); }
.d-n { color: var(--muted); font-size: 15px; }
.d-now { font-size: 24px; font-weight: 600; line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
.d-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
#d-say { min-height: 1.5em; margin: 10px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
.widget details { border: 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

// A random code that marks this browser, so it can change its answer, and one count per page and day.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_decide");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_decide", me);
}
async function call(path, body) {
  const r = await fetch("/api/decide" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
${CAME_FROM_JS}
const ref = cameFrom();
function count(step, key) {
  const today = new Date().toISOString().slice(0, 10), k = "swish_decide_" + key;
  if (kept(k) === today) return;
  keep(k, today);
  fetch("/api/decide/count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step, ref }), keepalive: true }).catch(() => {});
}`;

// An assistant that made the poll gave whoever asked their own link, with their code after the #. This browser keeps it for this poll
// only, and it leaves the address bar so it isn't copied into the chat.
const BROWSER_JS_WITH_LINK = `${BROWSER_JS}
const given = (location.hash.match(/^#me=([0-9a-f]{32})$/) || [])[1];
me = given || kept("swish_decide:" + D.token) || me;
if (given) { keep("swish_decide:" + D.token, given); history.replaceState(null, "", location.pathname); }
`;

export function decidePage(origin: string, d: DecideLink): string {
  const path = `/decide/${d.token}`, link = origin + path, options = JSON.parse(d.options) as string[];
  const cfg = JSON.stringify({ token: d.token, options, link, question: d.question, text: decideShareText(d.question, link) }).replace(/</g, "\\u003c");
  return `${head(origin, path, d.question, `${options.join(", ")}. Say yes to what you'd be happy with, and veto one if you must.`, `<meta name="robots" content="noindex">\n<style>${widgetStyles}${styles}</style>`, "og-decide")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(d.question)}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div id="d-result" hidden>
    <p class="d-now" id="d-now" role="status"></p>
    <p class="muted" id="d-people"></p>
  </div>
  <p class="lede" id="d-how">Say yes to everything you'd be happy with. You also get one veto.</p>
  <div id="d-options"></div>
  <button class="d-btn primary big" id="d-send">Send my answer</button>
  <p id="d-say" role="alert"></p>
  <div id="d-after" hidden>
    <button class="d-link" id="d-change">Change my answer</button>
    <button class="d-btn primary big" id="d-settle" hidden></button>
    <button class="d-btn big" id="d-when"></button>
    <h2>Send it to the group</h2>
    <div class="d-row"><button class="d-btn primary" id="d-native" hidden>Share\u2026</button><a class="d-btn" id="d-wa" target="_blank" rel="noopener">WhatsApp</a><a class="d-btn" id="d-sms">Messages</a><button class="d-btn" id="d-copy">Copy</button></div>
  </div>
  <div id="d-widget" hidden>${groupLinkWidget({ what: "", ref: "decide", days: "evenings", hour: 19, minutes: 120, oneField: true, heading: "Now, when?", intro: "Get a link for the same chat. Everyone taps the times they can make, with no app and no account." })}</div>
  <p class="muted" style="margin-top:22px">Nobody can see who said what, only how many. You see how it stands once you've answered. If an AI assistant made this link, it can see the counts. This link works for two weeks.</p>
  <p><a href="/decide?ref=poll">Settle something else</a></p>
  ${feedbackHtml("plan", "decide", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const D = ${cfg};
${BROWSER_JS_WITH_LINK}
${SHARE_LINKS_JS}
let mine = { yes: [], veto: null }, state = null, editing = true;
const box = $("d-options");
let text = D.text;
const links = () => { const l = shareLinks(text); $("d-wa").href = l.whatsapp; $("d-sms").href = l.sms; };
function draw() {
  const done = !!(state && state.settled !== null), counts = !!(state && state.options[0].yes !== undefined), show = counts && !editing;
  $("d-result").hidden = !(show || done);
  $("d-how").hidden = $("d-send").hidden = show || done;
  $("d-after").hidden = !(show || done);
  if (show || done) {
    const i = done ? state.settled : state.lead, name = D.options[i];
    const now = done ? "It's " + name + "." : state.all_vetoed ? "Everything got a veto. The least bad: " + name + "." : (state.people > 1 ? "Right now it's " : "So far: ") + name + ".";
    if ($("d-now").textContent !== now) $("d-now").textContent = now; // unchanged text isn't read out again
    $("d-people").textContent = !counts ? "" : state.people === 1 ? "Only you so far. Send the link to the group." : state.people + " people have answered.";
    $("d-change").hidden = done;
    $("d-settle").hidden = !state.maker || (!done && state.people < 2);
    $("d-settle").textContent = done ? "Open it again" : "Settle it: " + name;
    $("d-settle").classList.toggle("primary", !done);
    $("d-when").classList.toggle("primary", done);
    $("d-when").textContent = "Next: when? Find a time for " + name;
    text = done ? D.question + " " + now + " " + D.link : D.text;
    links();
    $("d-when").hidden = !$("d-widget").hidden || (!done && state.people < 2);
  }
  box.textContent = "";
  D.options.forEach((text, i) => {
    const row = document.createElement("div"), b = document.createElement("b"), o = state && state.options[i];
    row.className = "d-opt";
    b.textContent = text;
    row.append(b);
    if (show || done) {
      if (done ? state.settled === i : state.lead === i) row.className += " lead";
      if (counts) {
        if (o.vetoes) row.className += " gone";
        const n = document.createElement("span");
        n.className = "d-n";
        n.textContent = o.yes + (o.yes === 1 ? " yes" : " yeses") + (o.vetoes ? ", " + o.vetoes + (o.vetoes === 1 ? " veto" : " vetoes") : "");
        row.append(n);
      }
    } else {
      const button = (label, on, tap) => {
        const x = document.createElement("button");
        x.type = "button"; x.className = "d-btn"; x.textContent = label;
        x.setAttribute("aria-pressed", String(on)); x.setAttribute("aria-label", label + ": " + text);
        x.onclick = () => { tap(); draw(); box.children[i].querySelectorAll("button")[label === "Yes" ? 0 : 1].focus(); };
        row.append(x);
      };
      button("Yes", mine.yes.includes(i), () => {
        mine.yes = mine.yes.includes(i) ? mine.yes.filter((y) => y !== i) : mine.yes.concat(i);
        if (mine.veto === i) mine.veto = null;
      });
      button("Veto", mine.veto === i, () => { mine.veto = mine.veto === i ? null : i; mine.yes = mine.yes.filter((y) => y !== i); });
    }
    box.append(row);
  });
}
function took(d) {
  state = d;
  if (d.me && !editing) mine = d.me;
  draw();
}
const fail = (e) => { if (e.status === 404) location.reload(); else { $("d-say").textContent = e.message; if (e.status === 409) look(); } };
async function act(body, button) {
  button.disabled = true;
  $("d-say").textContent = "";
  try { const d = await call("/" + D.token, body); editing = false; took(d); } catch (e) { fail(e); }
  button.disabled = false;
}
$("d-send").onclick = () => {
  if (!mine.yes.length && mine.veto === null) { $("d-say").textContent = "Say yes to at least one, or veto one."; return; }
  act(mine, $("d-send")).then(() => { if (!editing) window.scrollTo({ top: 0 }); });
};
$("d-change").onclick = () => { editing = true; draw(); };
$("d-settle").onclick = () => act({ settle: state.settled === null }, $("d-settle"));
$("d-when").onclick = () => {
  $("w-title").value = D.options[state.settled === null ? state.lead : state.settled];
  $("w-title").dispatchEvent(new Event("input", { bubbles: true }));
  $("d-widget").hidden = false;
  $("d-when").hidden = true;
  $("d-widget").scrollIntoView({ block: "start" });
};
const shared = () => count("shared", "shared:" + D.token);
$("d-wa").onclick = $("d-sms").onclick = shared;
$("d-native").hidden = !navigator.share;
$("d-native").onclick = () => navigator.share({ text }).then(shared).catch(() => {});
$("d-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(text); $("d-copy").textContent = "Copied"; setTimeout(() => { $("d-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", text); }
  shared();
};
const look = () => call("/" + D.token, {}).then((d) => { if (d.me && !state) editing = false; took(d); }).catch((e) => { if (e.status === 404) location.reload(); });
draw();
look();
count("link", "link:" + D.token);
setInterval(() => { if (state && !editing && !document.hidden) look(); }, 15000);
document.addEventListener("visibilitychange", () => { if (state && !editing && !document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const IDEAS: [string, string, string[]][] = [
  ["Food", "Where should we eat?", ["Pizza", "Ramen", "Tacos"]],
  ["Movie", "What should we watch?", ["Something funny", "Something scary", "A classic"]],
  ["Games", "What should we play?", ["", "", ""]],
  ["Weekend", "What should we do on Saturday?", ["Hike", "Museum", "Stay in and cook"]],
];
const FAQ: [string, string][] = [
  ["How does it pick?", "Anything with a veto drops out. Of what's left, the option with the most yeses wins, and a tie goes to the one listed first. If everything gets a veto, it shows the least bad one and says so."],
  ["Can people see who vetoed?", "No. Everyone sees how many yeses and vetoes each option got, never whose. In a group of two you can work it out."],
  ["When do I see how it stands?", "As soon as you've answered. Until then the page doesn't show it, so nobody just goes along with the others. If an AI assistant made the link, it can show the counts to whoever asked for it at any time."],
  ["Do we need an account or an app?", "No. The link opens in the browser. You don't even type a name."],
  ["How long does it last?", "Two weeks. Then the poll and the answers are deleted."],
];

export function decideMakerPage(origin: string, over = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/decide", "Group decision poll with one veto each: pick a place, a movie, a plan \u00b7 Swish", "Can't agree where to eat? Send the group a link. Everyone says yes to what they'd be happy with and gets one veto. Free, no account, no names.", `${over ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}
<style>${widgetStyles}${styles}</style>`, "og-decide")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Can't agree? Everyone gets one veto.</h1>
  <p class="lede">${over ? "That one's over: these links last two weeks. Got something else to settle?" : "Send the group a link. People say yes to everything they'd be happy with, and can veto one. You get the thing everyone can live with."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="d-row d-ideas" role="group" aria-label="Ideas">${IDEAS.map(([label]) => `<button class="d-btn" type="button">${label}</button>`).join("")}</div>
  <label for="d-q">The question</label><input class="d-in" id="d-q" maxlength="${DECIDE_TEXT_MAX * 2}" placeholder="Where should we eat?">
  <label for="d-o0">The options</label>
  ${Array.from({ length: DECIDE_MAX }, (_, i) => `<input class="d-in" id="d-o${i}" maxlength="${DECIDE_TEXT_MAX}" aria-label="Option ${i + 1}" placeholder="Option ${i + 1}"${i > 2 ? " hidden" : ""}>`).join("")}
  <button class="d-link" id="d-more" type="button">Add another</button>
  <button class="d-btn primary big" id="d-make">Make the link</button>
  <p id="d-say" role="alert"></p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Know what, but not when? <a href="/plan/find-a-time-with-friends">Find a time with friends</a>. Meet every month? <a href="/club?ref=decide">Get a calendar that asks</a>. Everyone sure they're right about 2027? <a href="/sealed?ref=decide">Seal it until New Year's Eve</a>. Arguing about a fact? <a href="https://settleit.vibe-research.net/?ref=swish">See if it's settled already</a>.</p>
  ${feedbackHtml("plan", "decide-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const IDEAS = ${JSON.stringify(IDEAS)};
${BROWSER_JS}
const fields = [...Array(${DECIDE_MAX}).keys()].map((i) => $("d-o" + i));
document.querySelectorAll(".d-ideas button").forEach((b, n) => { b.onclick = () => {
  $("d-q").value = IDEAS[n][1];
  fields.forEach((f, i) => { f.value = IDEAS[n][2][i] || ""; });
  (fields.find((f) => !f.value && !f.hidden) || $("d-make")).focus();
}; });
function more() {
  const f = fields.find((x) => x.hidden);
  if (f) { f.hidden = false; f.focus(); }
  $("d-more").hidden = !fields.some((x) => x.hidden);
}
$("d-more").onclick = more;
fields.forEach((f, i) => { f.onkeydown = (e) => {
  if (e.key !== "Enter" || !f.value.trim()) return;
  if (fields[i + 1] && !fields[i + 1].hidden) fields[i + 1].focus(); else if (fields[i + 1]) more(); else $("d-make").focus();
}; });
$("d-make").onclick = async () => {
  const options = fields.map((f) => f.value.trim()).filter(Boolean);
  if (options.length < 2) { $("d-say").textContent = "Add at least two options."; fields.find((f) => !f.value.trim()).focus(); return; }
  $("d-make").disabled = true;
  $("d-say").textContent = "";
  try {
    const d = await call("", { question: $("d-q").value.trim(), options, ref });
    location.href = "/decide/" + d.token;
  } catch (e) { $("d-say").textContent = e.message; }
  $("d-make").disabled = false;
};
count("home", "home");
})();
</script>
</main></body></html>`;
}
