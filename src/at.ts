// /at/<time>?what=Raid: one link for one time, shown to each visitor in their own time zone, with a countdown and a calendar file.
// /at makes one, in the browser. Nothing is stored: the time and the name are in the link (src/at-time.ts).
//
// Anyone can write a name into a link, so index.ts drops names that look like a web address or like Swish, these pages stay out
// of search, and the page says who wrote it: whoever sent it.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { atPath, setAs, type At } from "./at-time";
import { feedbackHtml } from "./feedback";
import { LINK_LIKE } from "./group-links";
import { footer, groupLinkWidget, head, ldJson, widgetStyles } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";

export const AT_WHAT_MAX = 80;
const withWhat = (path: string, what: string | null) => path + (what ? `?what=${encodeURIComponent(what)}` : "");

// Lines for a calendar file; index.ts folds them. An hour, because the link doesn't say how long it lasts.
export function atIcs(t: At, what: string | null, origin: string): string[] {
  const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
  let h = 0;
  for (const c of what ?? "") h = (h * 31 + c.codePointAt(0)!) >>> 0; // two plans at the same time stay two entries
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//At//EN", "BEGIN:VEVENT", `UID:at-${t.at}-${h.toString(36)}@swish.vibe-research.net`, `DTSTAMP:${z(t.at)}`, `DTSTART:${z(t.at)}`, `DTEND:${z(t.at + 3600000)}`,
    `SUMMARY:${icsText(what ?? "Planned time")}`, `DESCRIPTION:${icsText(origin + withWhat(atPath(t), what))}`, "END:VEVENT", "END:VCALENDAR"];
}

