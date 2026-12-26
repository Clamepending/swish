// /days-off: which 2027 days off people in different countries share, and the breaks they could take together (dates in src/holidays.ts).
// The answer is in the HTML, so it can be read and found without a script. The script only turns ticked breaks into a /decide poll.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { TOUCHED_JS } from "./touched";
import { CAME_FROM_JS } from "./clean-links";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson, planHeaders, trail } from "./guides";
import { breaks, COUNTRIES, freeWeekends, MAX_COUNTRIES, pathFor, sharedDays, type Break, type Country } from "./holidays";
import { DECIDE_MAX, DECIDE_TEXT_MAX } from "./decide";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";

export const and = (l: string[]) => (l.length < 3 ? l.join(" and ") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const fmt = (o: Intl.DateTimeFormatOptions) => (d: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(Date.parse(d));
export const long = fmt({ weekday: "long", month: "long", day: "numeric" }), short = fmt({ weekday: "short", month: "short", day: "numeric" }), md = fmt({ month: "short", day: "numeric" });
export const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// The page's form goes to /days-off?c=uk&c=us, which sends the browser to the pair's own address.
export const daysOffHeaders = { ...planHeaders, "content-security-policy": planHeaders["content-security-policy"].replace("form-action 'none'", "form-action 'self'") };

export function daysOffPaths(): string[] {
  return COUNTRIES.flatMap((a, i) => COUNTRIES.slice(i + 1).map((b) => pathFor([a, b])));
}

export const styles = `
main { max-width: 640px; }
main p { margin: 0 0 12px; }
form .c-btn { margin-bottom: 18px; }
.c-pick { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; border: 0; padding: 0; }
.c-pick legend { padding: 0; margin: 0 0 8px; font-weight: 500; }
.c-pick label { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; padding: 8px 14px; border: 1px solid var(--line); border-radius: 22px; cursor: pointer; }
.c-pick label:has(input:checked) { border-color: var(--text); box-shadow: inset 0 0 0 1px var(--text); }
.c-pick input, .b input { width: 18px; height: 18px; margin: 0; accent-color: var(--text); flex: none; }
.c-btn { font: inherit; display: inline-flex; align-items: center; justify-content: center; min-height: 44px; box-sizing: border-box; padding: 10px 16px; border: 0; border-radius: 8px; background: var(--soft); color: var(--text); text-decoration: none; cursor: pointer; }
.c-btn.primary { background: var(--text); color: var(--bg); font-weight: 600; }
.c-btn.big { width: 100%; min-height: 54px; font-size: 18px; margin-top: 16px; }
.c-btn:disabled { opacity: .5; }
.c-row { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0; }
.list { list-style: none; margin: 12px 0; padding: 0; border-top: 1px solid var(--line); }
.list li { border-bottom: 1px solid var(--line); padding: 11px 0; margin: 0; }
.list small, .hint { display: block; font-size: 14px; color: var(--muted); }
.b { display: flex; align-items: flex-start; gap: 12px; cursor: pointer; }
.b input { margin-top: 3px; }
.t-wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 15px; }
th, td { text-align: left; vertical-align: top; padding: 8px 10px 8px 0; border-bottom: 1px solid var(--line); }
td:first-child { white-space: nowrap; }
td small { display: block; color: var(--muted); }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
.pairs { columns: 2; padding: 0; list-style: none; }
.pairs li { margin: 0; padding: 5px 0; break-inside: avoid; }
@media (max-width: 420px) { .pairs { columns: 1; } }
#c-say { min-height: 1.4em; }
[hidden] { display: none !important; }
`;

const picker = (chosen: Country[], button: string, ref: string) => `<form action="/days-off" method="get">
    <fieldset class="c-pick"><legend>Where does everyone live?</legend>
    ${COUNTRIES.map((c) => `<label><input type="checkbox" name="c" value="${c.slug}"${chosen.includes(c) ? " checked" : ""}>${escapeHtml(c.short)}</label>`).join("")}
    </fieldset>${ref ? `<input type="hidden" name="ref" value="${ref}">` : ""}
    <button class="c-btn primary">${button}</button>
  </form>`;

// Counts a step once a day per browser.
export const countJs = (tool: string) => `${CAME_FROM_JS}
const ref = cameFrom();
function count(step) {
  const today = new Date().toISOString().slice(0, 10), k = "swish_${tool}_" + step;
  try { if (localStorage.getItem(k) === today) return; localStorage.setItem(k, today); } catch (e) {}
  fetch("/api/count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool: "${tool}", step, ref }), keepalive: true }).catch(() => {});
}
${TOUCHED_JS}`;

export function daysOffHubPage(origin: string, chosen: Country[], problem = "", ref = ""): string {
  return `${head(origin, "/days-off", "Shared public holidays in 2027: which days off do two countries have in common? \u00b7 Swish", "Friends or family in different countries? See the 2027 public holidays you share, the long weekends that work for everyone, and how much leave each of you needs.", `<style>${styles}</style>`, "og-days-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Which days off do you all have in 2027?</h1>
  <p class="lede">For friends and family in different countries who want to take one trip. See the public holidays you share, the long weekends that work, and how much leave each of you needs.</p>
  ${problem ? `<p role="alert"><b>${escapeHtml(problem)}</b></p>` : ""}
  ${picker(chosen, "Show the days", ref)}
  <p class="hint">Up to ${MAX_COUNTRIES} countries. The dates were checked in December 2026 against a published list for each country, linked on its page.</p>
  <h2>Any two countries</h2>
  ${COUNTRIES.slice(0, -1).map((a, i) => `<h3>${escapeHtml(cap(a.name))}</h3><ul class="pairs">${COUNTRIES.slice(i + 1).map((b) => `<li><a href="${pathFor([a, b])}">${escapeHtml(a.short)} and ${escapeHtml(b.short)}</a></li>`).join("")}</ul>`).join("\n  ")}
  <p>Want the dates themselves? <a href="/public-holidays-2027">Every 2027 public holiday in these countries</a>, as a table, CSV or JSON. Or <a href="/calendar-2027">a 2027 calendar to print</a>, for one country.</p>
  <p>Know the day already? <a href="/fair?ref=daysoff">Find a fair hour for a call</a> across time zones. How far does your leave go? <a href="/time-off?ref=daysoff">Plan it, then add someone else's</a>. In a team? <a href="/whos-off?ref=daysoff">See who's off when</a>.</p>
  ${feedbackHtml("plan", "daysoff", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
${countJs("daysoff")}
count("home");
})();
</script>
</main></body></html>`;
}

// Ticked breaks (inputs with data-option) become a /decide poll. The script needs $, count and SHARE_LINKS_JS, and comes last: it returns when there's no poll.
export const POLL_HTML = `<button class="c-btn primary big" id="c-make" hidden>Ask the group which one</button>
  <p id="c-say" role="alert"></p>
  <div id="c-after" hidden>
    <h3>Send it to the group</h3>
    <p class="hint" id="c-text"></p>
    <div class="c-row"><button class="c-btn primary" id="c-native" hidden>Share\u2026</button><a class="c-btn" id="c-wa" target="_blank" rel="noopener">WhatsApp</a><a class="c-btn" id="c-sms">Messages</a><button class="c-btn" id="c-copy">Copy</button><a class="c-btn" id="c-open">Answer it yourself</a></div>
  </div>`;
export const pollJs = (ref: string, question: string, ask: string) => `const MAX = ${DECIDE_MAX}, make = $("c-make");
if (!make) return;
make.hidden = false;
const ticks = () => [...document.querySelectorAll("[data-option]")].filter((x) => x.checked);
const say = (t) => { $("c-say").textContent = t; };
// The same mark /decide uses for this browser, so whoever makes the poll here can settle it there.
let me = null;
try { me = localStorage.getItem("swish_decide"); } catch (e) {}
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem("swish_decide", me); } catch (e) {}
}
document.addEventListener("change", (e) => { if (e.target.dataset && e.target.dataset.option) { say(""); $("c-after").hidden = true; make.hidden = false; } });
make.onclick = async () => {
  const options = ticks().map((x) => x.dataset.option);
  if (options.length < 2) return say("Tick at least two.");
  if (options.length > MAX) return say("Tick " + MAX + " at most.");
  make.disabled = true; say("");
  try {
    const r = await fetch("/api/decide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ me, question: ${JSON.stringify(question)}, options, ref: "${ref}" }), signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined })
      .catch(() => { throw new Error("No answer. Check your connection and try again."); });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
    count("made");
    const text = ${JSON.stringify(ask)} + " Say yes to every break you can make: " + d.link, to = shareLinks(text);
    $("c-text").textContent = text; $("c-wa").href = to.whatsapp; $("c-sms").href = to.sms; $("c-open").href = d.link;
    $("c-wa").onclick = $("c-sms").onclick = () => count("shared");
    $("c-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("c-copy").textContent = "Copied"; count("shared"); } catch (e) { say("Select the text above and copy it."); } };
    if (navigator.share) { $("c-native").hidden = false; $("c-native").onclick = () => navigator.share({ text }).then(() => count("shared")).catch(() => {}); }
    $("c-after").hidden = false; make.hidden = true;
  } catch (err) { say(err.message); }
  make.disabled = false;
};`;

export const span = (b: Break) => `${short(b.start)} to ${short(b.end)}`;
export function leaveText(cs: Country[], b: Break): string {
  if (b.leave.every((n) => n === 0)) return "no leave needed";
  if (b.leave.every((n) => n === b.leave[0])) return `${days(b.leave[0])} of leave each`;
  return `leave: ${cs.map((c, i) => `${c.short} ${b.leave[i] ? days(b.leave[i]) : "none"}`).join(", ")}`;
}
// What the poll says: the dates, and the length when there's room for it.
export const optionText = (b: Break) => `${span(b)} (${b.days} days)`.slice(0, DECIDE_TEXT_MAX);

// The best few that leave a month to plan, or the best there are.
function best(cs: Country[], found: Break[], today: string, many = 3): Break[] {
  const worth = (b: Break) => b.days - b.leave.reduce((x, y) => x + y, 0) / cs.length;
  const month = new Date(Date.parse(today) + 30 * 864e5).toISOString().slice(0, 10), later = found.filter((b) => b.start > month);
  return (later.length < 2 ? [...found] : later).sort((a, b) => worth(b) - worth(a)).slice(0, many);
}
export const from = (today: string) => new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);

// /days-off/uk-and-us.ics: the days for a calendar that keeps fetching. The shared days, the best breaks of the year, and six weeks before each
// one (from January 4) a day to ask the others, with that break ticked on the page. It doesn't depend on today, so entries never move or vanish.
const CHECKED = "20261224T000000Z", CALENDAR_BREAKS = 5, ASK_AHEAD = 42, FIRST_ASK = "2027-01-04";
export function daysOffIcs(origin: string, cs: Country[]): string[] {
  const path = pathFor(cs), page = `${origin}${path}?ref=calendar`, who = and(cs.map((c) => c.name)), name = `Days off: ${and(cs.map((c) => c.short))}`;
  const move = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), plain = (d: string) => d.replace(/-/g, "");
  const top = best(cs, breaks(cs, "2027-01-01").short, "2027-01-01", CALENDAR_BREAKS), shared = sharedDays(cs);
  const holidays = (a: string, b: string) => cs.map((c) => { const l = c.days.filter((d) => d.date >= a && d.date <= b).map((d) => `${d.name} (${md(d.date)}${d.note ? `, ${d.note}` : ""})`); return `${c.short}: ${l.length ? l.join(", ") : "no public holiday"}.`; });
  const range = (b: Break) => `${md(b.start)} to ${b.start.slice(0, 7) === b.end.slice(0, 7) ? Number(b.end.slice(8)) : md(b.end)}`;
  const entry = (kind: string, start: string, end: string, summary: string, text: string[], url: string, of = start) => ({ start, lines: [
    "BEGIN:VEVENT", `UID:daysoff-${path.slice(10)}-${kind}-${of}@swish.vibe-research.net`, `DTSTAMP:${CHECKED}`, `DTSTART;VALUE=DATE:${plain(start)}`, `DTEND;VALUE=DATE:${plain(move(end, 1))}`,
    "TRANSP:TRANSPARENT", `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${[...text, url].map(icsText).join("\\n")}`, `URL:${url}`, "END:VEVENT"] });
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Days off//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `NAME:${icsText(name)}`, `X-WR-CALNAME:${icsText(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D",
    ...[
      ...shared.filter((d) => !top.some((b) => b.start <= d.date && d.date <= b.end)).map((d) =>
        entry("day", d.date, d.date, `Day off in ${who}${new Set(d.names).size === 1 ? `: ${d.names[0]}` : ""}`, [...holidays(d.date, d.date), "Every day off you share:"], page)),
      ...top.flatMap((b) => {
        const free = b.leave.every((n) => n === 0), at = `${page}#${b.start}`, early = move(b.start, -ASK_AHEAD), ask = early < FIRST_ASK ? FIRST_ASK : early;
        return [
          entry("break", b.start, b.end, free ? `Long weekend for ${who}: no leave needed` : `${b.days} days off for ${who} (${leaveText(cs, b)})`, [...holidays(b.start, b.end), "Ask your employer before you book. All the dates:"], at),
          entry("ask", ask, ask, `Ask the others: ${range(b)} off together?`, [`${b.days} days off, ${leaveText(cs, b)}.`, "Make a poll for the group, no account needed:"], at, b.start),
        ];
      }),
    ].sort((a, b) => (a.start < b.start ? -1 : 1)).flatMap((e) => e.lines),
    "END:VCALENDAR",
  ];
}

