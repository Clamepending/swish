// /club: a group that meets again and again gets one calendar address. Everyone adds it once. The next date shows up in it, and once
// they've met, an entry that asks for the next one: "Pick the next date", with a poll (an ordinary group link). When it's settled,
// that entry becomes the date. index.ts opens and closes the polls (clubNow).
//
// Calendars fetch on their own schedule, some once a day or less, so nothing here may promise that an entry shows up at once.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { CAME_FROM_JS } from "./clean-links";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";

export const CLUB_CLIENT = "club"; // as polls made here are counted in stats
export const CLUB_WHAT_MAX = 60;
export const CLUB_LENGTH = 2 * 3600000; // how long an entry lasts
export const CLUB_STEPS = ["home", "link", "shared"] as const; // what a browser may count; also column names

export type Club = { token: string; what: string; name: string; timezone: string; every: "2weeks" | "month"; run_hash: string; created_at: number };
export type ClubDate = { n: number; usual: string; start: number | null; plan_id: number | null; open: number; seq: number; changed_at: number; poll: string | null };

// Lines for the calendar; index.ts folds them. today: "20270114" where the club is. An open question moves along with today, so it
// stays in sight until it's answered.
export function clubIcs(c: Club, dates: ClubDate[], origin: string, today: string): string[] {
  const z = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, ""), link = `${origin}/club/${c.token}`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Club//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `NAME:${icsText(c.what)}`, `X-WR-CALNAME:${icsText(c.what)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    ...dates.filter((d) => (d.open ? d.poll : d.start !== null)).flatMap((d) => [
      "BEGIN:VEVENT", `UID:club-${c.token}-${d.n}@swish.vibe-research.net`, `DTSTAMP:${z(d.changed_at)}`, `LAST-MODIFIED:${z(d.changed_at)}`, `SEQUENCE:${d.seq}`,
      ...(d.open
        ? [`DTSTART;VALUE=DATE:${today}`, "TRANSP:TRANSPARENT", `SUMMARY:${icsText(`Pick the next date: ${c.what}`)}`,
          `DESCRIPTION:${icsText(`Tap the times you can make, no account needed: ${origin}/g/${d.poll}`)}\\n\\n${icsText(`This entry turns into the date once it's picked: ${link}`)}`, `URL:${origin}/g/${d.poll}`]
        : [`DTSTART:${z(d.start!)}`, `DTEND:${z(d.start! + CLUB_LENGTH)}`, `SUMMARY:${icsText(c.what)}`, `DESCRIPTION:${icsText(`Every date for ${c.what}: ${link}`)}`, `URL:${link}`]),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
}

const SLOW = "Calendars check for changes when they like: often within hours, but Google can take a day or more. This page is always up to date.";

const styles = `
main { max-width: 560px; }
h1 { overflow-wrap: anywhere; }
label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.c-in { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); margin: 0 0 8px; }
.c-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 0; }
.c-btn { font: inherit; display: inline-block; min-height: 44px; padding: 10px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); cursor: pointer; text-decoration: none; }
.c-btn.primary { background: var(--text); color: var(--bg); }
.c-btn.big { width: 100%; min-height: 54px; font-size: 18px; font-weight: 600; margin-top: 14px; text-align: center; white-space: normal; overflow-wrap: anywhere; }
.c-btn:disabled { opacity: .5; }
.c-pick { display: flex; gap: 10px; align-items: flex-start; font-size: 16px; color: var(--text); margin: 10px 0 0; cursor: pointer; }
.c-pick input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; }
.c-now { font-size: 24px; font-weight: 600; line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
.c-time { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin: 10px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: space-between; }
.c-time > span { flex: 1 1 180px; }
.c-time small { display: block; color: var(--muted); font-size: 14px; }
.c-row + p, .c-time + p, p.muted + p.muted, #c-times + p { margin-top: 12px; }
.c-box { border: 1px solid var(--line); border-radius: 12px; padding: 4px 18px 18px; margin: 26px 0 0; }
.c-link { font: inherit; background: none; border: 0; padding: 10px 0; min-height: 44px; color: var(--text); text-decoration: underline; cursor: pointer; text-align: left; }
#c-say { min-height: 1.5em; margin: 10px 0 0; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
[hidden] { display: none !important; }
`;

