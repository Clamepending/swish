// Public holidays in 2027 for /days-off (src/days-off.ts), and which breaks people in different countries can take together.
// Dates are the days people are actually off: a holiday that moves from a weekend to a weekday is listed on the weekday. Each list was
// checked on December 24, 2026 (Hong Kong, the Philippines and South Africa on December 26) against the source named with it. To add a year, check every list again: moon-dated holidays move.
export type Holiday = { date: string; name: string; note?: string };
// "sunday": calendars there start the week on Sunday.
export type Country = { slug: string; name: string; short: string; sunday?: true; own?: string; optional?: { who: string; days: Holiday[]; source: string }; about: string; source: [string, string]; days: Holiday[] };

const list = (text: string): Holiday[] => text.trim().split("\n").map((l) => { const [d, name, note] = l.trim().split(" | "); return { date: `2027-${d}`, name, ...(note ? { note } : {}) }; });

// In the order of their addresses.
export const COUNTRIES: Country[] = [
  { slug: "australia", name: "Australia", short: "Australia", source: ["NSW Government", "https://www.nsw.gov.au/about-nsw/public-holidays"],
    about: "The days every state has, plus two that most have. Each state also has its own Labour Day and a few more.",
    days: list(`01-01 | New Year's Day
      01-26 | Australia Day
      03-26 | Good Friday
      03-29 | Easter Monday
      04-26 | Anzac Day, moved from Sunday | not in every state
      06-14 | King's Birthday | not in Queensland or Western Australia
      12-27 | Christmas Day, moved from Saturday
      12-28 | Boxing Day, moved from Sunday`) },
  { slug: "canada", name: "Canada", short: "Canada", sunday: true, source: ["Ontario's employment standards guide", "https://www.ontario.ca/document/your-guide-employment-standards-act-0/public-holidays"],
    about: "Ontario's nine public holidays. Other provinces differ, mostly in February, in August and on November 11. Christmas Day and Boxing Day fall on a weekend, and which days people get instead depends on the employer.",
    days: list(`01-01 | New Year's Day
      02-15 | Family Day | not in every province
      03-26 | Good Friday
      05-24 | Victoria Day | not in every province
      07-01 | Canada Day
      09-06 | Labour Day
      10-11 | Thanksgiving | not in every province
      12-25 | Christmas Day
      12-26 | Boxing Day | not in every province`) },
  { slug: "france", name: "France", short: "France", source: ["the French government's calendar", "https://calendrier.api.gouv.fr/jours-feries/metropole/2027.json"],
    about: "Holidays on a weekend aren't moved. Alsace and Moselle also have Good Friday and December 26.",
    days: list(`01-01 | New Year's Day
      03-29 | Easter Monday
      05-01 | Labour Day
      05-06 | Ascension Day
      05-08 | Victory Day
      05-17 | Whit Monday | some people work
      07-14 | Bastille Day
      08-15 | Assumption
      11-01 | All Saints' Day
      11-11 | Armistice Day
      12-25 | Christmas Day`) },
  { slug: "germany", name: "Germany", short: "Germany", source: ["the ADAC's list for 2027", "https://www.adac.de/news/reise-feiertage-brueckentage-2027/"],
    about: "The nine holidays every state has. Holidays on a weekend aren't moved. Some states have more, such as Corpus Christi on May 27.",
    days: list(`01-01 | New Year's Day
      03-26 | Good Friday
      03-29 | Easter Monday
      05-01 | Labour Day
      05-06 | Ascension Day
      05-17 | Whit Monday
      10-03 | German Unity Day
      12-25 | Christmas Day
      12-26 | Second day of Christmas`) },
  { slug: "hong-kong", name: "Hong Kong", short: "Hong Kong", sunday: true, source: ["the Hong Kong government", "https://www.gov.hk/en/about/abouthk/holiday/2027.htm"],
    about: "The general holidays, when banks, schools and most offices close. Some jobs only give the statutory holidays, which are fewer.",
    days: list(`01-01 | New Year's Day
      02-06 | Lunar New Year's Day
      02-08 | Third day of Lunar New Year
      02-09 | Fourth day of Lunar New Year
      03-26 | Good Friday
      03-27 | The day after Good Friday
      03-29 | Easter Monday
      04-05 | Ching Ming Festival
      05-01 | Labour Day
      05-13 | Buddha's Birthday
      06-09 | Tuen Ng Festival
      07-01 | Establishment Day
      09-16 | The day after Mid-Autumn Festival
      10-01 | National Day
      10-08 | Chung Yeung Festival
      12-25 | Christmas Day
      12-27 | The first weekday after Christmas Day`) },
  { slug: "india", name: "India", short: "India", source: ["the central government's list, as published by StaffNews", "https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html"],
    about: "The days central government offices in Delhi close. States and employers have their own lists, and holidays that follow the moon can move by a day.",
    days: list(`01-26 | Republic Day
      03-10 | Eid al-Fitr
      03-23 | Holi
      03-26 | Good Friday
      04-15 | Ram Navami
      04-19 | Mahavir Jayanti
      05-17 | Eid al-Adha
      05-20 | Buddha Purnima
      06-16 | Muharram
      08-15 | Independence Day
      08-25 | Janmashtami
      10-02 | Gandhi Jayanti
      10-09 | Dussehra
      10-29 | Diwali
      11-14 | Guru Nanak's Birthday
      12-25 | Christmas Day`),
    // The ones on working days. Staff choose two from this list.
    optional: { who: "Central government staff can pick any two optional holidays. Your company may have something similar.", source: "https://www.staffnews.in/2026/07/list-of-restricted-holidays-for-the-year-2027.html",
      days: list(`01-01 | New Year's Day
      01-14 | Makar Sankranti
      01-15 | Pongal
      02-11 | Basant Panchami
      02-19 | Shivaji Jayanti
      03-02 | Swami Dayananda Saraswati's Birthday
      03-05 | Jamat-ul-Vida
      03-22 | Holika Dahan
      04-07 | Gudi Padwa and Ugadi
      04-14 | Vaisakhi and Vishu
      07-05 | Rath Yatra
      08-17 | Raksha Bandhan
      10-06 | Dussehra Saptami
      10-07 | Dussehra Ashtami
      10-08 | Dussehra Navami
      10-15 | Maharishi Valmiki's Birthday
      10-18 | Karwa Chauth
      10-28 | Naraka Chaturdashi
      11-04 | Chhath Puja
      11-24 | Guru Tegh Bahadur's Martyrdom Day
      12-24 | Christmas Eve`) } },
  { slug: "ireland", name: "Ireland", short: "Ireland", source: ["the Workplace Relations Commission", "https://www.workplacerelations.ie/en/what_you_should_know/public-holidays/"],
    about: "Good Friday isn't a public holiday. Christmas Day and St. Stephen's Day fall on a weekend, and what people get instead is up to the employer.",
    days: list(`01-01 | New Year's Day
      02-01 | St. Brigid's Day holiday
      03-17 | St. Patrick's Day
      03-29 | Easter Monday
      05-03 | May holiday
      06-07 | June holiday
      08-02 | August holiday
      10-25 | October holiday
      12-25 | Christmas Day
      12-26 | St. Stephen's Day`) },
  { slug: "mexico", name: "Mexico", short: "Mexico", source: ["article 74 of the Federal Labour Law", "https://www.conceptosjuridicos.com/mx/articulos/ley-federal-del-trabajo-articulo-74/"],
    about: "The rest days in federal labour law. Holidays on a weekend aren't moved. Thursday and Friday before Easter aren't on the list, though some employers give them.",
    days: list(`01-01 | New Year's Day
      02-01 | Constitution Day
      03-15 | Benito Juárez's Birthday
      05-01 | Labour Day
      09-16 | Independence Day
      11-15 | Revolution Day
      12-25 | Christmas Day`) },
  { slug: "netherlands", name: "the Netherlands", short: "Netherlands", source: ["the Dutch government", "https://www.government.nl/topics/working-hours/question-and-answer/public-holidays-in-the-netherlands"],
    about: "No law gives anyone these days off: it depends on the contract. Holidays on a weekend aren't moved.",
    days: list(`01-01 | New Year's Day
      03-26 | Good Friday | many people work
      03-29 | Easter Monday
      04-27 | King's Day
      05-05 | Liberation Day | many people work
      05-06 | Ascension Day
      05-17 | Whit Monday
      12-25 | Christmas Day
      12-26 | Second day of Christmas`) },
  { slug: "new-zealand", name: "New Zealand", short: "New Zealand", source: ["1News' list for 2027", "https://www.1news.co.nz/2026/12/07/key-public-holidays-in-2027-and-how-to-maximise-annual-leave/"],
    about: "The national holidays. Each region also has its own anniversary day.",
    days: list(`01-01 | New Year's Day
      01-04 | Day after New Year's Day, moved from Saturday
      02-08 | Waitangi Day, moved from Saturday
      03-26 | Good Friday
      03-29 | Easter Monday
      04-26 | Anzac Day, moved from Sunday
      06-07 | King's Birthday
      06-25 | Matariki
      10-25 | Labour Day
      12-27 | Christmas Day, moved from Saturday
      12-28 | Boxing Day, moved from Sunday`) },
  { slug: "philippines", name: "the Philippines", short: "Philippines", sunday: true, source: ["Proclamation No. 1427, as published by GMA News", "https://www.gmanetwork.com/news/topstories/nation/1001999/malaca-ang-bares-holidays-for-2027/story/"],
    about: "Regular holidays and special non-working days. Eid'l Fitr and Eid'l Adha will be holidays too, but their dates aren't announced yet, so they aren't here. Holidays on a weekend aren't moved.",
    days: list(`01-01 | New Year's Day
      02-06 | Chinese New Year | special day, some people work
      03-25 | Maundy Thursday
      03-26 | Good Friday
      03-27 | Black Saturday | special day, some people work
      04-09 | Araw ng Kagitingan
      05-01 | Labor Day
      06-12 | Independence Day
      08-21 | Ninoy Aquino Day | special day, some people work
      08-30 | National Heroes Day
      11-01 | All Saints' Day | special day, some people work
      11-02 | All Souls' Day | special day, some people work
      11-30 | Bonifacio Day
      12-08 | Immaculate Conception | special day, some people work
      12-24 | Christmas Eve | special day, some people work
      12-25 | Christmas Day
      12-30 | Rizal Day
      12-31 | Last day of the year | special day, some people work`) },
  { slug: "singapore", name: "Singapore", short: "Singapore", source: ["the Ministry of Manpower", "https://www.mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027"],
    about: "The dates of Hari Raya Puasa and Hari Raya Haji can still change.",
    days: list(`01-01 | New Year's Day
      02-06 | Chinese New Year
      02-07 | Chinese New Year, second day
      02-08 | Chinese New Year, moved from Sunday
      03-10 | Hari Raya Puasa
      03-26 | Good Friday
      05-01 | Labour Day
      05-17 | Hari Raya Haji
      05-20 | Vesak Day
      08-09 | National Day
      10-28 | Deepavali
      12-25 | Christmas Day`) },
  { slug: "south-africa", name: "South Africa", short: "South Africa", source: ["the South African government", "https://www.gov.za/about-sa/public-holidays"],
    about: "A holiday on a Sunday also gives the Monday after it. One on a Saturday isn't moved, so Workers' Day and Christmas Day fall on a weekend.",
    days: list(`01-01 | New Year's Day
      03-22 | Human Rights Day, moved from Sunday
      03-26 | Good Friday
      03-29 | Family Day
      04-27 | Freedom Day
      05-01 | Workers' Day
      06-16 | Youth Day
      08-09 | National Women's Day
      09-24 | Heritage Day
      12-16 | Day of Reconciliation
      12-25 | Christmas Day
      12-27 | Day of Goodwill, moved from Sunday`) },
  { slug: "turkey", name: "Turkey", short: "Turkey", source: ["Diyanet, the state's religious authority", "https://vakithesaplama.diyanet.gov.tr/icerik.php?icerik=159"],
    about: "Every full day of holiday in the law. The afternoons of March 8 and October 28 are off too, so half a day of leave can be enough there. Holidays on a weekend aren't moved.",
    days: list(`01-01 | New Year's Day
      03-09 | Eid al-Fitr
      03-10 | Second day of Eid al-Fitr
      03-11 | Third day of Eid al-Fitr
      04-23 | National Sovereignty and Children's Day
      05-01 | Labour Day
      05-16 | Eid al-Adha
      05-17 | Second day of Eid al-Adha
      05-18 | Third day of Eid al-Adha
      05-19 | Eid al-Adha and Youth and Sports Day
      07-15 | Democracy and National Unity Day
      08-30 | Victory Day
      10-29 | Republic Day`) },
  { slug: "uk", name: "the UK", short: "UK", source: ["GOV.UK", "https://www.gov.uk/bank-holidays"],
    about: "England and Wales. Scotland has January 4, August 2 and November 30 instead of Easter Monday and August 30. Northern Ireland also has March 17 and July 12.",
    days: list(`01-01 | New Year's Day
      03-26 | Good Friday
      03-29 | Easter Monday | not in Scotland
      05-03 | Early May bank holiday
      05-31 | Spring bank holiday
      08-30 | Summer bank holiday | not in Scotland
      12-27 | Christmas Day, moved from Saturday
      12-28 | Boxing Day, moved from Sunday`) },
  { slug: "us", name: "the US", short: "US", sunday: true, source: ["the Office of Personnel Management", "https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/"],
    about: "Federal holidays. Private employers choose their own, and many stay open on the ones marked here.",
    days: list(`01-01 | New Year's Day
      01-18 | Martin Luther King Jr. Day | many people work
      02-15 | Presidents' Day | many people work
      05-31 | Memorial Day
      06-18 | Juneteenth, moved from Saturday | many people work
      07-05 | Independence Day, moved from Sunday
      09-06 | Labor Day
      10-11 | Columbus Day | many people work
      11-11 | Veterans Day | many people work
      11-25 | Thanksgiving
      12-24 | Christmas Day, moved from Saturday
      12-31 | New Year's Day 2028, moved from Saturday`) },
];

