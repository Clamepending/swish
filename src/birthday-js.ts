// Page script for /birthdays. The rules for dates are the same as in src/birthday-days.ts, which a test checks for every day of the year.
// Page script rules: no backticks, no dollar-brace.
export const BIRTHDAY_JS = `const ymd = (ms) => new Date(ms).toISOString().slice(0, 10), plus = (d, n) => ymd(Date.parse(d) + n * 86400000);
const lastOf = (m, y) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const onYear = (m, d, y) => ymd(Date.UTC(y, m - 1, Math.min(d, lastOf(m, y))));
const nextBirthday = (m, d, today) => { const y = Number(today.slice(0, 4)), on = onYear(m, d, y); return on < today ? onYear(m, d, y + 1) : on; };
const daysTo = (on, today) => Math.round((Date.parse(on) - Date.parse(today)) / 86400000);
const weekday = (d) => new Date(d).getUTCDay();
const closestSaturday = (on) => plus(on, [-1, -2, -3, 3, 2, 1, 0][weekday(on)]);
// Three evenings to ask about: the Friday and Saturday closest to it and the day itself, or the next weekends if those are gone.
function nights(on, today) {
  const sat = closestSaturday(on), all = [on, plus(sat, -1), sat, plus(sat, 6), plus(sat, 7), plus(sat, 13)].filter((d, i, l) => d > today && l.indexOf(d) === i);
  return all.slice(0, 3).sort();
}
const nextSaturday = (m, d, y) => { do { y++; } while (weekday(onYear(m, d, y)) !== 6); return y; };`;
