// Reads times the way people type them. Used by the Discord command (src/discord.ts) and the GitHub action
// (actions/when), which runs this file as it is on Node 24: keep it free of imports and of TypeScript that needs compiling
// (enums, namespaces, parameter properties).

const DAY = 86400000;
export const MAX_TIMES = 5;

// "fri 7pm, sat 2:30pm, tomorrow 6pm, 2027-01-09 19:00" in a time zone -> ISO instants.

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_RE = "today|tonight|tomorrow|tmrw|sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|\\d{4}-\\d{2}-\\d{2}";
const TIME_RE = "noon|midnight|(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?";
const TOKEN = new RegExp(`^(${DAY_RE})\\s+(?:at\\s+)?(${TIME_RE})$`);
const FIRST_TIME = new RegExp(`(?:^|[\\s,:(-])(?:${DAY_RE})\\s+(?:at\\s+)?(?:${TIME_RE})(?=$|[\\s,;)])`, "i");

function partsIn(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second, dow: DAYS.indexOf(String(p.weekday).toLowerCase().slice(0, 3)) };
}

// Wall-clock time in tz -> UTC ms (two passes so DST edges land right).
export function zoned(y: number, m: number, d: number, h: number, min: number, tz: string): number {
  let guess = Date.UTC(y, m - 1, d, h, min);
  for (let i = 0; i < 2; i++) {
    const p = partsIn(guess, tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    guess += Date.UTC(y, m - 1, d, h, min) - asUtc;
  }
  return guess;
}

// When a "tonight" ends: the next 5 AM in tz that's at least three hours away. Just after midnight that's still this night; at
// 3 AM it's the evening ahead.
export function morningAfter(nowMs: number, tz: string): number {
  const p = partsIn(nowMs, tz);
  for (let add = 0; ; add++) {
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d + add));
    const at = zoned(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), 5, 0, tz);
    if (at - nowMs >= 3 * 3600000) return at;
  }
}

export function parseTimes(text: string, tz: string, nowMs: number): string[] {
  const tokens = text.toLowerCase().split(/[,;\n]|\band\b/).map((t) => t.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (!tokens.length) throw new Error('Add some times, like "fri 7pm, sat 2pm".');
  if (tokens.length > MAX_TIMES) throw new Error(`Up to ${MAX_TIMES} times per plan.`);
  const today = partsIn(nowMs, tz);
  const out: string[] = [];
  for (const t of tokens) {
    const m = t.match(TOKEN);
    if (!m) throw new Error(`I couldn't read "${t.slice(0, 40)}". Write a day and a time, like "fri 7pm", "tomorrow 6:30pm" or "2027-01-09 19:00".`);
    const [, day, timeWord, hh, mm, ampm] = m;
    let h: number, min: number;
    if (timeWord === "noon") { h = 12; min = 0; }
    else if (timeWord === "midnight") { h = 0; min = 0; }
    else {
      h = Number(hh); min = mm ? Number(mm) : 0;
      if (min > 59) throw new Error(`"${t}" has an odd minute.`);
      if (ampm) {
        if (h < 1 || h > 12) throw new Error(`"${t}": with am or pm, the hour is 1 to 12.`);
        h = (h % 12) + (ampm === "pm" ? 12 : 0);
      } else if (!mm && h <= 12) {
        throw new Error(`"${t}": add am or pm (or use 24-hour time like 19:00).`);
      } else if (h > 23) throw new Error(`"${t}" has an odd hour.`);
    }
    let y = today.y, mo = today.m, d = today.d;
    if (/^\d{4}-/.test(day)) {
      [y, mo, d] = day.split("-").map(Number);
    } else {
      let add: number;
      if (day === "today" || day === "tonight") add = 0;
      else if (day === "tomorrow" || day === "tmrw") add = 1;
      else {
        add = (DAYS.indexOf(day.slice(0, 3)) - today.dow + 7) % 7;
        // "fri 7pm" on a Friday after 7pm means next Friday.
        if (add === 0 && h * 60 + min <= today.h * 60 + today.min) add = 7;
      }
      const base = new Date(Date.UTC(today.y, today.m - 1, today.d + add));
      y = base.getUTCFullYear(); mo = base.getUTCMonth() + 1; d = base.getUTCDate();
    }
    const at = zoned(y, mo, d, h, min, tz);
    if (!Number.isFinite(at)) throw new Error(`"${t}" isn't a real date.`);
    if (at <= nowMs) throw new Error(`"${t}" is in the past.`);
    if (at > nowMs + 365 * DAY) throw new Error(`"${t}" is more than a year away.`);
    const iso = new Date(at).toISOString();
    if (!out.includes(iso)) out.push(iso);
  }
  return out;
}

// "contributor call fri 5pm, mon 6pm" -> what it is and the times, split at the first day followed by a time. A day name
// on its own belongs to the title ("Friday drinks fri 8pm").
export function splitPlan(text: string): { what: string; times: string } {
  const m = text.match(FIRST_TIME);
  if (!m) return { what: text.trim(), times: "" };
  const at = m.index! + (/^[\s,:(-]/.test(m[0]) ? 1 : 0);
  return { what: text.slice(0, at).replace(/[\s,:;(–-]+$/, "").replace(/\s+(?:on|at|for)$/i, "").trim(), times: text.slice(at).replace(/[\s.)]+$/, "") };
}

// A time zone at the end of a line: "standup tue 9am Europe/Berlin".
const ZONE = /(?:^|[\s,(])((?:[A-Z][A-Za-z]+\/[A-Za-z_+-]+[0-9]*(?:\/[A-Za-z_]+)?)|UTC)\)?\s*$/;
export function splitZone(text: string): { rest: string; timezone: string | null } {
  const z = text.match(ZONE);
  return z ? { rest: text.slice(0, z.index).trim(), timezone: z[1] } : { rest: text, timezone: null };
}
