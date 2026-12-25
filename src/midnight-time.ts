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