export const MAX_COUNTRIES = 6;
const DAY = 864e5, iso = (t: number) => new Date(t).toISOString().slice(0, 10);
// The year ends on a Friday, so what starts in it can run on to the Sunday after.
const LAST = "2028-01-02";
const weekend = (t: number) => [0, 6].includes(new Date(t).getUTCDay());

export const pathFor = (cs: Country[]) => `/days-off/${COUNTRIES.filter((c) => cs.includes(c)).map((c) => c.slug).join("-and-")}`;

// "us-and-uk" or "us-uk" -> [UK, US], always in the same order. Anything that isn't 2 to 6 different countries is null.
export function readPath(given: string): Country[] | null {
  const one = COUNTRIES.map((c) => c.slug).join("|");
  if (!new RegExp(`^(?:${one})(?:-(?:and-)?(?:${one}))+$`).test(given)) return null;
  const slugs = given.match(new RegExp(one, "g"))!, found = COUNTRIES.filter((c) => slugs.includes(c.slug));
  return found.length === slugs.length && found.length >= 2 && found.length <= MAX_COUNTRIES ? found : null;
}

// The holidays somebody's employer really gives, from an address: "not" is days to leave out and "also" days of their own, as 0415.0616. The
// result has "own", those two in one fixed order for the next address. A weekend, a day that's a holiday anyway, and nonsense are left out.
export function ownList(c: Country, not: string | null, also: string | null): Country {
  const read = (s: string | null) => [...new Set((s ?? "").slice(0, 200).split("."))].filter((d) => /^\d{4}$/.test(d)).sort(), full = (d: string) => `2027-${d.slice(0, 2)}-${d.slice(2)}`;
  const out = read(not).filter((d) => c.days.some((x) => x.date === full(d)));
  const more = read(also).filter((d) => { const t = Date.parse(full(d)); return !Number.isNaN(t) && iso(t) === full(d) && !weekend(t) && !c.days.some((x) => x.date === full(d)); }).slice(0, 10);
  if (!out.length && !more.length) return c;
  const days = [...c.days.filter((x) => !out.some((d) => full(d) === x.date)), ...more.map((d) => c.optional?.days.find((x) => x.date === full(d)) ?? { date: full(d), name: "Your own day" })].sort((a, b) => (a.date < b.date ? -1 : 1));
  return { ...c, days, own: [out.length ? `not=${out.join(".")}` : "", more.length ? `also=${more.join(".")}` : ""].filter(Boolean).join("&") };
}

