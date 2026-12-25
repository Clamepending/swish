// Public holidays in 2027 for /days-off (src/days-off.ts), and which breaks people in different countries can take together.
// Dates are the days people are actually off: a holiday that moves from a weekend to a weekday is listed on the weekday. Each list was
// checked on December 24, 2026 against the source named with it. To add a year, check every list again: moon-dated holidays move.
export type Holiday = { date: string; name: string; note?: string };
export type Country = { slug: string; name: string; short: string; about: string; source: [string, string]; days: Holiday[] };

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
  { slug: "canada", name: "Canada", short: "Canada", source: ["Ontario's employment standards guide", "https://www.ontario.ca/document/your-guide-employment-standards-act-0/public-holidays"],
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
      12-25 | Christmas Day`) },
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
  { slug: "us", name: "the US", short: "US", source: ["the Office of Personnel Management", "https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/"],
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
const weekend = (t: number) => [0, 6].includes(new Date(t).getUTCDay());

export const pathFor = (cs: Country[]) => `/days-off/${COUNTRIES.filter((c) => cs.includes(c)).map((c) => c.slug).join("-and-")}`;

// "us-and-uk" or "us-uk" -> [UK, US], always in the same order. Anything that isn't 2 to 6 different countries is null.
export function readPath(given: string): Country[] | null {
  const one = COUNTRIES.map((c) => c.slug).join("|");
  if (!new RegExp(`^(?:${one})(?:-(?:and-)?(?:${one}))+$`).test(given)) return null;
  const slugs = given.match(new RegExp(one, "g"))!, found = COUNTRIES.filter((c) => slugs.includes(c.slug));
  return found.length === slugs.length && found.length >= 2 && found.length <= MAX_COUNTRIES ? found : null;
}

// What an assistant might write for a country, besides its slug and names. Scotland and Northern Ireland have other holidays, so they aren't here.
const ALSO: Record<string, string[]> = {
  australia: ["au", "aus"], canada: ["ca", "can"], france: ["fr", "fra"], germany: ["de", "deu", "deutschland"], india: ["in", "ind"], ireland: ["ie", "irl", "republic of ireland"],
  mexico: ["mx", "mex", "méxico"], netherlands: ["nl", "nld", "holland"], "new-zealand": ["nz", "nzl"], singapore: ["sg", "sgp"], uk: ["gb", "gbr", "united kingdom", "great britain", "britain", "england", "wales"],
  us: ["usa", "united states", "united states of america", "america"],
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
  const off = cs.map((c) => new Set(c.days.map((d) => d.date))), all = (t: number) => weekend(t) || off.every((s) => s.has(iso(t))), last = Date.parse("2027-12-31"), found = [];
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
  const off = cs.map((c) => new Set(c.days.map((d) => Date.parse(d.date)))), last = Date.parse("2027-12-31"), first = Math.max(Date.parse(from), Date.parse("2027-01-01"));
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
