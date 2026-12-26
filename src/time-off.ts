// /time-off: which days of leave to take in 2027, and the breaks two people can take together (planLeave in src/holidays.ts).
// Everything is in the address, so a plan can be sent as a link and nothing is stored. Every step works without a script.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { and, cap, countJs, days, from, long, md, optionText, POLL_HTML, pollJs, span, styles } from "./days-off";
import { feedbackHtml } from "./feedback";
import { footer, head, trail } from "./guides";
import { COUNTRIES, LEAVE_MAX, planLeave, type Country, type Planned, type Style } from "./holidays";
import { planTitle, totalOff } from "./leave-image";
import { LANGUAGES } from "./leave-words";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";
import { icsText } from "./play";

export type Person = { country: Country; days: number };
export type Ask = { me: Person; like: Style; them?: Person; ask?: boolean; ref: string; problem?: string };

export const timeOffPaths = () => ["/time-off", ...COUNTRIES.map((c) => `/time-off/${c.slug}`)];
export const DEFAULT_DAYS = 10;
export const readDays = (given: string | null | undefined): number | null => (/^\d{1,2}$/.test(given ?? "") && Number(given) >= 1 && Number(given) <= LEAVE_MAX ? Number(given) : null);

const address = (origin: string, a: Pick<Ask, "me" | "like" | "them">, ref: string, ask = false) =>
  `${origin}/time-off/${a.me.country.slug}?days=${a.me.days}&like=${a.like}${a.me.country.own ? `&${a.me.country.own}` : ""}${a.them ? `&with=${a.them.country.slug}&their=${a.them.days}` : ""}${ask ? "&ask=1" : ""}&ref=${ref}`;
const people = (a: Pick<Ask, "me" | "them">) => (a.them ? [a.me, a.them] : [a.me]);
const leave = (n: number) => `${days(n)} of leave`;

export const more = `
.f { margin: 14px 0 18px; }
.f label, .f legend { display: block; font-weight: 500; margin: 12px 0 6px; padding: 0; }
.f select, .f input[type=number] { font: inherit; width: 100%; min-height: 48px; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.f .c-btn { width: 100%; min-height: 54px; font-size: 18px; margin: 18px 0 0; }
.f .c-pick label { display: inline-flex; font-weight: 400; margin: 0; padding: 8px 14px; }
.y-pic { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 8px; }
#s-text { overflow-wrap: anywhere; }
.o { margin: 14px 0; border: 0; padding: 0; }
.o summary { cursor: pointer; font-weight: 500; min-height: 44px; display: flex; align-items: center; text-decoration: underline; text-underline-offset: 3px; }
.o label.b { display: flex; gap: 12px; min-height: 44px; align-items: center; font-weight: 400; margin: 0; }
.o label.b input { margin: 0; }
.f input[type=date] { font: inherit; width: 100%; min-height: 48px; box-sizing: border-box; padding: 10px 12px; margin: 0 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.sum { font-size: 21px; font-weight: 600; line-height: 1.35; }
.q { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin: 0 0 16px; }
.q label { flex-basis: 100%; color: var(--muted); }
.q input[type=number] { font: inherit; width: 84px; min-height: 44px; box-sizing: border-box; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.q .c-btn { margin: 0; }
.q a { margin-left: auto; }
.k { margin: 18px 0; }
.k .c-btn { display: inline-block; margin: 0; }
.k .hint { margin: 8px 0; }
.k details { border: 0; padding: 0; }
li .k-g { display: inline-block; padding: 6px 0; }
`;
const select = (name: string, chosen?: Country) => `<select id="f-${name}" name="${name}" required><option value="">Pick a country</option>${COUNTRIES.map((c) => `<option value="${c.slug}"${c.slug === chosen?.slug ? " selected" : ""}>${escapeHtml(c.short)}</option>`).join("")}</select>`;
const number = (name: string, value: number | "") => `<input id="f-${name}" name="${name}" type="number" inputmode="numeric" min="1" max="${LEAVE_MAX}" required value="${value}">`;
const hidden = (l: Record<string, string>) => Object.entries(l).filter(([, v]) => v).map(([k, v]) => `<input type="hidden" name="${k}" value="${escapeHtml(v)}">`).join("");
const ownFields = (c?: Country) => (c?.own ? Object.fromEntries(new URLSearchParams(c.own)) : {});
const LIKES: [Style, string][] = [["best", "Most days off"], ["weekends", "Long weekends"], ["weeks", "Whole weeks"]];