// The two optional holidays that give somebody the most days off, as 0322: the best one, then the best to go with it.
export function bestOptional(c: Country, days: number, from: string, like: Style): string[] {
  const picked: Holiday[] = [];
  for (let i = 0; i < 2; i++) {
    let top: Holiday | undefined, most = -1;
    for (const d of c.optional?.days ?? []) {
      if (d.date < from || picked.includes(d) || c.days.some((x) => x.date === d.date)) continue;
      const p = planLeave([{ country: { ...c, days: [...c.days, ...picked, d] }, days }], from, like), worth = p.off + p.free.reduce((n, b) => n + b.days, 0) - p.used[0] / 1000;
      if (worth > most) [top, most] = [d, worth];
    }
    if (top) picked.push(top);
  }
  return picked.map((d) => d.date.slice(5).replace("-", "")).sort();
}

// What an assistant might write for a country, besides its slug and names. Scotland and Northern Ireland have other holidays, so they aren't here.
const ALSO: Record<string, string[]> = {
  australia: ["au", "aus"], canada: ["ca", "can"], france: ["fr", "fra"], germany: ["de", "deu", "deutschland"], india: ["in", "ind"], ireland: ["ie", "irl", "republic of ireland"],
  mexico: ["mx", "mex", "méxico"], netherlands: ["nl", "nld", "holland"], "new-zealand": ["nz", "nzl"], singapore: ["sg", "sgp"], "hong-kong": ["hk", "hkg"], philippines: ["ph", "phl"], "south-africa": ["za", "zaf", "rsa"], uk: ["gb", "gbr", "united kingdom", "great britain", "britain", "england", "wales"],
  turkey: ["tr", "tur", "t\u00fcrkiye", "turkiye"], us: ["usa", "united states", "united states of america", "america"],
};
export function findCountry(given: string): Country | undefined {
  const t = given.trim().toLowerCase().replace(/^the /, "");
  return COUNTRIES.find((c) => [c.slug, c.short.toLowerCase(), c.name.toLowerCase().replace(/^the /, ""), ...(ALSO[c.slug] ?? [])].includes(t));
}