// GET /api/days-off: the same answer for an assistant. Only what's still to come.
export function daysOffAnswer(origin: string, cs: Country[], today: string, feed: string) {
  const every = sharedDays(cs), shared = every.filter((d) => d.date >= today), found = breaks(cs, from(today)), who = and(cs.map((c) => c.name)), path = `${origin}${pathFor(cs)}`;
  const each = <T>(l: T[]) => Object.fromEntries(cs.map((c, i) => [c.short, l[i]]));
  const out = (l: Break[]) => l.map(({ start, end, days, leave }) => ({ start, end, days, leave_days: each(leave) }));
  const top = best(cs, found.short, today).sort((a, b) => (a.start < b.start ? -1 : 1));
  const first = shared.length ? `Public holidays ${who} share in 2027: ${and(shared.map((d) => short(d.date)))}.`
    : every.length ? `${cap(who)} don't share any more public holidays on a weekday in 2027.` : `${cap(who)} don't share a public holiday on a weekday in 2027.`;
  return {
    year: 2027,
    countries: cs.map((c) => ({ name: c.short, about: c.about, source: c.source[1] })),
    shared_days: shared.map((d) => ({ date: d.date, weekday: fmt({ weekday: "long" })(d.date), names: each(d.names), notes: d.notes })),
    long_weekends: out(found.short),
    longer_breaks: out(found.weeks),
    share_text: [first, ...(top.length ? ["Breaks that could work for all of us:", ...top.map((b) => `- ${span(b)} (${b.days} days, ${leaveText(cs, b)})`)] : []), `See them all, or start a poll: ${path}?ref=shared`].join("\n"),
    page: `${path}?ref=assistant`,
    calendar: `${path}.ics?s=${feed}&ref=assistant`,
  };
}