const myForm = (button: string, ref: string, a?: Pick<Ask, "me" | "like">) => `<form class="f" action="/time-off" method="get">
    <label for="f-c">Where do you live?</label>${select("c", a?.me.country)}
    <label for="f-days">How many days of leave can you use in 2027?</label>${number("days", a?.me.days ?? "")}
    <fieldset class="c-pick"><legend>What do you like best?</legend>${LIKES.map(([v, t]) => `<label><input type="radio" name="like" value="${v}"${v === (a?.like ?? "best") ? " checked" : ""}>${t}</label>`).join("")}</fieldset>${hidden({ ref, ...ownFields(a?.me.country) })}
    <button class="c-btn primary">${button}</button>
  </form>`;
const theirForm = (a: Ask, whose: "you" | "they", button: string) => `<form class="f" action="/time-off/${a.me.country.slug}" method="get">${hidden({ days: String(a.me.days), like: a.like, ref: a.ref, ...ownFields(a.me.country) })}
    <label for="f-with">Where do ${whose} live?</label>${select("with", a.them?.country)}
    <label for="f-their">How many days of leave can ${whose} use in 2027?</label>${number("their", a.them?.days ?? "")}
    <button class="c-btn primary">${button}</button>
  </form>`;

// Right under the total, for someone who has just seen the plan with another number of days.
const quickForm = (a: Ask) => `<form class="q" id="quick" action="/time-off/${a.me.country.slug}" method="get">${hidden({ like: a.like, ref: a.ref, ...ownFields(a.me.country) })}
    <label for="q-days">Your days of leave</label><input id="q-days" name="days" type="number" inputmode="numeric" min="1" max="${LEAVE_MAX}" required value="${a.me.days}"><button class="c-btn primary">Show</button><a href="/time-off">Another country</a>
  </form>`;