const BROWSER_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
async function call(path, body) {
  const r = await fetch("/api/club" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
${CAME_FROM_JS}
const ref = cameFrom();
function count(step, key) {
  const today = new Date().toISOString().slice(0, 10), k = "swish_club_" + key;
  if (kept(k) === today) return;
  keep(k, today);
  fetch("/api/club/count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step, ref }), keepalive: true }).catch(() => {});
}`;

export function clubPage(origin: string, c: Club): string {
  const path = `/club/${c.token}`, link = origin + path, city = c.timezone.split("/").pop()!.replace(/_/g, " ");
  const cfg = JSON.stringify({ token: c.token, what: c.what, link }).replace(/</g, "\\u003c");
  return `${head(origin, path, c.what, "Add the calendar once. Every date shows up in it, and so does the question when it's time to pick the next one.", `<meta name="robots" content="noindex">\n<style>${styles}</style>`, "og-club")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(c.what)}</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="c-now" id="c-now" role="status"></p>
  <p class="muted" id="c-next"></p>
  <a class="c-btn primary big" id="c-poll" hidden>Tap the times you can make</a>
  <p id="c-say" role="alert"></p>

  <h2>Get every date in your calendar</h2>
  <p>Add it once. The dates come to you, and so does the question when it's time to pick the next one.</p>
  <div class="c-row"><a class="c-btn" id="c-apple">Apple Calendar</a><a class="c-btn" id="c-google" target="_blank" rel="noopener">Google Calendar</a><a class="c-btn" id="c-outlook" target="_blank" rel="noopener">Outlook</a><button class="c-btn" id="c-address">Copy the address</button></div>
  <p class="muted">Google Calendar: do this on a computer. Its phone app can't add a calendar like this one, but shows it once it's there.</p>
  <p class="muted">${SLOW}</p>

  <h2>Send it to the group</h2>
  <div class="c-row"><button class="c-btn primary" id="c-native" hidden>Share\u2026</button><a class="c-btn" id="c-wa" target="_blank" rel="noopener">WhatsApp</a><a class="c-btn" id="c-sms">Messages</a><button class="c-btn" id="c-copy">Copy</button></div>

  <div class="c-box" id="c-run" hidden>
    <h2>You run this one</h2>
    <div id="c-times"></div>
    <p class="muted" id="c-auto" hidden>If you do nothing, the time most people can make is picked two days before the first one.</p>
    <div id="c-moving" hidden><label for="c-when">Move it (time in ${escapeHtml(city)})</label><input class="c-in" type="datetime-local" id="c-when"><button class="c-btn" id="c-move">Move the date</button></div>
    <h2>Your private link</h2>
    <p class="muted">Only this browser knows you run it. Keep this link somewhere, to do it from another one. Don't send it to the group.</p>
    <div class="c-row"><button class="c-btn" id="c-private">Copy my private link</button></div>
    <button class="c-link" id="c-end">End this and delete everything</button>
  </div>
  <p style="margin-top:22px"><a href="/club?ref=club">Make one for another group</a></p>
  ${feedbackHtml("plan", "club", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const C = ${cfg};
${BROWSER_JS}
${SHARE_LINKS_JS}
// The code that runs the club comes after the # of the private link. This browser keeps it, and it leaves the address bar.
const RUN = "swish_club_run:" + C.token, given = (location.hash.match(/^#run=([0-9a-f]{32})$/) || [])[1];
if (given) { keep(RUN, given); history.replaceState(null, "", location.pathname); }
const run = given || kept(RUN) || undefined;
// Each browser's calendar address has a random code of its own, so calendars can be counted without knowing whose they are.
const FEED = "swish_club_feed:" + C.token;
let feed = kept(FEED);
if (!/^[0-9a-f]{8}$/.test(feed || "")) { feed = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join(""); keep(FEED, feed); }
const address = C.link + ".ics?s=" + feed, webcal = address.replace(/^https?:/, "webcal:");
$("c-apple").href = webcal;
$("c-google").href = "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(webcal);
$("c-outlook").href = "https://outlook.live.com/calendar/0/addfromweb?url=" + encodeURIComponent(address) + "&name=" + encodeURIComponent(C.what);
$(/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? "c-apple" : "c-google").classList.add("primary");
const when = (iso) => new Date(iso).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
let text = "", state = null;
function draw(d) {
  state = d;
  const now = d.next ? "Next: " + when(d.next.start) : d.poll ? "Pick the next date" : "No date yet";
  if ($("c-now").textContent !== now) $("c-now").textContent = now; // unchanged text isn't read out again
  $("c-next").textContent = d.next ? "Once you've met, it asks everyone for the next date."
    : d.poll ? (d.poll.answers ? d.poll.answers + (d.poll.answers === 1 ? " person has" : " people have") + " answered." : "Nobody has answered yet.") : "The question for the next one is on its way. Look again in an hour.";
  $("c-poll").hidden = !d.poll;
  if (d.poll) $("c-poll").href = d.poll.link;
  text = d.next ? C.what + ": next is " + d.next.local + ". Get every date in your calendar: " + C.link
    : d.poll ? C.what + ": pick the next date, and get every date in your calendar: " + C.link : C.what + ": get every date in your calendar: " + C.link;
  const l = shareLinks(text);
  $("c-wa").href = l.whatsapp; $("c-sms").href = l.sms;
  $("c-run").hidden = !d.runs;
  if (!d.runs) return;
  $("c-moving").hidden = !d.next;
  if (d.next && document.activeElement !== $("c-when")) $("c-when").value = d.next.wall;
  $("c-auto").hidden = !d.poll;
  $("c-times").textContent = "";
  (d.poll ? d.poll.times : []).forEach((t, i) => {
    const row = document.createElement("div"), who = document.createElement("span"), names = document.createElement("small"), b = document.createElement("button");
    row.className = "c-time"; b.className = "c-btn"; b.textContent = "Pick this"; b.setAttribute("aria-label", "Pick " + when(t.start));
    who.textContent = when(t.start); names.textContent = t.who.length ? t.who.join(", ") : "Nobody yet";
    who.append(names); row.append(who, b); $("c-times").append(row);
    b.onclick = () => act({ settle: i }, b);
  });
}
const fail = (e) => { if (e.status === 404) location.reload(); else $("c-say").textContent = e.message; };
async function act(body, button) {
  button.disabled = true;
  $("c-say").textContent = "";
  try {
    const d = await call("/" + C.token, Object.assign({ run }, body));
    if (d.ended) location.href = "/club"; else { draw(d); if (!body.end) window.scrollTo({ top: 0 }); }
  } catch (e) { fail(e); }
  button.disabled = false;
}
$("c-move").onclick = () => { if ($("c-when").value) act({ move: $("c-when").value.slice(0, 16) }, $("c-move")); };
$("c-end").onclick = () => { if (window.confirm("Delete " + C.what + " for everyone? Its dates leave their calendars.")) act({ end: true }, $("c-end")); };
const shared = () => count("shared", "shared:" + C.token);
async function copy(id, what) {
  const b = $(id), was = b.dataset.label || (b.dataset.label = b.textContent);
  try { await navigator.clipboard.writeText(what); b.textContent = "Copied"; setTimeout(() => { b.textContent = was; }, 2000); } catch (e) { window.prompt("Copy this:", what); }
}
$("c-copy").onclick = () => { copy("c-copy", text); shared(); };
$("c-address").onclick = () => copy("c-address", address);
$("c-private").onclick = () => copy("c-private", C.link + "#run=" + run);
$("c-wa").onclick = $("c-sms").onclick = shared;
$("c-native").hidden = !navigator.share;
$("c-native").onclick = () => navigator.share({ text }).then(shared).catch(() => {});
const look = () => call("/" + C.token, { run }).then(draw).catch((e) => { if (e.status === 404) location.reload(); else if (!state) $("c-say").textContent = e.message; });
look();
count("link", "link:" + C.token);
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });
})();
</script>
</main></body></html>`;
}

const FAQ: [string, string][] = [
  ["What do people see in their calendar?", "The next date, like any other entry. Once you've met, a new all-day entry shows up: \u201cPick the next date\u201d, with a link to a poll. When the date is picked, that entry turns into it."],
  ["Who picks the date?", "Whoever made it can pick any time. If they don't, the time most people can make is picked two days before the first one. If nobody answers, it asks again about the time after."],
  ["How fast does a change show up?", `${SLOW} So for a change on the same day, tell the group as well.`],
  ["Which calendars work?", "Apple, Google, Outlook, and any other that can add a calendar by its web address. With Google you add it on a computer, and then it's on your phone too."],
  ["Does anyone need an account?", "No. People add the calendar and tap times, with just a first name on the poll. Nobody gets an email from us."],
  ["Can I change or end it?", "Yes, on the same page, in the browser you made it in or with your private link. If no date is settled for 120 days, it's deleted."],
];

export function clubMakerPage(origin: string, over = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return `${head(origin, "/club", "Shared calendar for a book club or game night that polls for the next date \u00b7 Swish", "One calendar your book club, game table or poker night adds once. The next date shows up in it, and so does a poll when it's time to pick another. Free, no account.", `${over ? '<meta name="robots" content="noindex">\n' : ""}${ldJson(faq)}
<style>${styles}</style>`, "og-club")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>The calendar that asks when you're meeting next</h1>
  <p class="lede">${over ? "That one has ended. Want to make a new one?" : "For a book club, a D&amp;D table or a poker night. Everyone adds one calendar, once. The next date shows up in it. After you've met, so does a poll for the one after."}</p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <label for="c-what">What's the group?</label><input class="c-in" id="c-what" maxlength="${CLUB_WHAT_MAX}" placeholder="Book club">
  <label for="c-name">Your first name</label><input class="c-in" id="c-name" autocomplete="given-name" maxlength="60">
  <label for="c-first">When's the next one?</label><input class="c-in" type="datetime-local" id="c-first">
  <label class="c-pick"><input type="checkbox" id="c-ask"><span>Not settled yet. Ask everyone about this day and two others.</span></label>
  <label for="c-every">How often do you meet?</label><select class="c-in" id="c-every"><option value="month">About once a month</option><option value="2weeks">Every two weeks</option></select>
  <button class="c-btn primary big" id="c-make">Make the calendar</button>
  <p id="c-say" role="alert"></p>
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Just meeting once? <a href="/plan/find-a-time-with-friends">Find a time with friends</a>. Rather meet on birthdays? <a href="/birthdays?ref=club">Keep everyone's in one calendar</a>. Snacks for a team? <a href="/snack-schedule?ref=club">Make a snack schedule</a>.</p>
  ${feedbackHtml("plan", "club-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${BROWSER_JS}
const first = new Date(Date.now() + 7 * 86400000), pad = (n) => String(n).padStart(2, "0");
$("c-first").value = first.getFullYear() + "-" + pad(first.getMonth() + 1) + "-" + pad(first.getDate()) + "T19:00";
$("c-make").onclick = async () => {
  for (const [id, need] of [["c-what", "Say what the group is."], ["c-name", "Add your first name."], ["c-first", "Pick a day and a time."]]) {
    if (!$(id).value.trim()) { $("c-say").textContent = need; $(id).focus(); return; }
  }
  $("c-make").disabled = true;
  $("c-say").textContent = "";
  try {
    const d = await call("", { what: $("c-what").value.trim(), name: $("c-name").value.trim(), first: $("c-first").value.slice(0, 16), ask: $("c-ask").checked, every: $("c-every").value,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", ref });
    location.href = "/club/" + d.token + "#run=" + d.private_link.split("#run=")[1];
  } catch (e) { $("c-say").textContent = e.message; }
  $("c-make").disabled = false;
};
count("home", "home");
})();
</script>
</main></body></html>`;
}
