// /when-is-everyone-free: paste the group chat, see who can do which day, and turn the best days into a poll. The chat is read in the
// browser (read-chat.ts) and never sent: the server gets a count that a chat was read, and later the poll, if they make one.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { CAME_FROM_JS } from "./clean-links";
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml } from "./pages";
import { READ_CHAT_JS } from "./read-chat";

export const FREE_PATH = "/when-is-everyone-free";

const EXAMPLE = "Maya: dinner this week?\nSam: tues after 7 works, or thursday\nJo: not tuesday, sorry\nAna: thurs is good\nLi: I'm away till wednesday\nJo: thursday 7.30?\nLi: maybe, depends on work";

const styles = `
main { max-width: 600px; }
textarea { display: block; width: 100%; box-sizing: border-box; min-height: 190px; font: inherit; font-size: 16px; line-height: 1.45; padding: 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); resize: vertical; }
label { display: block; font-size: 14px; color: var(--muted); margin: 18px 0 4px; }
.f-btn { font: inherit; min-height: 44px; padding: 10px 16px; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
.f-btn.primary { background: var(--text); color: var(--bg); width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 12px; }
.f-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; }
.f-day { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin: 10px 0 0; overflow-wrap: anywhere; }
.f-day.best { border: 2px solid var(--text); }
.f-day b { display: block; font-weight: 600; }
.f-day span { display: block; color: var(--muted); font-size: 15px; margin-top: 2px; }
#f-found { outline: none; font-size: 21px; font-weight: 600; line-height: 1.3; margin: 26px 0 0; }
#f-unsure li { overflow-wrap: anywhere; }
#f-say { min-height: 1.5em; margin: 10px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
.widget details { border: 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

const FAQ: [string, string][] = [
  ["Is my chat sent anywhere?", "No. Your browser reads it on this page, and it isn't sent to us or kept. If you make a poll, we get your first name, the plan's name and the times. We also count that a chat was read, without anything from it."],
  ["What can it read?", "Text copied from WhatsApp, Messages, Discord, Slack, Messenger or anywhere else, in English. Things like \u201ctues after 6 works\u201d, \u201cnot thursday\u201d, \u201caway till the 9th\u201d or \u201cany day but friday\u201d. An exported WhatsApp chat works too: paste the part with the planning."],
  ["What if it gets something wrong?", "It uses plain rules, so it can. Lines it couldn't place are listed under the answer, and you can change the times before you make the poll. The poll is what settles it: people tap for themselves."],
  ["Which Thursday does it mean?", "The next one, counted from today. If the chat is older than that, or says \u201ctomorrow\u201d and it was yesterday, change the times."],
  ["Does anyone need an account?", "No. You get a link for the chat. Friends open it, tap the times they can make and add a first name."],
];

export function everyoneFreePage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, FREE_PATH, "When is everyone free? Paste the group chat and see \u00b7 Swish", "Paste the messages where everyone says when they can and can't. See which day suits the most people, then get a poll to settle it. The chat stays in your browser.", `${ldJson(faq)}
<style>${widgetStyles}${styles}</style>`, "og-free")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>When is everyone free? Paste the chat.</h1>
  <p class="lede">\u201cTues after 6 works\u201d, \u201cnot thursday\u201d, \u201cI'm away till the 9th\u201d. Paste it all here and see which day is left. The chat is read in your browser and never sent to us.</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <label for="f-chat">The messages</label>
  <textarea id="f-chat" spellcheck="false" autocomplete="off" placeholder="Sam: tues after 6 works&#10;Jo: not tuesday, thursday?&#10;Ana: thursday is good"></textarea>
  <button class="f-btn primary" id="f-go">See who can when</button>
  <button class="f-link" id="f-example" type="button">Try it with an example</button>
  <p id="f-say" role="alert"></p>
  <div id="f-out" hidden>
    <p id="f-found" role="status" tabindex="-1"></p>
    <div id="f-days"></div>
    <div id="f-unsure" hidden><h2>I wasn't sure about these</h2><ul id="f-lines"></ul></div>
    <div id="f-widget">${groupLinkWidget({ what: "", ref: "paste", days: "evenings", hour: 19, minutes: 120, ideas: ["Dinner", "Drinks", "Board games", "Call"], heading: "Settle it with a poll", intro: "Everyone taps the times they can make, so it's them saying it and not a guess. No app and no account." })}</div>
  </div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Nobody has said anything yet? <a href="/plan/find-a-time-with-friends">Offer the group a few times</a>. Can't agree what to do? <a href="/decide?ref=paste">Give everyone one veto</a>.</p>
  ${feedbackHtml("plan", "paste", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${READ_CHAT_JS}
const $ = (id) => document.getElementById(id), EXAMPLE = ${JSON.stringify(EXAMPLE)};
${CAME_FROM_JS}
const ref = cameFrom();
function count(step) {
  const today = new Date().toISOString().slice(0, 10), k = "swish_paste_" + step;
  try { if (localStorage.getItem(k) === today) return; localStorage.setItem(k, today); } catch (e) {}
  fetch("/api/count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool: "paste", step, ref }), keepalive: true }).catch(() => {});
}
const label = (o) => o.start.toLocaleString([], { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const who = (l) => l.map((p) => p.name || "\u201c" + p.says + "\u201d").join(", ");
const el = (tag, text) => { const x = document.createElement(tag); x.textContent = text; return x; };
function go() {
  const text = $("f-chat").value;
  $("f-say").textContent = "";
  if (!text.trim()) { $("f-say").textContent = "Paste some messages first."; $("f-chat").focus(); return; }
  const r = readChat(text, new Date()), best = r.options[0];
  $("f-out").hidden = !best && !r.unsure.length;
  $("f-widget").hidden = !best;
  if (!best) $("f-say").textContent = r.unsure.length ? "" : "I couldn't find anyone saying when they can. It reads things like \u201ctues after 6 works\u201d.";
  if (!best && !r.unsure.length) return;
  $("f-found").textContent = !best ? "No day that anyone said yes to." : label(best) + ": " + (best.can.length === 1 ? "1 person can" : best.can.length + " people can") + (best.cant.length ? ", " + best.cant.length + " can't." : ".");
  $("f-days").replaceChildren(...r.options.slice(0, 7).map((o, i) => {
    const d = document.createElement("div");
    d.className = "f-day" + (i ? "" : " best");
    d.append(el("b", label(o)), el("span", "Can: " + who(o.can)));
    if (o.maybe.length) d.append(el("span", "Maybe: " + who(o.maybe)));
    if (o.cant.length) d.append(el("span", "Can't: " + who(o.cant)));
    return d;
  }));
  $("f-lines").replaceChildren(...r.unsure.slice(0, 12).map((u) => el("li", (u.name ? u.name + ": " : "") + u.text)));
  $("f-unsure").hidden = !r.unsure.length;
  if (best) document.dispatchEvent(new CustomEvent("swish:suggest", { detail: { starts: r.options.slice(0, 3).map((o) => o.start).sort((a, b) => a - b), minutes: 120, lead: "Going by the chat, these look best. " } }));
  if (text !== EXAMPLE) count("read");
  $("f-found").focus({ preventScroll: true });
  $("f-found").scrollIntoView({ block: "start", behavior: "smooth" });
}
$("f-go").onclick = go;
$("f-chat").addEventListener("paste", () => setTimeout(go, 0));
$("f-example").onclick = () => { $("f-chat").value = EXAMPLE; go(); };
document.addEventListener("swish:link-made", () => count("made"));
for (const id of ["w-copy", "w-wa", "w-sms", "w-native", "w-discord"]) $(id).addEventListener("click", () => count("shared"));
count("home");
})();
</script>
</main></body></html>`;
}
