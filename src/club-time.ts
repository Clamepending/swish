// /club: when a group usually meets next. Works on the date and time on the wall ("2027-01-14T19:00"); index.ts turns it into a
// moment in the club's time zone. No imports: tests run it as it is.
export type Every = "2weeks" | "month";

const plus = (wall: string, days: number) => new Date(Date.parse(`${wall.slice(0, 10)}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10) + wall.slice(10);

// Two weeks later, or the same weekday of the next month: the second Thursday, or the last one if there's no fifth.
export function stepWall(wall: string, every: Every): string {
  if (every === "2weeks") return plus(wall, 14);
  const nth = (w: string) => Math.ceil(Number(w.slice(8, 10)) / 7), four = plus(wall, 28), five = plus(wall, 35), month = Number(wall.slice(5, 7)) % 12 + 1;
  return Number(five.slice(5, 7)) === month && nth(five) <= nth(wall) ? five : four;
}

// What the poll offers: the usual day, the day after, and one more.
export const offerWalls = (wall: string, every: Every): string[] => [0, 1, every === "month" ? 7 : 2].map((d) => plus(wall, d));
