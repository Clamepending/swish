// /tonight: "Anyone up for something tonight?" as a link for a group chat. Tap "I'm in" and you see who else is, and they see
// you. Anyone who isn't in sees only the question: not who, and not how many. It closes at 5 AM where it was made.
//
// Whoever asks is in from the start, so the first yes is already company, and an unanswered question is visible only to them.
// The server sends the same answer to everyone who isn't in (tonightView in index.ts), so nothing here may hint at a count.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export const TONIGHT_WHAT_MAX = 60;
export const TONIGHT_MAX_PEOPLE = 30;
export const tonightQuestion = (what: string | null) => `Anyone up for ${what ?? "something"} tonight?`;
export const tonightShareText = (what: string | null, link: string) => `${tonightQuestion(what)} Tap if you're in. Only people who are in can see who else is: ${link}`;

const styles = `
main { max-width: 560px; }
h1 { overflow-wrap: anywhere; }
.t-box { margin: 22px 0 0; }
.t-box label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.t-box input { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.t-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 0; }
.t-btn { font: inherit; display: inline-block; min-height: 44px; padding: 10px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
.t-btn.primary { background: var(--text); color: var(--bg); }
.t-btn.big { width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 14px; }
.t-btn:disabled { opacity: .5; }
.t-ideas button { min-height: 40px; padding: 8px 14px; border-radius: 999px; font-size: 14px; }
.t-now { font-size: 21px; font-weight: 600; line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
.t-msg { background: var(--soft); border-radius: 8px; padding: 12px; font-size: 14px; margin: 14px 0 0; overflow-wrap: anywhere; }
.t-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
#t-say { min-height: 1.5em; margin: 10px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
.widget details { border: 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

// A random code that marks this browser, so it can come back to a link, and the first name typed last time.
const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_tonight");
let known = /^[0-9a-f]{32}$/.test(me || "");
if (!known) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_tonight", me);
}
$("t-name").value = kept("swish_tonight_name") || "";
async function call(path, body) {
  const r = await fetch("/api/tonight" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; e.code = d.code; throw e; }
  return d;
}
function firstName() {
  const name = $("t-name").value.trim();
  if (!name) { $("t-say").textContent = "Add your first name."; $("t-name").focus(); return null; }
  keep("swish_tonight_name", name);
  return name;
}`;

// An assistant that made the link gave whoever asked their own link, with their code after the #. This browser keeps it for this
// link only, and it leaves the address bar so it isn't copied into the chat.
const [CODE_JS, CALL_JS] = BROWSER_JS.split(/(?=\$\("t-name"\)\.value = )/);
const BROWSER_JS_WITH_LINK = `${CODE_JS}const given = (location.hash.match(/^#me=([0-9a-f]{32})$/) || [])[1], own = given || kept("swish_tonight:" + T.token);
if (own) { me = own; known = true; }
if (given) { keep("swish_tonight:" + T.token, own); history.replaceState(null, "", location.pathname); }
${CALL_JS}`;

export type TonightLink = { token: string; asker: string; what: string | null; expires_at: number; called_off: number };

