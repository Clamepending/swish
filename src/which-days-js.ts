// Page script for /which-days: which dates suit the most people. Tested on its own (test/which-days.test.mjs). "days" is one character for
// each day of the calendar, "1" if that person can make it. Page script rules: no backticks, no dollar-brace.
export const DAYS_JS = `const plus = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const daysFrom = (first, last) => { const l = []; for (let d = first; d <= last && l.length < 400; d = plus(d, 1)) l.push(d); return l; };
const short = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const span = (a, b) => (a === b ? short(a) : short(a) + " to " + short(b));
// Up to three, most people first, then soonest. One that shares a day with a better one is left out.
function best(people, first, length, weekend, today) {
  const total = Math.max(0, ...people.map((p) => p.days.length)), all = [];
  for (let i = 0; i + length <= total; i++) {
    const start = plus(first, i);
    if (start < today || (weekend && new Date(start).getUTCDay() !== 6)) continue;
    const can = people.filter((p) => p.days.slice(i, i + length).indexOf("0") < 0);
    if (can.length) all.push({ start, end: plus(start, length - 1), can: can.map((p) => p.name), not: people.filter((p) => can.indexOf(p) < 0).map((p) => p.name) });
  }
  all.sort((a, b) => b.can.length - a.can.length || (a.start < b.start ? -1 : 1));
  const top = [];
  for (const x of all) if (top.length < 3 && !top.some((t) => x.start <= t.end && t.start <= x.end)) top.push(x);
  return top;
}`;
