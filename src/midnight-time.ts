// /midnight: which new year it's about, and the message to send. No imports: tests run it as it is.

// The coming new year. For its first week, the one that has just begun, so nobody's page changes while they're still celebrating.
export const newYearOf = (now: number): number => new Date(now - 7 * 86400000).getUTCFullYear() + 1;

const listed = (all: string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`);
export type Racer = { name: string; at: number };
// Whoever's midnight comes first, if it isn't the same moment for everyone.
export function firstOf(people: Racer[]): string[] {
  const at = Math.min(...people.map((p) => p.at));
  return people.some((p) => p.at !== at) ? people.filter((p) => p.at === at).map((p) => p.name) : [];
}
export const firstText = (first: string[], year: number) => `${first.length > 3 ? listed([...first.slice(0, 2), `${first.length - 2} more`]) : listed(first)} ${first.length === 1 ? "gets" : "get"} to ${year} first`;
export function raceText(people: Racer[], year: number, link: string): string {
  const first = firstOf(people), rest = people.filter((p) => !first.includes(p.name)).sort((a, b) => a.at - b.at).map((p) => p.name);
  const who = first.length ? `${firstText(first, year)}, then ${listed(rest.length > 4 ? [...rest.slice(0, 3), `${rest.length - 3} more`] : rest)}.` : `Who of us gets to ${year} first?`;
  return `${who} Add yourself and see when it's midnight for everyone: ${link}`;
}

// Places people know, first to last, with their hours from UTC on New Year's Eve.
const WORLD: [string, number][] = [["Kiritimati, Kiribati", 14], ["Apia, Samoa", 13], ["Auckland, New Zealand", 13], ["Sydney, Australia", 11], ["Tokyo, Japan", 9], ["Delhi, India", 5.5], ["Dubai, UAE", 4], ["Berlin, Germany", 1], ["London, UK", 0], ["S\u00e3o Paulo, Brazil", -3], ["New York, US", -5], ["Los Angeles, US", -8], ["Honolulu, US", -10], ["Pago Pago, American Samoa", -11]];
export const worldOf = (year: number): Racer[] => WORLD.map(([name, hours]) => ({ name, at: Date.UTC(year, 0, 1) - hours * 3600000 }));

// For the page script (no backticks): the time left in words, and what to tell somebody who has typed nothing yet.
export const ANSWER_JS = `function left(ms) {
  const s = Math.ceil(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? d + (d === 1 ? " day" : " days") + (h % 24 ? " " + (h % 24) + " h" : "") : h ? h + " h " + (m % 60) + " min" : m + ":" + String(s % 60).padStart(2, "0");
}
function answer(now, mine, first, year) {
  const hours = Math.round((mine - first) / 360000) / 10;
  return [now >= mine ? "You're in " + year + ". Happy New Year!" : "You get there in " + left(mine - now) + ".",
    hours <= 0 ? "Nobody on Earth is earlier." : "Kiritimati in Kiribati " + (now >= first ? "got there first, " : "is first, ") + hours + (hours === 1 ? " hour" : " hours") + " before you."];
}`;
