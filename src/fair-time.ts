// /fair: the least painful time of day for people in different time zones. No imports: tests and the GitHub action (actions/when)
// run it as it is.
//
// Every half hour of the day gets a score per person from their own clock. The best time is the one whose worst score is lowest,
// then the lowest total. If that's bad for somebody, people take turns: whoever has had the fewest bad turns is next, at
// the time that's least bad for them, unless that time is much worse than the best one.

const HALF = 30 * 60000, DAY = 86400000;
//                 12am             4am           8am                     noon                    4pm           8pm
const PAIN = [6, 8, 9, 10,   10, 8, 6, 4,   3, 2, 2, 2,   2, 2, 2, 2,   2, 1, 0, 0,   0, 0, 2, 4];
const FINE = 3; // 8 AM to 11 PM: nobody is said to have it worst
const MUCH_WORSE = 4;

export type FairPerson = { id: number; timezone: string; turns: number };
export type Fairest = { start: number; worst: number | null };

// How far tz is ahead of UTC at that moment, in ms.
export function aheadAt(ms: number, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(ms).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000;
}

export function fairest(people: FairPerson[], now: number): Fairest | null {
  if (people.length < 2) return null;
  // Each time of day once, at least an hour ahead. Whole hours come first, then half hours, in the same order all day long, so
  // equal times don't swap places as the day goes on.
  const day = now - (now % DAY), ahead = people.map((p) => aheadAt(now + DAY / 2, p.timezone));
  const times = [...Array(48)].map((_, i) => {
    let start = day + (i % 24) * 2 * HALF + (i < 24 ? 0 : HALF);
    while (start < now + 2 * HALF) start += DAY;
    const pain = people.map((_p, k) => PAIN[Math.floor((((start + ahead[k]) % DAY) + DAY) % DAY / (2 * HALF))]);
    const max = Math.max(...pain);
    // Equally bad for several people: it counts as the turn of whoever has had the fewest.
    const worst = people.filter((_p, k) => pain[k] === max).reduce((a, b) => (b.turns < a.turns ? b : a));
    return { start, max, sum: pain.reduce((a, b) => a + b, 0), worst };
  });
  type Time = (typeof times)[number];
  const pick = (list: Time[], turns: (t: Time) => number) => list.reduce((a, b) => ((turns(b) - turns(a) || b.max - a.max || b.sum - a.sum) < 0 ? b : a));
  const best = pick(times, () => 0);
  if (best.max <= FINE) return { start: best.start, worst: null };
  const turn = pick(times.filter((t) => t.max > FINE && t.max <= best.max + MUCH_WORSE), (t) => t.worst.turns);
  return { start: turn.start, worst: turn.worst.id };
}