export function tonightPage(origin: string, t: TonightLink): string {
  const asker = escapeHtml(t.asker), question = tonightQuestion(t.what), path = `/tonight/${t.token}`, link = origin + path;
  const cfg = JSON.stringify({ token: t.token, link, what: t.what, ask: tonightShareText(t.what, link), closes: new Date(t.expires_at).toISOString() }).replace(/</g, "\\u003c");
  const plan = t.what ? t.what.charAt(0).toUpperCase() + t.what.slice(1) : "Hang out";
  return `${head(origin, path, question, `${t.asker} is asking. Tap if you're in. Only people who are in can see who else is.`, `<meta name="robots" content="noindex">\n<style>${widgetStyles}${styles}</style>`, "og-tonight")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(question)}</h1>
  <div id="t-ask"${t.called_off ? " hidden" : ""}>
    <p class="lede">${asker} is asking, and is in.</p>
    <noscript><p>This page needs JavaScript.</p></noscript>
    <div class="t-box"><label for="t-name">Your first name</label><input id="t-name" autocomplete="given-name" maxlength="60">
    <button class="t-btn primary big" id="t-yes">I'm in</button></div>
  </div>
  <div class="t-box" id="t-in" hidden>
    <p class="t-now" id="t-now" role="status"></p>
    <p class="muted" id="t-next"></p>
    <p class="t-msg" id="t-msg"></p>
    <div class="t-row"><button class="t-btn primary" id="t-native" hidden>Share\u2026</button><a class="t-btn" id="t-wa" target="_blank" rel="noopener">WhatsApp</a><a class="t-btn" id="t-sms">Messages</a><button class="t-btn" id="t-copy">Copy</button></div>
    <button class="t-link" id="t-out"></button>
  </div>
  <p class="lede" id="t-off"${t.called_off ? "" : " hidden"}>${asker} called it off.</p>
  <p id="t-say" role="alert"></p>
  <div id="t-rules"${t.called_off ? " hidden" : ""}>
    <h2>Who can see what</h2>
    <ul>
      <li>Tap \u201cI'm in\u201d and you see who else is. They see your first name, and that includes ${asker}.</li>
      <li>Until you're in, you can't see who is, or how many. Neither can anyone else who isn't in.</li>
      <li>Not up for it? Do nothing. ${asker} can't see who opened this.</li>
    </ul>
  </div>
  <p class="muted">This closes at <time datetime="${new Date(t.expires_at).toISOString()}" id="t-closes">5 AM</time>, and the names are deleted within the hour.</p>
  <button class="t-link" id="t-other">Not tonight? Offer the group three other times</button>
  <div id="t-widget" hidden>${groupLinkWidget({ what: plan, ref: "tonight", days: "evenings", hour: 19, minutes: 120, oneField: true, heading: "Try three times this week", intro: "Get a link for the same chat. Everyone taps the times they can make, with no app and no account. Here everyone can see who answered." })}</div>
  <p><a href="/tonight">Ask another group about tonight</a></p>
  ${feedbackHtml("plan", "tonight", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const T = ${cfg};
${BROWSER_JS_WITH_LINK}
${SHARE_LINKS_JS}
$("t-closes").textContent = new Date(T.closes).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const list = (names) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
let text = T.ask, state = null;
function draw(d) {
  state = d;
  const inIt = !!d.me, n = inIt ? d.others.length : 0;
  $("t-ask").hidden = inIt || d.off;
  $("t-in").hidden = !inIt;
  $("t-off").hidden = !d.off;
  $("t-rules").hidden = d.off || inIt;
  if (!inIt) return;
  const now = n ? "It's on: " + list(["you"].concat(d.others)) + "." : "Nobody else yet. Only you can see that.";
  if ($("t-now").textContent !== now) $("t-now").textContent = now; // unchanged text isn't read out again
  $("t-next").textContent = n ? "Work out the rest in the chat. This message says how many are in, not who:"
    : "Send this to the group chat. This page shows who's in as they tap; anyone who isn't in sees only your question.";
  text = n ? (T.what ? "It's on tonight: " + T.what + ", " : "It's on tonight, ") + (n + 1) + " of us so far. You in? " + T.link : T.ask;
  $("t-msg").textContent = text;
  const links = shareLinks(text);
  $("t-wa").href = links.whatsapp;
  $("t-sms").href = links.sms;
  $("t-out").textContent = d.me.asker ? "Call it off" : "I can't after all";
}
const fail = (e) => { if (e.status === 404) location.reload(); else if (e.code === "called_off") draw({ off: true, me: null }); else $("t-say").textContent = e.message; };
async function tap(body, button) {
  button.disabled = true;
  $("t-say").textContent = "";
  try { draw(await call("/" + T.token, body)); } catch (e) { fail(e); }
  button.disabled = false;
}
$("t-yes").onclick = () => { const name = firstName(); if (name) tap({ in: true, name }, $("t-yes")); };
$("t-name").onkeydown = (e) => { if (e.key === "Enter") $("t-yes").click(); };
$("t-out").onclick = () => {
  if (state.me.asker && !window.confirm("Call it off for everyone? The names are deleted.")) return;
  tap({ in: false }, $("t-out"));
};
$("t-native").hidden = !navigator.share;
$("t-native").onclick = () => navigator.share({ text }).catch(() => {});
$("t-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(text); $("t-copy").textContent = "Copied"; setTimeout(() => { $("t-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", text); }
};
$("t-other").onclick = () => {
  $("t-other").hidden = true;
  $("t-widget").hidden = false;
  if (!$("w-name").value) $("w-name").value = $("t-name").value;
  $("t-widget").scrollIntoView({ block: "start" });
};
// A browser that's new here can't be in yet, so it asks nothing. Whoever is in sees the others arrive.
const look = () => call("/" + T.token, {}).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
if (known) look();
setInterval(() => { if (state && state.me && !document.hidden) look(); }, 15000);
document.addEventListener("visibilitychange", () => { if (state && state.me && !document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["Can the group see that nobody answered?", "No. If nobody else is in, only you can see that. People who open the link see your question and nothing else."],
  ["What does the first person who taps see?", "Your name, because you asked. You see theirs too. Everyone who joins after that sees both of you."],
  ["Can I see who opened it?", "No, and the page tells people so."],
  ["Do we need an account or an app?", "No. It opens in the browser, and people type a first name."],
  ["What happens in the morning?", "The link closes at 5 AM where you made it, and the names are deleted within the hour."],
];

export function tonightMakerPage(origin: string, over = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/tonight", "Ask the group chat who's up for something tonight \u00b7 Swish", "A link for the group chat: tap if you're in tonight. Only people who are in can see who else is, so nobody is left hanging in public. Free, no account.", `${over ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}\n<style>${styles}</style>`, "og-tonight")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Anyone up for something tonight?</h1>
  <p class="lede">${over ? "That one's over. These links only last until the morning. Want to ask about tonight?" : "Ask the group chat without the awkward silence. People tap if they're in, and only people who are in can see who else is."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="t-box">
    <label for="t-name">Your first name</label><input id="t-name" autocomplete="given-name" maxlength="60">
    <label for="t-what">Up for what? (optional)</label><input id="t-what" maxlength="${TONIGHT_WHAT_MAX}" autocapitalize="none" placeholder="something">
    <div class="t-row t-ideas" role="group" aria-label="Ideas">${["food", "drinks", "a movie", "games"].map((i) => `<button class="t-btn" type="button">${i}</button>`).join("")}</div>
    <button class="t-btn primary big" id="t-make">Make the link</button>
  </div>
  <p id="t-say" role="alert"></p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Planning further ahead? <a href="/plan/find-a-time-with-friends">Offer the group a few times</a>. Can't agree what to do? <a href="/decide?ref=tonight">Give everyone one veto</a>.</p>
  ${feedbackHtml("plan", "tonight-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${BROWSER_JS}
for (const b of document.querySelectorAll(".t-ideas button")) b.onclick = () => { $("t-what").value = b.textContent; };
$("t-make").onclick = async () => {
  const name = firstName(), what = $("t-what").value.trim();
  if (!name) return;
  $("t-make").disabled = true;
  $("t-say").textContent = "";
  try {
    const d = await call("", Object.assign({ name, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }, what ? { what } : {}));
    location.href = "/tonight/" + d.token;
  } catch (e) { $("t-say").textContent = e.message; }
  $("t-make").disabled = false;
};
})();
</script>
</main></body></html>`;
}