// ["2027-03-22", ..., "2027-03-25"] -> "Mar 22 to 25"
function ranges(dates: string[]): string {
  const runs: string[][] = [];
  for (const d of dates) {
    const run = runs.at(-1);
    if (run && Date.parse(d) - Date.parse(run.at(-1)!) === 864e5) run.push(d);
    else runs.push([d]);
  }
  return and(runs.map((r) => (r.length === 1 ? md(r[0]) : `${md(r[0])} to ${r[0].slice(0, 7) === r.at(-1)!.slice(0, 7) ? Number(r.at(-1)!.slice(8)) : md(r.at(-1)!)}`)));
}
// What people call it where they live.
const WORDS: Record<string, string> = { us: "maximize your PTO", canada: "maximize your vacation days" };
// Where people search for the long weekends first, the title starts with them.
const LONG: Record<string, string> = { india: "which leaves to take", philippines: "how to maximize your leave", "south-africa": "how to maximise your leave" };
const titleOf = (c: Country) => (LONG[c.slug] ? `Long weekends 2027 in ${c.name}, and ${LONG[c.slug]}` : `How to ${WORDS[c.slug] ?? "maximise your annual leave"} in 2027: ${c.short}`);
const oneCountry = (ps: Person[]) => ps.every((p) => p.country === ps[0].country);
// The public holidays on weekdays that one country has in a break, with what's uncertain about them: "Christmas Day (moved from Saturday)".
const holidays = (c: Country, b: Planned) => c.days.filter((d) => d.date >= b.start && d.date <= b.end && ![0, 6].includes(new Date(d.date).getUTCDay())).map((d) => {
  const [name, moved] = d.name.split(", "), extra = [moved, d.note].filter(Boolean).join(", ");
  return extra ? `${name} (${extra})` : name;
});
function breakText(ps: Person[], b: Planned): string {
  if (!oneCountry(ps)) return `${b.days} days off. ${ps.map((p, i) => `${p.country.short}: ${[b.take[i].length ? `${leave(b.take[i].length)}, ${ranges(b.take[i])}` : "no leave", ...holidays(p.country, b)].join("; ")}.`).join(" ")}`;
  const n = b.leave[0];
  return `${b.days} days off, ${n ? `for ${leave(n)}${ps.length > 1 ? " each" : ""}. Ask for ${ranges(b.take[0])}` : "no leave needed"}. ${holidays(ps[0].country, b).join("; ")}.`;
}
const row = (ps: Person[], b: Planned, tick?: boolean) => {
  const text = `<b>${escapeHtml(span(b))}</b><small>${escapeHtml(breakText(ps, b))}</small>`;
  return `<li data-from="${b.start}"${b.leave.some(Boolean) ? ` data-break="${b.start}"` : ""}>${tick === undefined ? text : `<label class="b"><input type="checkbox" data-option="${escapeHtml(optionText(b))}"${tick ? " checked" : ""}><span>${text}</span></label>`}</li>`;
};
// What somebody changed in the list of holidays, and the form to change it. It works without a script: the server turns it into an address.
const mmdd = (d: string) => d.slice(5).replace("-", "");
const officialOf = (c: Country) => COUNTRIES.find((x) => x.slug === c.slug)!;
function changes(c: Country, both = false): string {
  if (!c.own) return "";
  const gone = officialOf(c).days.filter((d) => !c.days.some((x) => x.date === d.date)), added = c.days.filter((d) => !officialOf(c).days.some((x) => x.date === d.date));
  return `<p>${gone.length ? `Not on ${both ? "the" : "your"} list: ${escapeHtml(and(gone.map((d) => `${d.name.split(", ")[0]} (${md(d.date)})`)))}. ` : ""}${added.length ? `Added: ${escapeHtml(and(added.map((d) => (d.name === "Your own day" ? md(d.date) : `${d.name} (${md(d.date)})`))))}. ` : ""}${both ? "We used this list for both of you." : ""}</p>`;
}
const isOptional = (c: Country, date: string) => !!c.optional?.days.some((d) => d.date === date);
// Where people choose some holidays from a list: the two that give the most days off, in one tap.
function pickForm(a: Ask, today: string): string {
  const c = a.me.country;
  if (!c.optional || !c.optional.days.some((d) => d.date > today)) return "";
  return `<p>${escapeHtml(c.optional.who)}</p>
  <form id="best2" action="/time-off/${c.slug}" method="get">${hidden({ pick: "1", days: String(a.me.days), like: a.like, ref: a.ref, ...ownFields(c) })}<button class="c-btn">Pick the best two for me</button></form>`;
}
function ownForm(a: Ask): string {
  const c = a.me.country, all = officialOf(c).days.filter((d) => ![0, 6].includes(new Date(d.date).getUTCDay())), added = c.days.filter((d) => !officialOf(c).days.some((x) => x.date === d.date) && !isOptional(c, d.date));
  return `<details class="o"><summary>${c.own ? "Change your list of holidays" : "Does your job give other holidays? Change the list"}</summary>
  <form class="f" id="own" action="/time-off/${c.slug}" method="get">${hidden({ list: "1", days: String(a.me.days), like: a.like, ref: a.ref })}
    <p>Untick the ones you work on.</p>
    ${all.map((d) => `<label class="b"><input type="checkbox" name="has" value="${mmdd(d.date)}"${c.days.some((x) => x.date === d.date) ? " checked" : ""}><span>${escapeHtml(`${md(d.date)}, ${d.name.split(", ")[0]}`)}</span></label>`).join("\n    ")}
    ${c.optional ? `<p>Tick the optional holidays you take.</p>
    ${c.optional.days.map((d) => `<label class="b"><input type="checkbox" name="day" value="${d.date}"${c.days.some((x) => x.date === d.date) ? " checked" : ""}><span>${escapeHtml(`${md(d.date)}, ${d.name}`)}</span></label>`).join("\n    ")}
    ` : ""}<label for="o-0">Add ${c.optional ? "other " : ""}days your job gives you${c.optional ? "" : ", such as optional holidays"}</label>
    ${Array.from({ length: Math.min(10, added.length + 3) }, (_, i) => `<input type="date" id="o-${i}" name="day" min="2027-01-01" max="2027-12-31"${i ? ' aria-label="Another day"' : ""} value="${added[i]?.date ?? ""}">`).join("\n    ")}
    <button class="c-btn primary">Plan with my list</button>
  </form></details>`;
}
const breaksIn = (n: number) => (n === 1 ? "1 break" : `${n} breaks`);