export type SharedDay = { date: string; names: string[]; notes: string[] };
export function sharedDays(cs: Country[]): SharedDay[] {
  return cs[0].days.filter((d) => !weekend(Date.parse(d.date)) && cs.every((c) => c.days.some((x) => x.date === d.date))).map(({ date }) => {
    const each = cs.map((c) => ({ c, d: c.days.find((x) => x.date === date)! }));
    return { date, names: each.map((e) => e.d.name), notes: each.filter((e) => e.d.note).map((e) => `${e.c.short}: ${e.d.note}`) };
  });
}

// Three days or more in a row that everyone has off already. breaks() keeps only the best of the breaks that overlap, so one of these can be
// missing there, inside a longer one that takes leave.
export function freeWeekends(cs: Country[], from: string): { start: string; end: string }[] {
  const off = cs.map((c) => new Set(c.days.map((d) => d.date))), all = (t: number) => weekend(t) || off.every((s) => s.has(iso(t))), last = Date.parse(LAST), found = [];
  for (let a = Date.parse("2027-01-01"); a <= last; a += DAY) {
    if (!all(a)) continue;
    let b = a;
    while (b < last && all(b + DAY)) b += DAY;
    if (b - a >= 2 * DAY && iso(a) >= from) found.push({ start: iso(a), end: iso(b) });
    a = b;
  }
  return found;
}

