// Dates for /birthdays, on the server. No imports: tests run it as it is. The page has the same rules in src/birthday-js.ts.

const DAY = 86400000, ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const isDay = (month: unknown, day: unknown): boolean =>
  Number.isInteger(month) && Number.isInteger(day) && (month as number) >= 1 && (month as number) <= 12 && (day as number) >= 1 && (day as number) <= new Date(Date.UTC(2028, month as number, 0)).getUTCDate();
// February 29 is the 28th in a year without one.
const onYear = (month: number, day: number, year: number) => ymd(Date.UTC(year, month - 1, Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate())));
export function nextBirthday(month: number, day: number, today: string): string {
  const year = Number(today.slice(0, 4)), on = onYear(month, day, year);
  return on < today ? onYear(month, day, year + 1) : on;
}
// What a calendar gets: from a month ago to 13 months ahead, so nothing vanishes the day after and next year's is always there.
export function feedDays(month: number, day: number, today: string): { year: number; on: string; nudge: string }[] {
  const year = Number(today.slice(0, 4)), from = ymd(Date.parse(today) - 30 * DAY), to = ymd(Date.parse(today) + 395 * DAY);
  return [year - 1, year, year + 1, year + 2].map((y) => ({ year: y, on: onYear(month, day, y) })).filter((x) => x.on >= from && x.on <= to).map((x) => ({ ...x, nudge: ymd(Date.parse(x.on) - 14 * DAY) }));
}