const shareRow = (text: string) => `<p class="hint" id="s-text">${escapeHtml(text)}</p>
  <div class="c-row"><button class="c-btn primary" id="s-native" hidden>Share\u2026</button><a class="c-btn primary" id="s-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">WhatsApp</a><button class="c-btn" id="s-copy" hidden>Copy</button></div>`;
export const SHARE_JS = `const text = $("s-text") && $("s-text").textContent;
if (text) {
  $("s-wa").addEventListener("click", () => count("shared"));
  $("s-copy").hidden = false;
  $("s-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("s-copy").textContent = $("s-copy").dataset.done || "Copied"; count("shared"); } catch (e) { prompt($("s-copy").dataset.ask || "Copy this:", text); } };
  if (navigator.share) { $("s-native").hidden = false; $("s-wa").classList.remove("primary"); $("s-native").onclick = () => navigator.share({ text }).then(() => count("shared")).catch(() => {}); }
}`;
const CALENDAR_JS = `if ($("k-file")) {
  $("k-file").addEventListener("click", () => count("calendar"));
  document.querySelectorAll(".k-g").forEach((l) => l.addEventListener("click", () => count("calendar")));
  // Google's app on a phone takes one entry at a time, so there each break gets its own link.
  if (/Android/.test(navigator.userAgent)) {
    document.querySelectorAll(".k-g").forEach((l) => { const li = document.querySelector('li[data-from="' + l.dataset.start + '"]'); if (li) { l.textContent = "Add to Google Calendar"; li.append(l); } });
    $("k-one").hidden = true;
    $("k-file").classList.remove("primary");
  }
}`;
export const PICTURE_JS = `const save = $("y-save"), send = $("y-share");
if (save) {
  save.addEventListener("click", () => count("picture"));
  // Phones can hand the picture itself to another app.
  const probe = typeof File === "function" && navigator.canShare && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
  if (probe) {
    send.hidden = false;
    let file = null;
    const load = () => (file = file || fetch(save.href).then((r) => r.blob()).then((b) => new File([b], save.download, { type: "image/png" })).catch(() => { file = null; }));
    // Fetched before the tap: a phone only shares right after one.
    send.addEventListener("pointerdown", load); send.addEventListener("focus", load);
    send.onclick = async () => { const f = await load(); if (!f) return save.click(); navigator.share({ files: [f] }).then(() => count("picture")).catch((e) => { if (e.name === "NotAllowedError") save.click(); }); };
  }
}`;
const page = (origin: string, path: string, title: string, description: string, body: string, step: string, script = "", noindex = false, crumbs = { ld: "", nav: "" }) =>
  `${head(origin, path, title, description, `${noindex ? `<meta name="robots" content="noindex">\n` : ""}${crumbs.ld}<style>${styles}${more}</style>`, "og-time-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  ${crumbs.nav}${body}
  ${feedbackHtml("plan", "timeoff", "Something wrong, or missing? Tell us")}
  ${footer}
<script>
(() => {
${countJs("timeoff")}
${SHARE_LINKS_JS}
const $ = (id) => document.getElementById(id);
count("${step}");
${script}
})();
</script>
</main></body></html>`;