const styles = `
main { max-width: 560px; }
.a-label { font-size: 14px; color: var(--muted); margin: 26px 0 2px; }
.a-when { font-size: 27px; font-weight: 600; line-height: 1.25; margin: 0; }
.a-count { font-size: 18px; margin: 8px 0 0; min-height: 1.5em; font-variant-numeric: tabular-nums; }
.a-set { color: var(--muted); font-size: 14px; margin: 8px 0 0; }
.a-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 18px 0 0; }
.a-btn { font: inherit; display: inline-block; min-height: 44px; padding: 10px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; }
.a-btn.primary { background: var(--text); color: var(--bg); }
.a-places { list-style: none; padding: 0; margin: 0; }
.a-places li { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 15px; }
.a-places li span:first-child { color: var(--muted); }
main input.big { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); margin: 4px 0 14px; }
#a-link { overflow-wrap: anywhere; background: var(--soft); border-radius: 8px; padding: 12px; font-size: 14px; margin: 14px 0 0; }
#a-say { min-height: 1.5em; margin: 8px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
.widget details { border: 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

const COPY_JS = `async function copy(text, button) {
  const was = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; setTimeout(() => { button.textContent = was; }, 2000); } catch (e) { window.prompt("Copy this:", text); }
}`;

export function atPage(origin: string, t: At, what: string | null, now: number): string {
  const path = withWhat(atPath(t), what), set = setAs(t, now);
  const cfg = JSON.stringify({ at: new Date(t.at).toISOString(), what: what ?? "", link: origin + path }).replace(/</g, "\\u003c");
  return `${head(origin, path, what ? `${what}: ${set}` : set, "Open it to see this in your own time zone, with a countdown and a calendar button.", `<meta name="robots" content="noindex">\n<style>${widgetStyles}${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${what ? escapeHtml(what) : "When is that for you?"}</h1>
  <p class="a-label" id="a-label">The time</p>
  <p class="a-when"><time datetime="${new Date(t.at).toISOString()}" id="a-when">${escapeHtml(set)}</time></p>
  <p class="a-count" id="a-count"></p>
  <p class="a-set">Sent as ${escapeHtml(set)}, by whoever shared this link.</p>
  <div class="a-row"><a class="a-btn primary" id="a-cal" href="${escapeHtml(withWhat(`${atPath(t)}.ics`, what))}">Add to calendar</a><button class="a-btn" id="a-copy">Copy link</button><button class="a-btn" id="a-discord" title="Shows each person their own time inside Discord">Copy for Discord</button></div>
  ${groupLinkWidget({ what: what ?? "Our plan", ref: "at", days: "evenings", hour: 19, minutes: 120, first: new Date(t.at).toISOString(), oneField: true, heading: "Not sure everyone can make it? Offer three times.", intro: "Get a link for the group chat. Everyone taps the times they can make, with no app and no account." })}
  <h2>In other places</h2>
  <ul class="a-places" id="a-places"></ul>
  <p style="margin-top:22px"><a href="/at">Make a link like this for another time</a></p>
  ${feedbackHtml("plan", "at", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const A = ${cfg}, $ = (id) => document.getElementById(id), at = new Date(A.at);
${SHARE_LINKS_JS}
${COPY_JS}
// "2 days, 3 hours": the two largest parts, so it's exact enough near the time and calm far from it.
function span(ms) {
  const s = Math.floor(ms / 1000), parts = [[Math.floor(s / 86400), "day"], [Math.floor(s / 3600) % 24, "hour"], [Math.floor(s / 60) % 60, "minute"], [s % 60, "second"]];
  const i = parts.findIndex((p) => p[0]);
  return i < 0 ? "0 seconds" : parts.slice(i, i + 2).filter((p) => p[0]).map((p) => p[0] + " " + p[1] + (p[0] === 1 ? "" : "s")).join(", ");
}
function countdown(left) { return left > 0 ? "In " + span(left) : left > -60000 ? "Now" : "Started " + span(-left) + " ago"; }
const fmt = { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" };
$("a-when").textContent = at.toLocaleString("en-US", fmt);
$("a-label").textContent = "In your time zone, " + (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC").replace(/_/g, " ");
const tick = () => { $("a-count").textContent = countdown(at - Date.now()); };
tick();
setInterval(tick, 1000);
if (at < Date.now() - 3600000) { $("w-h").textContent = "That's passed. Planning the next one?"; $("a-cal").hidden = true; }
$("a-copy").onclick = () => copy(A.link, $("a-copy"));
$("a-discord").onclick = () => { const s = Math.floor(at / 1000); copy((A.what ? "**" + discordName(A.what) + "**: " : "") + "<t:" + s + ":F> (<t:" + s + ":R>)", $("a-discord")); };
const short = (zone) => at.toLocaleString("en-US", Object.assign({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, zone ? { timeZone: zone } : {}));
$("a-places").replaceChildren(...[["Los Angeles", "America/Los_Angeles"], ["New York", "America/New_York"], ["London", "Europe/London"], ["Berlin", "Europe/Berlin"], ["Mumbai", "Asia/Kolkata"], ["Tokyo", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"]]
  .filter((p) => short(p[1]) !== short()).map((p) => { const li = document.createElement("li"); for (const x of [p[0], short(p[1])]) { const n = document.createElement("span"); n.textContent = x; li.append(n); } return li; }));
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["What do people see when they open it?", "The date and time where they are, a countdown, and a button that adds it to their calendar. They don't need an app or an account."],
  ["Does it handle daylight saving time?", "Yes. The link means one exact moment, so it's right on both sides of a clock change."],
  ["Do you store the time or the name?", "No. Both are in the link itself."],
  ["Can I write the link by hand?", "Yes: /at/2027-03-05T2000-0500?what=Raid means 8:00 PM on March 5, five hours behind UTC."],
];

export function atMakerPage(origin: string, unreadable = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const title = "Share a time: one link, everyone sees it in their own time zone";
  return `${head(origin, "/at", `${title} \u00b7 Swish`, "Pick a time and get a link. Whoever opens it sees that time where they are, with a countdown and a calendar button. Free, no account.", `${unreadable ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}\n<style>${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${title}</h1>
  <p class="lede">${unreadable ? "The time in that link can't be read, so here's a way to make a new one." : "No more \u201cis that my time or yours?\u201d Works in any chat, with a countdown and a calendar button."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <label for="a-what" style="display:block;margin-top:20px">What's happening? (optional)</label><input class="big" id="a-what" maxlength="${AT_WHAT_MAX}" placeholder="Raid night">
  <label for="a-time">When, in your time zone (<span id="a-zone"></span>)</label><input class="big" id="a-time" type="datetime-local">
  <div id="a-link"></div>
  <div class="a-row"><button class="a-btn primary" id="a-copy">Copy link</button><a class="a-btn" id="a-open" target="_blank" rel="noopener">See it</a></div>
  <p id="a-say" role="status"></p>
  <p>Not sure when everyone's free? <a href="/plan/find-a-time-with-friends">Offer a few times instead</a>, or make a <a href="/discord-time-poll">time poll for Discord</a>. Friends far apart? See <a href="/fair">who has it worst</a>.</p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  ${feedbackHtml("plan", "at-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const $ = (id) => document.getElementById(id), pad = (n) => String(n).padStart(2, "0"), LINKISH = new RegExp(${JSON.stringify(LINK_LIKE.source).replace(/</g, "\\u003c")}, "iu");
${COPY_JS}
// The clock as typed, and how far it is from UTC on that date (which daylight saving time changes).
function makeLink(value, what) {
  const o = -new Date(value).getTimezoneOffset(), a = Math.abs(o);
  return location.origin + "/at/" + value.slice(0, 16).replace(":", "") + (o ? (o < 0 ? "-" : "+") + pad(Math.floor(a / 60)) + pad(a % 60) : "Z") + (what ? "?what=" + encodeURIComponent(what) : "");
}
$("a-zone").textContent = (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC").replace(/_/g, " ");
const d = new Date();
d.setDate(d.getDate() + 1);
$("a-time").value = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T20:00";
function show() {
  const v = $("a-time").value, what = $("a-what").value.trim(), bad = !v || LINKISH.test(what);
  $("a-say").textContent = !v ? "Pick a time." : bad ? "Leave web addresses out of the name." : "";
  $("a-copy").disabled = bad;
  $("a-open").hidden = $("a-link").hidden = bad;
  if (!bad) $("a-open").href = $("a-link").textContent = makeLink(v, what);
}
$("a-what").oninput = $("a-time").oninput = show;
$("a-copy").onclick = () => copy($("a-link").textContent, $("a-copy"));
show();
})();
</script>
</main></body></html>`;
}
