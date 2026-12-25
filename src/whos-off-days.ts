// The dates behind /whos-off: leave, overlaps and who's away when. Days are "2027-05-29" and compare as text.
import type { Country } from "./holidays";

export type Range = { id: number; start: string; end: string };
export type Off = { name: string; country: Country | null; days: Range[] };
export type Summary = { today: string[]; next: { start: string; names: string[] } | null; most: { start: string; end: string; names: string[]; all: boolean } | null };

export const nextDay = (d: string, n = 1) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const weekend = (d: string) => [0, 6].includes(new Date(d).getUTCDay());
const holiday = (d: string, c: Country | null) => !weekend(d) && !!c?.days.some((h) => h.date === d);

// Days of leave a stretch takes: weekdays that aren't a public holiday where they live.
export function workdays(r: { start: string; end: string }, c: Country | null): number {
  let n = 0;
  for (let d = r.start; d <= r.end; d = nextDay(d)) if (!weekend(d) && !holiday(d, c)) n++;
  return n;
}

// Someone's new days, joined with those that overlap or touch them.
export function addRange(have: Range[], start: string, end: string): { start: string; end: string; gone: number[] } {
  const gone: number[] = [];
  for (const r of [...have].sort((a, b) => (a.start < b.start ? -1 : 1))) {
    if (r.start > nextDay(end) || nextDay(r.end) < start) continue;
    gone.push(r.id);
    if (r.start < start) start = r.start;
    if (r.end > end) end = r.end;
  }
  return { start, end, gone };
}

// "most" is the first of the longest stretches with the most people away, if at least two of them took leave for it: that everyone in one
// country has a public holiday is no news. Weekends join two stretches up but don't start or end one.
export function summary(people: Off[], today: string): Summary {
  const booked = (p: Off, d: string) => p.days.some((r) => r.start <= d && d <= r.end), off = (p: Off, d: string) => booked(p, d) || holiday(d, p.country);
  const later = people.flatMap((p) => p.days).filter((r) => r.start > today).map((r) => r.start).sort()[0];
  const last = people.flatMap((p) => p.days).map((r) => r.end).sort().at(-1) ?? today;
  type Run = { start: string; end: string; who: Off[]; days: number };
  let run: Run | null = null;
  const runs: Run[] = [];
  for (let d = today; d <= last; d = nextDay(d)) {
    if (weekend(d)) continue;
    const who = people.filter((p) => off(p, d));
    if (people.filter((p) => booked(p, d)).length < 2) { run = null; continue; }
    if (run && run.who.length === who.length && who.every((p) => run!.who.includes(p))) { run.end = d; run.days++; }
    else runs.push(run = { start: d, end: d, who, days: 1 });
  }
  const most = runs.sort((a, b) => b.who.length - a.who.length || b.days - a.days || (a.start < b.start ? -1 : 1))[0];
  return {
    today: people.filter((p) => off(p, today)).map((p) => p.name),
    next: later ? { start: later, names: people.filter((p) => p.days.some((r) => r.start === later)).map((p) => p.name) } : null,
    most: !most ? null : { start: most.start, end: most.end, names: most.who.map((p) => p.name), all: most.who.length === people.length },
  };
}