export function timeOffHubPage(origin: string, problem = "", ref = ""): string {
  return page(origin, "/time-off", "2027 leave planner for two: which days to take off, together \u00b7 Swish", "See which days of leave to take around the 2027 public holidays. Then send a link to your partner or a friend and see the breaks you can both take. Free, no account.",
    `<h1>Make the most of your 2027 leave, with someone</h1>
  <p class="lede">See which days to take off around the public holidays. Then send your link to a partner or a friend. They add theirs, and you see every break you can both take.</p>
  ${problem ? `<p role="alert"><b>${escapeHtml(problem)}</b></p>` : ""}
  ${myForm("Show my days", ref)}
  <p class="hint">No account. We don't keep what you type: it's only in the link.</p>
  <h2>By country</h2>
  <ul class="pairs">${COUNTRIES.map((c) => `<li><a href="/time-off/${c.slug}">Time off in ${escapeHtml(c.name)} in 2027</a></li>`).join("")}</ul>
  <p>Planning around a team? <a href="/whos-off?ref=timeoff">See who's off when</a>, with one link.</p>
  <p>More than two of you, in different countries? <a href="/days-off?ref=timeoff">See the days off you all share</a>.</p>`, "home");
}

const about = (cs: Country[]) => `<h2>Who gets these holidays</h2>
  ${cs.map((c) => `<p><b>${escapeHtml(cap(c.name))}.</b> ${escapeHtml(c.about)} <a href="${c.source[1]}" rel="noopener">Dates from ${escapeHtml(c.source[0])}</a>.${c.optional ? ` <a href="${c.optional.source}" rel="noopener">Optional holidays from here</a>.` : ""}</p>`).join("\n  ")}
  <p class="hint">Dates checked in December 2026. We assume you have Saturdays and Sundays off. Ask your employer before you book.</p>`;
const spare = (n: number) => (n > 0 ? ` You'd have ${days(n)} left for whenever you like.` : "");

// The plan in somebody's own calendar: each break, and for the ones that take leave a day to ask, about six weeks before and never at a weekend.
const move = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), plain = (d: string) => d.replace(/-/g, "");
const inOrder = (p: { breaks: Planned[]; free: Planned[] }) => [...p.breaks, ...p.free].sort((x, y) => (x.start < y.start ? -1 : 1));
const holidayNames = (c: Country, b: Planned) => and(c.days.filter((d) => d.date >= b.start && d.date <= b.end && ![0, 6].includes(new Date(d.date).getUTCDay())).map((d) => (d.name === "Your own day" ? "your own day" : d.name.split(", ")[0])));
const entryOf = (origin: string, a: Ask, b: Planned) => ({
  title: `${b.days} days off: ${holidayNames(a.me.country, b)}`,
  text: `${b.leave[0] ? `Leave to book: ${ranges(b.take[0])}. Check with your employer.` : "No leave needed."} Your whole year: ${address(origin, a, "calendar")}`,
});
export function leaveIcs(origin: string, a: Ask, today: string): string[] {
  const c = a.me.country, first = from(today), plan = planLeave([a.me], first, a.like), stamp = `${plain(today)}T000000Z`;
  const entry = (kind: string, of: string, start: string, end: string, title: string, text: string, alarm: string[] = []) => ["BEGIN:VEVENT", `UID:leave-${c.slug}-${kind}-${of}@swish.vibe-research.net`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${plain(start)}`, `DTEND;VALUE=DATE:${plain(move(end, 1))}`, "TRANSP:TRANSPARENT", `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(text)}`, ...alarm, "END:VEVENT"];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Leave//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...inOrder(plan).flatMap((b) => {
    const { title, text } = entryOf(origin, a, b), off = entry("off", b.start, b.start, b.end, title, text), early = move(b.start, -42), weekday = new Date(early).getUTCDay(), friday = move(early, weekday === 6 ? -1 : weekday === 0 ? -2 : 0), ask = friday < first ? first : friday;
    if (!b.leave[0] || ask >= b.start) return off;
    const say = `Ask for ${ranges(b.take[0])} off`;
    return [...entry("ask", b.start, ask, ask, say, `For ${title}. ${text}`, ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(say)}`, "TRIGGER:PT9H", "END:VALARM"]), ...off];
  }), "END:VCALENDAR"];
}
function calendarBox(origin: string, a: Ask, plan: { breaks: Planned[]; free: Planned[] }): string {
  const c = a.me.country, file = `/time-off/${c.slug}.ics?days=${a.me.days}&like=${a.like}${c.own ? `&${c.own}` : ""}`;
  const google = (b: Planned) => { const e = entryOf(origin, a, b); return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${plain(b.start)}/${plain(move(b.end, 1))}`, details: e.text })}`; };
  return `<div class="k"><a class="c-btn primary" id="k-file" rel="nofollow" href="${escapeHtml(file)}">Put these in my calendar</a>
  <p class="hint">Every break, and a reminder to ask for the days about six weeks before.</p>
  <details id="k-one"><summary>Only some of them? Add them to Google Calendar one at a time</summary><ul class="list">${inOrder(plan).map((b) => `<li><a class="k-g" data-start="${b.start}" target="_blank" rel="noopener nofollow" href="${escapeHtml(google(b))}">${escapeHtml(span(b))}</a><small>${escapeHtml(entryOf(origin, a, b).title)}</small></li>`).join("")}</ul></details></div>`;
}

