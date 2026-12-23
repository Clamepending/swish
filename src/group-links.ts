// Group links that need no account: the parts of POST /api/group-links (MCP make_group_link) that don't touch the
// database. An assistant with no sign-in names the organizer, the plan and a few times, and gets two links back: one
// for the group chat, and a private one for the organizer.
import { zoned } from "./times";

const DAY = 86400000;
export const LINK_UNANSWERED_DAYS = 14;
export const LINK_KEEP_DAYS = 30; // after the last suggested time, once someone answered

// The secret is after the "#": browsers don't send that part to any server, so it stays out of request logs, referrers
// and link previews. The page stores it and takes it out of the address bar.
export const organizerLink = (origin: string, token: string, secret: string) => `${origin}/g/${token}#organizer=${secret}`;
export function parseOrganizerLink(v: unknown): { token: string; secret: string } | null {
  const m = typeof v === "string" ? v.trim().match(/\/g\/([0-9a-f]{32})\/?#organizer=([0-9a-f]{32})$/) : null;
  return m ? { token: m[1], secret: m[2] } : null;
}

export const unansweredExpiry = (now: number, slots: { end: number }[]) =>
  Math.min(now + LINK_UNANSWERED_DAYS * DAY, Math.max(...slots.map((s) => s.end)) + DAY);
export const answeredExpiry = (slots: { end: number }[]) => Math.max(...slots.map((s) => s.end)) + LINK_KEEP_DAYS * DAY;

// The page shows these words on Swish's domain and nobody signed in to write them, so they can't carry a link.
export const LINK_LIKE =
  /:\/\/|\bwww\.|\b[\p{L}\p{N}-]+\.(?:com|net|org|io|co|app|dev|xyz|ru|cn|link|me|ly|gg|info|biz|top|site|online|shop|club|live|page|store|click)\b/iu;
export const looksLikeLink = (s: string) => LINK_LIKE.test(s);

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const OFFSET = /([+-])(\d{2}):?(\d{2})$/;

// Assistants often write "2027-01-09T19:00" and put the zone beside it. With a time zone that is unambiguous, so it's
// read as local time there; with an offset it's used as is. Returns the times ready for the normal slot checks, and the
// zone to show them in. Throws an Error with a message for the assistant.
export function readTimes(times: unknown, timezone: string | null, example: string): { slots: unknown[]; timezone: string } {
  if (!Array.isArray(times)) throw new Error(`"times" must be a list of 2 to 5 start times, e.g. ["${example}"].`);
  const slots = times.map((t, i) => {
    const m = typeof t === "string" ? t.trim().match(LOCAL) : null;
    if (!m) return typeof t === "string" ? t.trim() : t;
    if (!timezone) throw new Error(`times[${i}] (${t}) has no time zone. Add "timezone" (e.g. "America/New_York"), or an offset like "${example}".`);
    const [y, mo, d, h, min] = m.slice(1).map(Number);
    const wall = new Date(Date.UTC(y, mo - 1, d, h, min));
    if (wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== d || h > 23 || min > 59) throw new Error(`times[${i}] (${t}) is not a real date and time.`);
    return new Date(zoned(y, mo, d, h, min, timezone)).toISOString();
  });
  if (timezone) return { slots, timezone };
  // No zone given: show the times in the offset they were written in ("7:00 PM GMT-5"), or UTC if they differ.
  const offsets = new Set(slots.map((t) => (typeof t === "string" ? t.match(OFFSET)?.slice(1).join("") : undefined) ?? "Z"));
  const only = offsets.size === 1 ? [...offsets][0].match(/^([+-])(\d{2})00$/) : null;
  const hours = only ? Number(only[2]) : 0;
  return { slots, timezone: only && hours && hours <= 12 ? `Etc/GMT${only[1] === "+" ? "-" : "+"}${hours}` : "UTC" };
}

// "Claude-User/1.0 (...)" -> "Claude-User". Letters, digits and a few signs only: it is shown in stats.
export const clientName = (userAgent: string | null) => userAgent?.trim().match(/^[A-Za-z][A-Za-z0-9._-]{0,39}/)?.[0] ?? null;

// Per-IP limits treat an IPv6 /64 as one address: that is the smallest block one connection gets.
export const ipKey = (ip: string) => (ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip);