export type Break = { start: string; end: string; days: number; leave: number[] };

// Runs of days off in a row, and the leave each country's people take for it. "short" is 3 days or more for at most 2 days of leave each,
// "weeks" is 9 days or more for at most 5. A break is worth its length less the average leave, and has to beat an ordinary weekend (2)
// or week off (4). The best one is taken first, then the best that doesn't touch it.
export function breaks(cs: Country[], from: string): { short: Break[]; weeks: Break[] } {
  const off = cs.map((c) => new Set(c.days.map((d) => Date.parse(d.date)))), last = Date.parse(LAST), first = Math.max(Date.parse(from), Date.parse("2027-01-01"));
  const free = (t: number, i: number) => weekend(t) || off[i].has(t), any = (t: number) => cs.some((_, i) => free(t, i));
  const find = (min: number, max: number, leaveMax: number, beat: number) => {
    const all: (Break & { a: number; b: number; worth: number })[] = [];
    for (let a = first; a <= last; a += DAY) {
      if (!any(a)) continue;
      const leave = cs.map(() => 0);
      for (let b = a, days = 1; b <= last && days <= max; b += DAY, days++) {
        cs.forEach((_, i) => { if (!free(b, i)) leave[i]++; });
        if (Math.max(...leave) > leaveMax) break;
        const worth = days - leave.reduce((x, y) => x + y, 0) / cs.length;
        if (days >= min && any(b) && worth > beat) all.push({ start: iso(a), end: iso(b), days, leave: [...leave], a, b, worth });
      }
    }
    all.sort((x, y) => y.worth - x.worth || Math.max(...x.leave) - Math.max(...y.leave) || x.days - y.days || x.a - y.a);
    const kept: typeof all = [];
    for (const x of all) if (kept.every((k) => x.b < k.a || x.a > k.b)) kept.push(x);
    return kept;
  };
  const tidy = (l: ReturnType<typeof find>) => l.sort((x, y) => x.a - y.a).map(({ start, end, days, leave }) => ({ start, end, days, leave }));
  return { short: tidy(find(3, 6, 2, 2)), weeks: tidy(find(9, 12, 5, 4).slice(0, 4)) };
}

