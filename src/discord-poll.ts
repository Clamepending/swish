// /discord-time-poll: for people organizing across time zones on Discord. Discord can show a time in each reader's own zone
// (<t:...:F>), but not inside its polls, so this writes a message with those times and a link that collects the answers.
// "Just copy the times" works entirely in the browser. The poll link is POST /api/group-links: no account, no bot.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { footer, head, ldJson, widgetStyles } from "./guides";
import { feedbackHtml } from "./feedback";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export const DISCORD_PAGE_CLIENT = "discord-page"; // as links made here are counted in stats
const TITLE = "Discord time poll: everyone sees the times in their own time zone";
const FAQ: [string, string][] = [
  ["Can a Discord poll show times in each person's time zone?", "Not by itself. Discord's time codes, like <t:1767225600:F>, work in messages but show up as plain code in a poll's options. This page puts the times in a message and the voting behind a link, and both show each person their own time."],
  ["Do people need an account or a bot?", "No. There's nothing to add to your server. People open the link, tap the times they can make and type a name."],
  ["How do I see who can make it?", "You get a private link when you make the poll. It shows who can make each time, and it's where you confirm one."],
  ["Can I use just the time codes?", "Yes. Choose \"Just copy the times\". Nothing is sent anywhere."],
  ["Is it free?", "Yes. A poll nobody answers is deleted by itself."],
];

const styles = `
main { max-width: 600px; }
#d-msg { white-space: pre-wrap; overflow-wrap: anywhere; font-family: ui-monospace, monospace; font-size: 13px; background: var(--soft); border-radius: 8px; padding: 12px; margin: 8px 0 0; }
.looks { background: #313338; color: #dbdee1; border-radius: 10px; padding: 14px 16px; font-size: 15px; line-height: 1.6; }
.looks .t { background: #ffffff14; border-radius: 3px; padding: 0 3px; }
.looks .lnk { color: #00a8fc; overflow-wrap: anywhere; }
.widget .zones { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 10px; }
.widget .zones button { font-size: 14px; padding: 7px 12px; min-height: 36px; border-radius: 999px; background: var(--soft); color: var(--text); }
.widget .zones button[aria-pressed=true] { background: var(--text); color: var(--bg); }
.widget .plain { background: none; text-decoration: underline; color: var(--muted); padding: 10px 0; }
[hidden] { display: none !important; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
`;