export function daysOffPage(origin: string, cs: Country[], today: string): string {
  const path = pathFor(cs), who = and(cs.map((c) => c.name)), shorts = and(cs.map((c) => c.short)), pair = cs.length === 2;
  const shared = sharedDays(cs), found = breaks(cs, from(today));
  const n = shared.length, free = freeWeekends(cs, from(today));
  const ticked = new Set(best(cs, found.short, today)); // to start with
  const answer = n ? `${cap(who)} share ${n === 1 ? "1 public holiday on a weekday" : `${n} public holidays on weekdays`} in 2027: ${and(shared.map((d) => long(d.date)))}.`
    : `${cap(who)} don't share a public holiday on a weekday in 2027.`;
  const next = free.length ? ` You all get a long weekend without taking leave on ${and(free.map((b) => `${md(b.start)} to ${md(b.end)}`))}.`
    : found.short.length ? " Every long weekend takes a day or two of leave from someone." : "";
  const all = [...new Set(cs.flatMap((c) => c.days.map((d) => d.date)))].sort();
  const row = (b: Break, tick: boolean) => `<li><label class="b"><input type="checkbox" data-start="${b.start}" data-option="${escapeHtml(optionText(b))}"${tick ? " checked" : ""}><span>${escapeHtml(span(b))}<small>${b.days} days off, ${escapeHtml(leaveText(cs, b))}</small></span></label></li>`;
  const faq: [string, string][] = [
    [`How many public holidays do ${who} share in 2027?`, answer],
    ["Does everyone really get these days off?", `Not always. ${cs.map((c) => `${cap(c.name)}: ${c.about}`).join(" ")}`],
    ["How is the leave worked out?", "We assume everyone has Saturdays and Sundays off, then count the working days in between that aren't a public holiday in that country."],
  ];
  const crumbs = trail(origin, [["Days off", "/days-off"], [shorts, path]]), others = pair, webcal = `${origin}${path}.ics`.replace(/^https?:/, "webcal:");
  return `${head(origin, path, `${shorts}: shared public holidays and long weekends in 2027 \u00b7 Swish`, `${answer} See every long weekend that works for both, and how much leave each side needs.`.replace("both", pair ? "both" : "everyone").replace("each side", pair ? "each side" : "each of you").slice(0, 300),
    `${pair ? "" : `<meta name="robots" content="noindex">\n`}${crumbs.ld}${ldJson({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) })}