export const LEAVE_MAX = 30;
export const STYLES = ["best", "weekends", "weeks"] as const;
export type Style = (typeof STYLES)[number];
export type Planned = Break & { take: string[][] };
const LENGTH: Record<Style, [number, number]> = { best: [3, 12], weekends: [3, 5], weeks: [9, 16] }; // days, shortest and longest
const GAP = 6; // from the last day of one break to the first of the next: a week of work

// /time-off: which days of leave to take, for one person, or for two who want the same breaks. Of all sets of breaks that fit into what each
// has, the one worth most. Only breaks with a public holiday in them: any other week costs the same whenever you take it, so leave can be left
// over. "take" is the working days each has to ask for. "free" is the long weekends that take no leave from anyone.
export function planLeave(people: { country: Country; days: number }[], from: string, like: Style): { breaks: Planned[]; free: Planned[]; used: number[]; off: number } {
  // Days are numbered from January 1, 2027 to the end of the weekend after December 31. Everything the search needs is worked out once per day.
  const zero = Date.parse("2027-01-01"), last = 366, first = Math.max(0, (Date.parse(from) - zero) / DAY), day = (n: number) => iso(zero + n * DAY);
  const off = people.map((p) => new Map(p.country.days.map((d) => [(Date.parse(d.date) - zero) / DAY, d]))), each = Array.from({ length: last + 1 }, (_, n) => n);
  const rest = each.map((n) => [1, 2].includes(n % 7)), work = off.map((o) => each.map((n) => !rest[n] && !o.has(n))); // January 1, 2027 is a Friday
  const all = each.map((n) => work.every((w) => !w[n])), any = each.map((n) => work.some((w) => !w[n]));
  const holiday = each.map((n) => !rest[n] && off.some((o) => o.has(n)));
  const unsure = each.map((n) => (rest[n] ? 0 : off.reduce((sum, o) => { const note = o.get(n)?.note; return sum + (!note ? 0 : /work/.test(note) ? 0.3 : 0.05); }, 0)));
  const [min, max] = LENGTH[like], budget = [people[0].days, people[1]?.days ?? 0];
  const long = freeWeekends(people.map((p) => p.country), from).map((w) => ({ ...w, a: (Date.parse(w.start) - zero) / DAY, b: (Date.parse(w.end) - zero) / DAY }));
  const found: { a: number; b: number; days: number; leave: number[]; worth: number }[] = [];
  for (let a = first; a <= last; a++) {
    if (a > first && all[a - 1]) continue;
    const leave = people.map(() => 0);
    let special = false, doubt = 0;
    for (let b = a, days = 1; b <= last && days <= max; b++, days++) {
      for (let i = 0; i < leave.length; i++) if (work[i][b]) leave[i]++;
      special ||= holiday[b];
      doubt += unsure[b];
      if (leave.some((n, i) => n > budget[i])) break;
      // It ends where work starts again. Only one day of leave may lengthen a long weekend at its edge.
      if (days < min || !special || (b < last && all[b + 1]) || leave.every((n) => !n) || (!(any[a] && any[b]) && leave.some((n) => n > 1))) continue;
      // Worth: what it adds to an ordinary weekend and to a long weekend you'd have anyway. Between equals: more breaks, then longer ones, then
      // less leave; and a holiday that not everyone in the country gets counts for a little less.
      const had = long.reduce((n, w) => (w.a >= a && w.b <= b ? n + w.b - w.a - 1 : n), 0);
      found.push({ a, b, days, leave: [...leave], worth: days * 1.1 - 1.8 - had - doubt - 0.001 * (leave[0] + (leave[1] ?? 0)) });
    }
  }
  found.sort((x, y) => x.b - y.b || x.a - y.a);
  // best[i][j]: the most that the first i breaks can be worth with j leave used, where j stands for both people's leave.
  const wide = budget[1] + 1, cells = (budget[0] + 1) * wide, best = [new Float64Array(cells)], before: number[] = [];
  found.forEach((x, i) => {
    let k = i;
    while (k > 0 && found[k - 1].b > x.a - GAP) k--;
    before.push(k);
    const row = best[i].slice(), was = best[k], [p, q = 0] = x.leave, back = p * wide + q;
    for (let u = p; u <= budget[0]; u++) for (let v = q; v < wide; v++) {
      const at = u * wide + v, sum = was[at - back] + x.worth;
      if (sum > row[at]) row[at] = sum;
    }
    best.push(row);
  });
  const breaks: Planned[] = [];
  for (let i = found.length, at = cells - 1; i > 0;) {
    if (best[i][at] === best[i - 1][at]) { i--; continue; }
    const { a, b, days, leave } = found[i - 1];
    breaks.unshift({ start: day(a), end: day(b), days, leave, take: work.map((w) => each.slice(a, b + 1).filter((n) => w[n]).map(day)) });
    at -= leave[0] * wide + (leave[1] ?? 0);
    i = before[i - 1];
  }
  // Too little leave for a whole week, or too little of the year left.
  if (!breaks.length && like === "weeks") return planLeave(people, from, "best");
  const none = long.filter((w) => breaks.every((b) => b.end < w.start || b.start > w.end)).map((w) => ({ start: w.start, end: w.end, days: w.b - w.a + 1, leave: people.map(() => 0), take: people.map(() => []) }));
  return { breaks, free: none, used: people.map((_, i) => breaks.reduce((n, b) => n + b.leave[i], 0)), off: breaks.reduce((n, b) => n + b.days, 0) };
}