export function timeOffPage(origin: string, a: Ask, today: string): string {
  const c = a.me.country, path = `/time-off/${c.slug}`, ps = people(a), plan = planLeave(ps, from(today), a.like), problem = a.problem ? `<p role="alert"><b>${escapeHtml(a.problem)}</b></p>` : "";
  const list = (l: Planned[], tick?: (b: Planned) => boolean) => `<ul class="list">${l.map((b) => row(ps, b, tick?.(b))).join("")}</ul>`;

  if (a.ask) return page(origin, path, `Add your leave and see when you're both off in 2027 \u00b7 Swish`, `Someone in ${c.name} has ${leave(a.me.days)} for 2027 and wants to take time off with you. Add yours. No account.`,
    `<h1>Someone in ${escapeHtml(c.name)} wants to take time off with you</h1>
  <p class="lede">They have ${leave(a.me.days)} for 2027. Add yours and see every break you can both take.</p>
  ${problem}
  ${theirForm(a, "you", "Show when we're both off")}
  <p class="hint">No account. We don't keep what you type: it's only in the link.</p>
  ${plan.breaks.length ? `<h2>What they'd take on their own</h2>${list(plan.breaks)}` : ""}
  ${about([c])}`, "invited", "", true);

  if (a.them) {
    const same = a.them.country === c, both = same ? `in ${c.name}` : `in ${c.name} and ${a.them.country.name}`;
    const soon = new Date(Date.parse(today) + 21 * 864e5).toISOString().slice(0, 10), worth = [...plan.breaks, ...plan.free].filter((b) => b.start > soon).sort((x, y) => y.days - y.leave.reduce((n, l) => n + l, 0) / 2 - (x.days - x.leave.reduce((n, l) => n + l, 0) / 2)).slice(0, 3);
    const unused = ps.map((p, i) => [p, p.days - plan.used[i]] as const).filter(([, n]) => n > 0).map(([p, n]) => (same ? `${n} of the ${days(p.days)}` : `${days(n)} in ${p.country.name}`)), text = `We could both have ${plan.off} days off together in 2027. Here's when: ${address(origin, a, "both")}`;
    return page(origin, path, `Time off together ${both} in 2027 \u00b7 Swish`, `The breaks two people can both take in 2027, with ${leave(a.me.days)} and ${a.them.days}.`,
      `<h1>Time off together ${escapeHtml(both)}</h1>
  ${problem}
  ${plan.breaks.length ? `<p class="sum">${plan.off} days off together in 2027, in ${breaksIn(plan.breaks.length)}</p>
  <p>That's with ${same ? `${leave(a.me.days)} and ${a.them.days}` : `${leave(a.me.days)} in ${escapeHtml(c.name)} and ${a.them.days} in ${escapeHtml(a.them.country.name)}`}, counting the weekends and public holidays in between.${unused.length ? ` Not used: ${escapeHtml(and(unused))}.` : ""}</p>
  ${changes(c, same)}
  <h2>Send it to them</h2>
  ${shareRow(text)}
  <h2>The breaks</h2>${list(plan.breaks, (b) => worth.includes(b))}` : `<p class="sum">No public holiday left in 2027 gives you both a longer break for that much leave.</p>`}
  ${plan.free.length ? `<h2>Long weekends you both have anyway</h2>${list(plan.free, (b) => worth.includes(b))}` : ""}
  ${plan.breaks.length + plan.free.length > 1 ? `<p>Not sure which? Tick a few and make a poll.</p>${POLL_HTML.replace("Ask the group which one", "Make a poll").replace("Send it to the group", "Send the poll")}` : ""}
  <h2>Change something</h2>
  ${theirForm(a, "they", "Show these instead")}
  <p><a href="/time-off?ref=timeoff">Start again with your own leave</a>, or if there are more of you, <a href="/days-off?ref=timeoff">see the days off you all share</a>.</p>
  ${about(same ? [c] : [c, a.them.country])}`, "both", `${SHARE_JS}\n${pollJs("timeoff", "Which break shall we take?", "Which one shall we take?")}`, true);
  }

  const invite = `I have ${leave(a.me.days)} for 2027. Add yours and see when we're both off: ${address(origin, a, "friend", true)}`, weekdays = c.days.filter((d) => ![0, 6].includes(new Date(d.date).getUTCDay())), long3 = planLeave([{ country: c, days: 0 }], from(today), "best").free;
  const far = [5, 10, 15, 20, 25].map((n) => [n, planLeave([{ country: c, days: n }], from(today), "best")] as const);
  const own = c.own ? `&${c.own}` : "";
  const chosen = `${a.me.days === DEFAULT_DAYS ? "" : `&days=${a.me.days}`}${a.like === "best" ? "" : `&like=${a.like}`}${own}`, tall = `/time-off/${c.slug}.png${chosen.replace("&", "?")}`, off = c.slug === "india" ? planTitle(c, plan) : `${leave(plan.used[0])}, ${totalOff(plan)} days off`;
  const html = page(origin, path, `${titleOf(c)} \u00b7 Swish`, `${LONG[c.slug] ? `Every long weekend in ${c.name} in 2027, and how` : "How"} to get the most days off${LONG[c.slug] ? "" : ` in ${c.name} in 2027`}: which days of leave to take around ${weekdays.length} weekday public holidays, for 1 to ${LEAVE_MAX} days of leave. Then see when a partner or friend is off too.`,
    `<h1>Which days to take off in ${escapeHtml(c.name)} in 2027</h1>
  ${problem}
  ${plan.breaks.length ? `<p class="sum">${off}</p>
  ${quickForm(a)}
  <p>${plan.free.length ? `${plan.off} of them in ${breaksIn(plan.breaks.length)} you book, the rest in ${plan.free.length === 1 ? "a long weekend" : `${plan.free.length} long weekends`} you have anyway.` : `All in ${breaksIn(plan.breaks.length)}.`} That counts the weekends and public holidays in between.${spare(a.me.days - plan.used[0])}</p>
  ${changes(c)}${c.own ? `<p><a href="${path}?days=${a.me.days}">Use the official list again</a></p>` : ""}${pickForm(a, today)}${ownForm(a)}
  ${calendarBox(origin, a, plan)}
  ${list(plan.breaks)}` : `<p class="sum">No public holiday left in 2027 makes your leave go further.</p>
  ${changes(c)}${ownForm(a)}`}
  ${plan.free.length ? `<h2>Long weekends you have anyway</h2>${list(plan.free)}` : ""}
  ${plan.breaks.length ? `<h2>Your year as a picture</h2>
  <img class="y-pic" src="${escapeHtml(tall)}" width="1080" height="1440" loading="lazy" alt="${escapeHtml(`Calendar of 2027 for ${c.name}: ${off}. ${plan.breaks.map((b) => `${span(b)}`).join(", ")}.`)}">
  <div class="c-row"><button class="c-btn primary" id="y-share" hidden>Share the picture</button><a class="c-btn" id="y-save" href="${escapeHtml(tall)}" download="2027-leave-${c.slug}.png">Save it</a></div>
  <p>For the wall: <a href="/calendar-2027/${c.slug}?days=${a.me.days}${escapeHtml(own)}">the same days on a calendar to print</a>.</p>` : ""}
  <h2>Who are you going with?</h2>
  <p>Send them this. They add their own leave, and you both see every break you can take together.</p>
  ${shareRow(invite)}
  <details><summary>I know how much leave they have</summary>${theirForm(a, "they", "Show when we're both off")}</details>
  <p>Planning around a whole team? <a href="/whos-off?ref=timeoff">See who's off when</a>.</p>
  <h2>Change your days</h2>
  ${myForm("Show my days", a.ref, a)}
  <h2>How far leave goes in ${escapeHtml(c.name)}</h2>
  <div class="t-wrap"><table><thead><tr><th>Leave you have</th><th>Leave used</th><th>Days off</th></tr></thead><tbody>
  ${far.map(([n, p]) => `<tr><td><a href="${path}?days=${n}${escapeHtml(own)}">${days(n)}</a></td><td>${days(p.used[0])}</td><td>${days(totalOff(p))}</td></tr>`).join("")}
  </tbody></table></div>
  <h2>Public holidays on weekdays in 2027</h2>
  <ul class="list">${weekdays.map((d) => `<li>${escapeHtml(long(d.date))}<small>${escapeHtml(d.name)}${d.note ? `, ${escapeHtml(d.note)}` : ""}</small></li>`).join("")}</ul>
  ${long3.length ? `<p>Long weekends that take no leave: ${long3.map(span).join("; ")}.</p>` : ""}
  ${about([c])}
  <p>Somewhere else? <a href="/time-off">Pick another country</a>.</p>${LANGUAGES.filter((l) => l.country === c.slug).map((l) => `\n  <p lang="${l.lang}"><a href="${l.path}" hreflang="${l.lang}">${escapeHtml(l.t.h1)}</a></p>`).join("")}`, "plan", `${SHARE_JS}\n${PICTURE_JS}\n${CALENDAR_JS}${c.own ? `\ncount("list");` : ""}`, false, trail(origin, [["Time off", "/time-off"], [c.short, path]]));
  // The preview of the link is the plan itself.
  return plan.breaks.length ? html.replaceAll("/og-time-off.png", `/time-off/${c.slug}.png?wide=1${escapeHtml(chosen)}`).replace(/(og:image:alt" content=")[^"]*/, `$1${escapeHtml(`${off} in ${c.name} in 2027, break by break`)}`) : html;
}

// GET /api/time-off: the same plan for an assistant.
export function timeOffAnswer(origin: string, a: Pick<Ask, "me" | "like" | "them">, today: string) {
  const ps = people(a), plan = planLeave(ps, from(today), a.like), one = oneCountry(ps), same = ps.length > 1 && one;
  const each = <T>(l: T[]) => Object.fromEntries(ps.map((p, i) => [same ? ["you", "them"][i] : p.country.short, l[i]]));
  return {
    year: 2027,
    people: ps.map((p, i) => ({ country: p.country.short, leave_days: p.days, used: plan.used[i] })),
    days_off: plan.off,
    breaks: plan.breaks.map((b) => ({ start: b.start, end: b.end, days: b.days, take_off: each(b.take), holidays: [...new Set(ps.map((p) => p.country))].flatMap((c) => holidays(c, b).map((h) => (one ? h : `${c.short}: ${h}`))) })),
    long_weekends_without_leave: plan.free.map((b) => ({ start: b.start, end: b.end, days: b.days, holidays: [...new Set(ps.map((p) => p.country))].flatMap((c) => holidays(c, b).map((h) => (one ? h : `${c.short}: ${h}`))) })),
    notes: [...new Set(ps.map((p) => p.country))].map((c) => ({ country: c.short, about: c.about, source: c.source[1] })),
    share_text: a.them ? `We could both have ${plan.off} days off together in 2027. Here's when: ${address(origin, a, "both")}`
      : `I have ${leave(a.me.days)} for 2027. Add yours and see when we're both off: ${address(origin, a, "friend", true)}`,
    page: address(origin, a, "assistant"),
  };
}