<style>${styles}</style>`, "og-days-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  ${crumbs.nav}
  <h1>Days off ${escapeHtml(who)} share in 2027</h1>
  <p class="lede">${escapeHtml(answer + next)}</p>
  ${n ? `<ul class="list">${shared.map((d) => `<li><b>${escapeHtml(long(d.date))}</b><small>${escapeHtml(new Set(d.names).size === 1 ? d.names[0] : cs.map((c, i) => `${c.short}: ${d.names[i]}`).join(". "))}${d.notes.length ? `. ${escapeHtml(d.notes.join(". "))}` : ""}</small></li>`).join("")}</ul>` : ""}
  ${found.short.length || found.weeks.length ? `<h2>Breaks you could take together</h2>
  <p>Tick the ones that could work and ask the group. Everyone says yes to what they can make, with no account.</p>
  ${found.short.length ? `<h3>Long weekends</h3><ul class="list">${found.short.map((b) => row(b, ticked.has(b))).join("")}</ul>` : ""}
  ${found.weeks.length ? `<h3>A week or more, for less leave than usual</h3><ul class="list">${found.weeks.map((b) => row(b, false)).join("")}</ul>` : ""}
  ${POLL_HTML}` : "<p>There are no more shared breaks left in 2027.</p>"}
  <h2 id="calendar">Put these in your calendar</h2>
  <p>A calendar with the days off you share, the five best breaks with the leave each of you needs, and a note about six weeks before each one: time to ask the others.</p>
  <div class="c-row"><a class="c-btn" id="k-apple" href="${escapeHtml(webcal)}">Apple Calendar</a><a class="c-btn" id="k-google" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}">Google Calendar</a><a class="c-btn" id="k-outlook" target="_blank" rel="noopener" href="https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(origin + path + ".ics")}&amp;name=${encodeURIComponent(`Days off: ${shorts}`)}">Outlook</a><button class="c-btn" id="k-copy" hidden>Copy the address</button></div>
  <p class="hint">Google Calendar: do this on a computer. Its phone app can't add a calendar like this one, but shows it once it's there. Anything else that takes a calendar address: <a href="${path}.ics">the calendar itself</a>. Dates are for 2027.</p>
  <h2>Every public holiday, side by side</h2>
  <div class="t-wrap"><table><thead><tr><th>2027</th>${cs.map((c) => `<th>${escapeHtml(c.short)}</th>`).join("")}</tr></thead><tbody>
  ${all.map((date) => `<tr><td>${short(date)}</td>${cs.map((c) => { const d = c.days.find((x) => x.date === date); return `<td>${d ? escapeHtml(d.name) + (d.note ? `<small>${escapeHtml(d.note)}</small>` : "") : ""}</td>`; }).join("")}</tr>`).join("\n  ")}
  </tbody></table></div>
  <h2>Who actually gets them</h2>
  ${cs.map((c) => `<p><b>${escapeHtml(cap(c.name))}.</b> ${escapeHtml(c.about)} <a href="${c.source[1]}" rel="noopener">Dates from ${escapeHtml(c.source[0])}</a>.</p>`).join("\n  ")}
  <p class="hint">Checked in December 2026. We assume everyone has Saturdays and Sundays off. Ask your employer before you book.</p>
  <h2>Someone lives somewhere else?</h2>
  ${picker(cs, "Show these countries", "")}
  ${others ? `<ul class="pairs">${cs.map((c) => COUNTRIES.filter((o) => !cs.includes(o)).slice(0, 5).map((o) => `<li><a href="${pathFor([c, o])}">${escapeHtml(and(COUNTRIES.filter((x) => x === c || x === o).map((x) => x.short)))}</a></li>`).join("")).join("")}<li><a href="/days-off">Any other pair</a></li></ul>` : `<p><a href="/days-off">Start again with other countries</a>.</p>`}
  <p>Planning a call instead? <a href="/fair?ref=daysoff">Find a fair hour</a> across time zones. How far does your leave go? <a href="/time-off?ref=daysoff">Plan it, then add someone else's</a>. In a team? <a href="/whos-off?ref=daysoff">See who's off when</a>.</p>
  ${feedbackHtml("plan", "daysoff", "Something wrong with a date? Tell us")}
  ${footer}
<script>
(() => {
${countJs("daysoff")}
${SHARE_LINKS_JS}
const $ = (id) => document.getElementById(id);
count("pair");
// Each calendar's address has a random code of its own, so calendars can be counted without knowing whose they are.
const ICS = ${JSON.stringify(`${origin}${path}.ics`)}, NAME = ${JSON.stringify(`Days off: ${shorts}`)}, tag = /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(ref || "") ? "&ref=" + ref : "";
const code = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
const K = "swish_daysoff_feed:" + location.pathname;
let feed = null;
try { feed = localStorage.getItem(K); } catch (e) {}
if (!/^[0-9a-f]{8}$/.test(feed || "")) { feed = code(); try { localStorage.setItem(K, feed); } catch (e) {} }
const address = ICS + "?s=" + feed + tag, webcal = address.replace(/^https?:/, "webcal:");
$("k-apple").href = webcal;
$("k-google").href = "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(webcal);
$("k-outlook").href = "https://outlook.live.com/calendar/0/addfromweb?url=" + encodeURIComponent(address) + "&name=" + encodeURIComponent(NAME);
$(/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? "k-apple" : "k-google").classList.add("primary");
$("k-copy").hidden = false;
$("k-copy").onclick = async () => { const own = ICS + "?s=" + code() + tag; try { await navigator.clipboard.writeText(own); $("k-copy").textContent = "Copied"; } catch (e) { prompt("Copy this address:", own); } };
// An entry in the calendar points at its break: /days-off/uk-and-us#2027-05-29.
const wanted = /^#2027-\\d\\d-\\d\\d$/.test(location.hash) && document.querySelector('[data-start="' + location.hash.slice(1) + '"]');
if (wanted) { wanted.checked = true; wanted.closest("li").scrollIntoView({ block: "center" }); }
${pollJs("daysoff", "Which break are we all taking?", "When are we all going?")}
})();
</script>
</main></body></html>`;
}
