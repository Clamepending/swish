import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, breaks, findCountry, freeWeekends, pathFor, readPath, sharedDays } from "../src/holidays.ts";
import { sharedHolidaysDoc } from "../scripts/shared-holidays-doc.mjs";

// /days-off: the 2027 days off that people in different countries share. The dates are data, so the tests check them against rules.
const by = (slug) => COUNTRIES.find((c) => c.slug === slug), of = (...slugs) => slugs.map(by);
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const dow = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
let n = 0;
const ip = () => `10.97.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;

test("the dates: real, in order, and on the weekdays the law puts them", () => {
  assert.equal(COUNTRIES.length, 16);
  for (const c of COUNTRIES) {
    const dates = c.days.map((d) => d.date);
    assert.deepEqual(dates, [...new Set(dates)].sort(), c.slug);
    for (const d of dates) assert.ok(/^2027-\d\d-\d\d$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), `${c.slug} ${d}`);
    assert.ok(c.about && c.source && !JSON.stringify(c).includes("\u2014"), c.slug);
  }
  const has = (slug, name, date) => assert.equal(by(slug).days.find((d) => d.name.startsWith(name))?.date, date, `${slug} ${name}`);
  // Easter Sunday is March 28 in 2027, and these all hang off it.
  for (const s of ["uk", "germany", "australia", "new-zealand", "canada", "singapore", "india", "hong-kong", "philippines", "south-africa"]) has(s, "Good Friday", "2027-03-26");
  for (const s of ["uk", "germany", "france", "netherlands", "ireland", "australia", "new-zealand", "hong-kong"]) has(s, "Easter Monday", "2027-03-29");
  for (const s of ["germany", "france", "netherlands"]) { has(s, "Ascension Day", "2027-05-06"); has(s, "Whit Monday", "2027-05-17"); }
  assert.ok(!by("us").days.some((d) => /Good Friday|Easter/.test(d.name)) && !by("ireland").days.some((d) => /Good Friday/.test(d.name)));
  has("us", "Memorial Day", "2027-05-31"); has("uk", "Spring bank holiday", "2027-05-31"); has("us", "Thanksgiving", "2027-11-25"); has("canada", "Thanksgiving", "2027-10-11");
  has("mexico", "Labour Day", "2027-05-01"); has("new-zealand", "Matariki", "2027-06-25"); has("india", "Diwali", "2027-10-29"); has("singapore", "Deepavali", "2027-10-28");
  // South Africa's law moves a Sunday holiday to the Monday and leaves a Saturday one alone; the Philippines moves neither.
  has("south-africa", "Human Rights Day", "2027-03-22"); has("south-africa", "Family Day", "2027-03-29"); has("south-africa", "Day of Goodwill", "2027-12-27"); has("south-africa", "Workers' Day", "2027-05-01");
  has("philippines", "Maundy Thursday", "2027-03-25"); has("philippines", "National Heroes Day", "2027-08-30"); has("philippines", "Labor Day", "2027-05-01");
  assert.ok(!by("philippines").days.some((d) => /Eid|EDSA/.test(d.name)) && /Eid/.test(by("philippines").about), "dates that aren't set yet are left out, and the page says so");
  has("hong-kong", "Ching Ming", "2027-04-05"); has("hong-kong", "The first weekday after Christmas", "2027-12-27");
  // Diyanet's list. May 19 is both the last day of the feast and Youth and Sports Day. The afternoons of March 8 and October 28 are half days, so they aren't counted.
  has("turkey", "Eid al-Fitr", "2027-03-09"); has("turkey", "Republic Day", "2027-10-29"); assert.match(by("turkey").days.find((d) => d.date === "2027-05-19").name, /Youth and Sports Day/);
  assert.ok(!by("turkey").days.some((d) => ["2027-03-08", "2027-10-28"].includes(d.date)) && /afternoons? of March 8 and October 28/.test(by("turkey").about));
  for (const [slug, n] of [["turkey", 13], ["south-africa", 12], ["philippines", 18], ["hong-kong", 17]]) assert.equal(by(slug).days.length, n, `${slug}: as many as its list has`);
  for (const [slug, re] of [["uk", /bank holiday/], ["ireland", /holiday$/], ["mexico", /Constitution|Juárez|Revolution/]]) for (const d of by(slug).days) if (re.test(d.name)) assert.equal(dow(d.date), 1, `${slug} ${d.name}`);
});

test("shared days: weekdays that everyone has, with each country's name for them", () => {
  assert.deepEqual(sharedDays(of("uk", "us")).map((d) => [d.date, d.names]), [["2027-01-01", ["New Year's Day", "New Year's Day"]], ["2027-05-31", ["Spring bank holiday", "Memorial Day"]]]);
  assert.deepEqual(sharedDays(of("france", "germany")).map((d) => d.date), ["2027-01-01", "2027-03-29", "2027-05-06", "2027-05-17"]);
  assert.deepEqual(sharedDays(of("india", "us")).map((d) => d.date), [], "nothing in common on a weekday, and it says so");
});

test("breaks: how long, and how many days of leave each side takes", () => {
  const show = (b) => `${b.start.slice(5)} ${b.end.slice(5)} ${b.days} ${b.leave.join("/")}`;
  const ukus = breaks(of("uk", "us"), "2027-01-02");
  const short = ukus.short.map(show);
  assert.ok(short.includes("05-29 05-31 3 0/0"), short.join(", "));
  assert.ok(short.includes("03-26 03-29 4 0/2"), "Easter: the US takes two days");
  assert.ok(short.includes("07-03 07-05 3 1/0"), "July 5: the UK takes one");
  const defr = breaks(of("france", "germany"), "2027-01-02");
  assert.ok(defr.short.map(show).includes("05-06 05-09 4 1/1"), defr.short.map(show).join(", "));
  for (const c1 of COUNTRIES) for (const c2 of COUNTRIES) if (c1.slug < c2.slug) {
    const b = breaks([c1, c2], "2027-01-02");
    for (const [list, max, min] of [[b.short, 2, 3], [b.weeks, 5, 9]]) {
      assert.ok(list.length, `${c1.slug} ${c2.slug} has something`);
      for (const [i, x] of list.entries()) {
        assert.ok(x.days >= min && Math.max(...x.leave) <= max && (!i || list[i - 1].end < x.start), `${c1.slug} ${c2.slug} ${show(x)}: in order, apart`);
        [c1, c2].forEach((c, k) => { let need = 0; for (let t = Date.parse(x.start); t <= Date.parse(x.end); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); if (![0, 6].includes(dow(d)) && !c.days.some((h) => h.date === d)) need++; } assert.equal(x.leave[k], need, `${c.slug} ${show(x)}`); });
      }
    }
  }
  assert.ok(breaks(of("uk", "us"), "2027-06-01").short.every((b) => b.start >= "2027-06-01"), "none that are over");
});

test("addresses: one per group, in one order", () => {
  assert.equal(pathFor(of("us", "uk")), "/days-off/uk-and-us");
  assert.deepEqual(readPath("new-zealand-and-germany")?.map((c) => c.slug), ["germany", "new-zealand"]);
  for (const typed of ["uk-us", "us-uk", "us-and-uk"]) assert.equal(pathFor(readPath(typed)), "/days-off/uk-and-us", typed);
  assert.equal(pathFor(readPath("south-africa-hong-kong")), "/days-off/hong-kong-and-south-africa");
  for (const [said, slug] of [["T\u00fcrkiye", "turkey"], ["TR", "turkey"], ["PH", "philippines"], ["the Philippines", "philippines"], ["RSA", "south-africa"], ["za", "south-africa"], ["HK", "hong-kong"]]) assert.equal(findCountry(said)?.slug, slug, said);
  assert.deepEqual(readPath("us-new-zealand-uk")?.map((c) => c.slug), ["new-zealand", "uk", "us"]);
  for (const bad of ["uk-", "uk-us-", "uk-usa", "uk", "uk-and-uk", "uk-and-mars", "", "uk-and-us-and-india-and-france-and-germany-and-mexico-and-canada"]) assert.equal(readPath(bad), null, bad);
});

test("a pair's page answers in the HTML, without a script", async () => {
  const r = await get("/days-off/uk-and-us"), text = r.body.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes("\u2014") && !/noindex/.test(r.body + (r.headers.get("x-robots-tag") ?? "")));
  assert.match(r.body, /<link rel="canonical" href="[^"]+\/days-off\/uk-and-us">/);
  assert.match(r.body, /<title>[^<]*UK[^<]*US[^<]*2027[^<]*<\/title>/);
  assert.match(text, /share 2 public holidays on weekdays in 2027/);
  assert.match(text, /Monday, May 31/); assert.match(text, /Memorial Day/); assert.match(text, /England and Wales/); assert.match(text, /Thanksgiving/);
  for (const [, s] of r.body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.match((await get("/days-off/india-and-us")).body, /don&#39;t share a public holiday on a weekday in 2027/);
});

test("the front page finds the pair without a script, and every pair can be crawled", async () => {
  const hub = await get("/days-off"), sitemap = (await get("/sitemap.xml")).body;
  assert.equal(hub.status, 200);
  const links = new Set([...hub.body.matchAll(/href="(\/days-off\/[a-z-]+)"/g)].map((m) => m[1]));
  assert.equal(links.size, 120);
  for (const l of links) assert.ok(sitemap.includes(`${l}</loc>`), l);
  assert.ok(sitemap.includes("/days-off</loc>"));
  const go = async (path) => { const r = await get(path); return [r.status, r.headers.get("location") && new URL(r.headers.get("location"), BASE).pathname + new URL(r.headers.get("location"), BASE).search]; };
  assert.deepEqual(await go("/days-off?c=us&c=uk"), [302, "/days-off/uk-and-us"]);
  assert.deepEqual(await go("/days-off?c=us&c=uk&ref=home"), [302, "/days-off/uk-and-us?ref=home"]);
  for (const p of ["us-and-uk", "uk-us"]) assert.deepEqual(await go(`/days-off/${p}`), [301, "/days-off/uk-and-us"]);
  assert.match((await get("/days-off?c=us")).body, /Pick at least two/);
  assert.equal((await get("/days-off/uk-and-mars")).status, 404);
  const three = await get("/days-off/germany-and-uk-and-us");
  assert.equal(three.status, 200); assert.match(three.body, /noindex/);
  assert.ok((await get("/")).body.includes('href="/days-off"'));
  assert.equal((await fetch(BASE + "/og-days-off.png")).headers.get("content-type"), "image/png");
});

test("the breaks fit a /decide poll, and steps are counted", async () => {
  const { body } = await get("/days-off/canada-and-new-zealand");
  const options = [...body.matchAll(/data-option="([^"]+)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));
  assert.ok(options.length >= 4 && options.every((o) => o.length <= 60) && new Set(options).size === options.length, options.join(" | "));
  const ticked = [...body.matchAll(/data-option="([^"]+)" checked/g)].map((m) => m[1]);
  assert.ok(ticked.length >= 2 && ticked.length <= 3, ticked.join(" | "));
  const made = await api("POST", "/api/decide", { ip: ip(), body: { me: "a".repeat(32), question: "Which break are we all taking?", options: options.slice(0, 6) } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  for (const step of ["home", "pair", "made", "shared"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "daysoff", step } })).status, 204, step);
});

// GET /api/days-off: the same answer for an assistant, with no key.
const ask = (q, o = {}) => api("GET", `/api/days-off${q}`, { ip: ip(), ...o });

const BASE_LINK = (r) => new URL(r.data.page).origin;

test("an assistant gets the shared days, the breaks and who takes leave, by country name or code", async () => {
  const r = await ask("?countries=GB,us");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.countries.map((c) => c.name), ["UK", "US"]);
  for (const c of r.data.countries) assert.ok(c.about && /^https:/.test(c.source), c.name);
  assert.deepEqual(r.data.shared_days.at(-1), { date: "2027-05-31", weekday: "Monday", names: { UK: "Spring bank holiday", US: "Memorial Day" }, notes: [] });
  const easter = r.data.long_weekends.find((b) => b.start === "2027-03-26");
  assert.deepEqual(easter, { start: "2027-03-26", end: "2027-03-29", days: 4, leave_days: { UK: 0, US: 2 } });
  assert.ok(r.data.longer_breaks.length && r.data.longer_breaks.every((b) => b.days >= 9));
  assert.equal(r.data.page, `${BASE_LINK(r)}/days-off/uk-and-us?ref=assistant`);
  assert.ok(r.data.share_text.includes("May 31") && r.data.share_text.includes("/days-off/uk-and-us?ref=shared") && !r.data.share_text.includes("\u2014"), r.data.share_text);
  for (const q of ["?countries=United%20Kingdom,%20USA", "?countries=us,uk,GB", "?countries=England,America"]) assert.deepEqual((await ask(q)).data.countries.map((c) => c.name), ["UK", "US"], q);
  assert.deepEqual((await ask("?countries=DE,Holland,nz")).data.countries.map((c) => c.name), ["Germany", "Netherlands", "New Zealand"]);
});

test("nothing in common is said plainly, and a wrong country gets the list of right ones", async () => {
  const none = await ask("?countries=in,us");
  assert.deepEqual(none.data.shared_days, []);
  assert.match(none.data.share_text, /don't share/);
  for (const [q, re] of [["", /countries/], ["?countries=uk", /at least two/], ["?countries=uk,Atlantis", /Atlantis.*Australia/], ["?countries=uk,us,de,fr,nl,ie,in", /up to 6/]]) {
    const r = await ask(q);
    assert.equal(r.status, 400, q); assert.match(r.data.error, re, q);
  }
});

test("asking is counted, with the skill told apart, and a browser can't add to that count", () => countingAlone(async () => {
  const s = { base: STATS_BASE, ip: ip() };
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.filter((r) => r.tool === "daysoff" && r.step === "asked").map((r) => [r.ref, r.n]));
  const before = await stats(), up = (now, ref) => (now[ref] ?? 0) - (before[ref] ?? 0);
  await ask("?countries=uk,us", s);
  await ask("?countries=uk,us", { ...s, headers: { "user-agent": "shared-public-holidays-skill/1.0" } });
  await ask("?countries=uk", s);
  assert.equal((await api("POST", "/api/count", { ...s, body: { tool: "daysoff", step: "asked" } })).status, 400);
  const now = await stats();
  assert.deepEqual([up(now, ""), up(now, "skill")], [1, 1], "a question we couldn't answer isn't counted");
}));

test("a long weekend that takes no leave is never left out, even inside a longer break that does", async () => {
  const runs = (...slugs) => freeWeekends(of(...slugs), "2027-01-01").map((r) => `${r.start.slice(5)} ${r.end.slice(5)}`);
  assert.deepEqual(runs("canada", "new-zealand"), ["01-01 01-03", "03-26 03-28"]);
  assert.deepEqual(runs("france", "new-zealand"), ["01-01 01-03", "03-27 03-29"]);
  assert.deepEqual(runs("uk", "us"), ["01-01 01-03", "05-29 05-31"]);
  assert.deepEqual(runs("india", "us"), []);
  // The year ends on a Friday, so a break can run to Sunday, January 2.
  assert.deepEqual(runs("philippines", "us"), ["01-01 01-03", "12-24 12-26", "12-31 01-02"]);
  assert.ok(breaks(of("australia", "new-zealand"), "2027-01-01").weeks.some((w) => `${w.start} ${w.end} ${w.leave}` === "2027-12-25 2028-01-02 3,3"));
  for (const [i, a] of COUNTRIES.entries()) for (const b of COUNTRIES.slice(i + 1)) {
    const free = freeWeekends([a, b], "2027-01-01"), name = `${a.slug} ${b.slug}`;
    for (const d of sharedDays([a, b])) if ([1, 5].includes(dow(d.date))) assert.ok(free.some((r) => r.start <= d.date && d.date <= r.end), `${name} ${d.date}`);
    for (const r of breaks([a, b], "2027-01-01").short) if (r.leave.every((x) => !x)) assert.ok(free.some((f) => f.start <= r.start && r.end <= f.end), `${name} ${r.start}`);
  }
  assert.deepEqual(freeWeekends(of("uk", "us"), "2027-05-30"), [], "one that has started is over, not shorter");
  const page = (await get("/days-off/canada-and-new-zealand")).body;
  assert.ok(!page.includes("Every long weekend takes"));
  assert.match((await get("/days-off/india-and-us")).body, /Every long weekend takes a day or two of leave from someone/);
});

test("the table in docs/ is the one these dates make, and the README links to it", () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), doc = read("docs/shared-public-holidays-2027.md");
  assert.equal(doc, sharedHolidaysDoc(), "run: node scripts/shared-holidays-doc.mjs");
  assert.equal(doc.split("\n").filter((l) => l.startsWith("| [")).length, 120);
  assert.ok(doc.includes("| [UK and US](https://swish.vibe-research.net/days-off/uk-and-us?ref=github) | Fri, Jan 1; Mon, May 31 | Jan 1 to Jan 3; May 29 to May 31 |"));
  assert.ok(read("README.md").includes("(docs/shared-public-holidays-2027.md)") && !doc.includes("\u2014"));
});

// skills/shared-public-holidays: read straight from GitHub by skill directories.
test("the shared-public-holidays skill: valid, searchable by what people type, and its request works as written", async () => {
  const skill = readFileSync(new URL("../skills/shared-public-holidays/SKILL.md", import.meta.url), "utf8");
  const front = Object.fromEntries(skill.match(/^---\n([\s\S]*?)\n---\n/)[1].split("\n").filter((l) => /^\w/.test(l)).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
  assert.equal(front.name, "shared-public-holidays", "same as its folder");
  assert.ok(front.description.length <= 1024 && !/[<>]|: /.test(front.description), "a colon and space would break the YAML");
  for (const word of ["public holidays", "bank holidays", "days off", "long weekend", "countries", "leave", "2027"]) assert.ok(front.description.includes(word), word);
  assert.ok(!skill.includes("\u2014") && !/mcp__|\bMCP\b/.test(skill));
  for (const c of COUNTRIES) assert.ok(skill.includes(c.short), c.short);
  const [, url, opts] = skill.match(/curl -sS "(\S+)" (.*)\n/), u = new URL(url);
  assert.equal(u.origin, JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")).websiteUrl);
  assert.match(opts, /-A "shared-public-holidays-skill\/1\.0"/);
  const r = await ask(u.search);
  assert.equal(r.status, 200);
  for (const field of ["shared_days", "long_weekends", "longer_breaks", "leave_days", "countries", "share_text", "page", "calendar"]) assert.ok(skill.includes("`" + field + "`"), field);
});

test("the guide and the privacy page mention it", async () => {
  const guide = (await api("GET", "/skill.md")).data;
  assert.ok(guide.slice(0, guide.indexOf("## What to do first")).includes("/api/days-off?countries="));
  assert.match((await get("/privacy")).body.replace(/\s+/g, " "), /how many times an assistant asked/);
});

// /days-off/<countries>.ics: the shared days in the calendar people already open.
const ics = async (path, base = BASE) => {
  const r = await fetch(base + path, { redirect: "manual", headers: { "cf-connecting-ip": ip() } }), raw = await r.text(), lines = raw.replace(/\r\n[ \t]/g, "").split("\r\n");
  const events = raw.replace(/\r\n[ \t]/g, "").split("BEGIN:VEVENT\r\n").slice(1).map((e) => Object.fromEntries(e.split("\r\n").filter((l) => l.includes(":")).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)])));
  return { status: r.status, headers: r.headers, raw, lines, events };
};
const day = (e, k = "DTSTART") => e[`${k};VALUE=DATE`];

test("the calendar: shared days, the best breaks with the leave, and a day to ask six weeks before each", async () => {
  const c = await ics("/days-off/uk-and-us.ics");
  assert.equal(c.status, 200);
  assert.match(c.headers.get("content-type"), /^text\/calendar/); assert.match(c.headers.get("x-robots-tag"), /noindex/);
  assert.equal(c.lines[0], "BEGIN:VCALENDAR"); assert.equal(c.lines.at(-2), "END:VCALENDAR");
  assert.ok(c.raw.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), "folded");
  assert.ok(c.lines.includes("X-WR-CALNAME:Days off: UK and US"));
  const kind = (k) => c.events.filter((e) => e.UID.includes(`-${k}-`));
  assert.ok(kind("break").length >= 3 && kind("break").length <= 5 && c.events.length <= 14, "not a flood");
  assert.equal(kind("ask").length, kind("break").length);
  const may = kind("break").find((e) => day(e) === "20270529");
  assert.deepEqual([day(may, "DTEND"), may.SUMMARY], ["20270601", "Long weekend for the UK and the US: no leave needed"], "the end is the day after, as calendars want");
  const easter = kind("break").find((e) => day(e) === "20270326");
  assert.equal(easter.SUMMARY, "4 days off for the UK and the US (leave: UK none\\, US 2 days)");
  const ask = kind("ask").find((e) => day(e) === "20270417");
  assert.equal(ask.SUMMARY, "Ask the others: May 29 to 31 off together?");
  assert.ok(ask.URL.endsWith("/days-off/uk-and-us?ref=calendar#2027-05-29") && ask.DESCRIPTION.includes(ask.URL));
  assert.deepEqual(kind("day").map((e) => [day(e), e.SUMMARY]), [["20270101", "Day off in the UK and the US: New Year's Day"]], "May 31 is already in a break");
  for (const e of c.events) { assert.equal(e.TRANSP, "TRANSPARENT"); assert.match(e.DTSTAMP, /^\d{8}T\d{6}Z$/); }
  assert.equal(new Set(c.events.map((e) => e.UID)).size, c.events.length);
  assert.ok(!c.raw.includes("\u2014"));
  assert.equal((await ics("/days-off/uk-and-us.ics")).raw, c.raw, "the same every time, so nothing jumps around in the calendar");
});

test("every group has a calendar, either order works, and a wrong one says so", async () => {
  assert.equal((await ics("/days-off/us-uk.ics?s=zz")).raw, (await ics("/days-off/uk-and-us.ics")).raw);
  assert.ok((await ics("/days-off/france-and-germany-and-uk-and-us.ics")).events.length > 5);
  assert.ok((await ics("/days-off/india-and-us.ics")).events.length > 4, "even with no shared holiday");
  const nz = (await ics("/days-off/australia-and-new-zealand.ics")).events;
  assert.ok(nz.some((e) => e.UID.includes("-ask-2027-02-06@") && day(e) === "20270104"), "six weeks before Waitangi Day is still 2026, when nobody has the calendar yet");
  assert.ok(nz.every((e) => day(e) >= "20270101"));
  assert.equal((await ics("/days-off/uk-and-mars.ics")).status, 404);
  assert.equal((await ics("/days-off/uk.ics")).status, 404);
});

test("the page offers the calendar, and ticks the break a calendar entry points to", async () => {
  const { body } = await get("/days-off/uk-and-us");
  for (const s of ["Put these in your calendar", 'href="/days-off/uk-and-us.ics"', "calendar.google.com/calendar/render?cid=", 'data-start="2027-05-29"']) assert.ok(body.includes(s), s);
  assert.match((await get("/privacy")).body.replace(/\s+/g, " "), /random code in its address/);
  assert.match((await ask("?countries=uk,us")).data.calendar, /\/days-off\/uk-and-us\.ics\?s=[0-9a-f]{8}&ref=assistant$/);
});

test("a calendar is counted once, by where it came from", () => countingAlone(async () => {
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { base: STATS_BASE, ip: ip(), headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.filter((r) => r.tool === "daysoff" && r.step === "calendar").map((r) => [r.ref, r.n]));
  const before = await stats(), up = (now, ref) => (now[ref] ?? 0) - (before[ref] ?? 0), s = () => Math.random().toString(16).slice(2, 10).padEnd(8, "0");
  const mine = s();
  for (const q of [`?s=${mine}&ref=ytqr`, `?s=${mine}&ref=ytqr`, `?s=${s()}`, "", "?s=nonsense"]) assert.equal((await ics(`/days-off/uk-and-us.ics${q}`, STATS_BASE)).status, 200, q);
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "daysoff", step: "calendar" } })).status, 400);
  const now = await stats();
  assert.deepEqual([up(now, "ytqr"), up(now, "")], [1, 1]);
}));