export function discordPollPage(origin: string): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/discord-time-poll", `${TITLE} \u00b7 Swish`, "Suggest a few times, paste one message into Discord, and everyone sees them in their own time zone and taps the ones they can make. No bot, no account.", `${ldJson(faq)}\n<style>${widgetStyles}${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(TITLE)}</h1>
  <p class="lede">Discord's own polls can't do that. Pick some times, paste one message, and people tap the ones they can make. No bot, no account.</p>
  <section class="widget" aria-label="Make the poll">
    <noscript><p>This page needs JavaScript.</p></noscript>
    <div id="d-form">
      <label for="d-what">What's it for?</label><input id="d-what" maxlength="120" value="Game night">
      <label>Times, in your time zone (<span id="d-zone"></span>)</label><div class="times" id="d-times"></div>
      <button class="plain" id="d-more" type="button">Add a time</button>
      <label for="d-name">Your first name, so people know who's asking</label><input id="d-name" autocomplete="given-name" maxlength="60">
      <div class="row"><button class="wbtn primary" id="d-make">Make the poll</button><button class="plain" id="d-copy-times">Just copy the times</button></div>
    </div>
    <div id="d-made" hidden>
      <p><strong>Your poll is ready.</strong> Paste this into Discord:</p>
      <div class="row"><button class="wbtn primary" id="d-copy">Copy for Discord</button></div>
      <div id="d-msg"></div>
      <p style="margin-top:20px"><strong>Keep your own page private.</strong> It shows who can make it, and it's where you confirm the time. Save its link now: it can't be sent to you again.</p>
      <div class="row"><button class="wbtn" id="d-copy-private">Copy my private link</button><a id="d-private" target="_blank" rel="noopener">Open it</a></div>
    </div>
    <p id="d-say" class="err" role="status"></p>
  </section>
  <h2>How it looks in Discord</h2>
  <div class="widget" style="border:0;padding:0"><div class="zones" id="d-zones" role="group" aria-label="See it from another place"></div></div>
  <div class="looks" id="d-looks"></div>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:20px">Already know the time? <a href="/at">Share one link</a> that shows it in everyone's own time zone. No idea what's fair? See <a href="/fair">who has it worst</a>.</p>
  <p style="margin-top:12px">Run your own bot? <a href="/bots">Add this poll to it</a> with one request and no API key.</p>
  ${feedbackHtml("plan", "discord-time-poll", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const $ = (id) => document.getElementById(id);
${SHARE_LINKS_JS}
const pad = (n) => String(n).padStart(2, "0"), MAX = 5;
const here = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
let made = null, zone = here;
$("d-zone").textContent = here.replace(/_/g, " ");
function addTime(d) {
  const i = document.createElement("input");
  i.type = "datetime-local"; i.className = "d-time"; i.setAttribute("aria-label", "Time " + ($("d-times").children.length + 1));
  if (d) i.value = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  $("d-times").append(i);
  $("d-more").hidden = $("d-times").children.length >= MAX;
}
const first = new Date();
first.setHours(20, 0, 0, 0);
for (let i = 2; i < 5; i++) { const d = new Date(first); d.setDate(d.getDate() + i); addTime(d); }
const starts = () => [...document.querySelectorAll("input.d-time")].map((i) => i.value).filter(Boolean).map((v) => new Date(v).toISOString());
const title = () => $("d-what").value.trim() || "Game night";
// Discord's own long format, for the place that's picked.
const long = (iso) => new Date(iso).toLocaleString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: zone });
function show() {
  const box = $("d-looks"), line = (...kids) => { const p = document.createElement("div"); p.append(...kids); return p; };
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
  box.replaceChildren(line(mk("strong", "", title()), ": when can you make it?"), ...starts().map((s, i) => line(i + 1 + ". ", mk("span", "t", long(s)))),
    line("Tap the times you can make, no account needed: ", mk("span", "lnk", made ? made.group_link : "your link")));
}
const PLACES = [["You", here], ["Los Angeles", "America/Los_Angeles"], ["New York", "America/New_York"], ["London", "Europe/London"], ["Berlin", "Europe/Berlin"], ["Tokyo", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"]];
$("d-zones").replaceChildren(...PLACES.filter((p, i) => !i || p[1] !== here).slice(0, 6).map(([label, z]) => {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = label; b.setAttribute("aria-pressed", String(label === "You"));
  b.onclick = () => { zone = z; for (const x of $("d-zones").children) x.setAttribute("aria-pressed", String(x === b)); show(); };
  return b;
}));
async function copy(text, button) {
  const was = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; setTimeout(() => { button.textContent = was; }, 2000); return true; } catch (e) { return false; }
}
$("d-more").onclick = () => { const v = [...document.querySelectorAll("input.d-time")].map((i) => i.value).filter(Boolean).pop(); const d = v ? new Date(v) : new Date(first); d.setDate(d.getDate() + 1); addTime(d); show(); };
$("d-form").addEventListener("input", show);
$("d-copy-times").onclick = async () => {
  const s = starts();
  if (!s.length) { $("d-say").textContent = "Pick at least one time."; return; }
  const text = discordText(title(), s);
  $("d-say").textContent = (await copy(text, $("d-copy-times"))) ? "" : text;
};
$("d-make").onclick = async () => {
  const name = $("d-name").value.trim(), s = starts();
  if (s.length < 2) { $("d-say").textContent = "Pick at least two times."; return; }
  if (!name) { $("d-say").textContent = "Add your first name."; $("d-name").focus(); return; }
  $("d-make").disabled = true;
  $("d-say").textContent = "";
  try {
    const r = await fetch("/api/group-links", { method: "POST", headers: { "content-type": "application/json", "x-swish-client": "${DISCORD_PAGE_CLIENT}" }, body: JSON.stringify({ name, what: title(), times: s, timezone: here }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
    made = d;
    const text = discordText(title(), s, d.group_link);
    $("d-msg").textContent = text;
    $("d-copy").onclick = () => copy(text, $("d-copy"));
    $("d-private").href = d.organizer_link;
    $("d-copy-private").onclick = () => copy(d.organizer_link, $("d-copy-private"));
    $("d-form").hidden = true;
    $("d-made").hidden = false;
    show();
  } catch (e) { $("d-say").textContent = e.message; }
  $("d-make").disabled = false;
};
show();
})();
</script>
</main></body></html>`;
}
