// /at/<time>: reading and writing the time in the link. No imports, so tests can run it as it is.
//
// The link carries the sender's own clock and its distance from UTC (2026-12-25T2000-0800), so it can be read by eye, means one
// moment, and lets a chat preview say the time the sender meant. Nothing is stored.

const DAY = 86400000;
export type At = { at: number; offset: number }; // the moment, and minutes ahead of UTC

// "2026-12-25T2000-0800", with or without colons, "Z", or seconds since 1970. Null if it isn't a real time near enough to matter.
export function readAt(raw: string, now: number): At | null {
  let out: At | null = null;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):?(\d{2})(?:Z|([+-])(\d{2}):?(\d{2}))$/i);
  if (m) {
    const [y, mo, d, h, min] = m.slice(1, 6).map(Number), wall = new Date(Date.UTC(y, mo - 1, d, h, min));
    const offset = m[6] ? (m[6] === "-" ? -1 : 1) * (Number(m[7]) * 60 + Number(m[8])) : 0;
    if (h > 23 || min > 59 || Number(m[8] ?? 0) > 59 || Math.abs(offset) > 14 * 60 || wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== d) return null;
    out = { at: wall.getTime() - offset * 60000, offset };
  } else if (/^\d{10}$/.test(raw)) out = { at: Math.floor(Number(raw) / 60) * 60000, offset: 0 };
  return out && out.at > now - 400 * DAY && out.at < now + 5 * 365 * DAY ? out : null;
}

const two = (n: number) => String(n).padStart(2, "0");
export function atPath(t: At): string {
  const o = Math.abs(t.offset);
  return `/at/${new Date(t.at + t.offset * 60000).toISOString().slice(0, 16).replace(/:/g, "")}${t.offset ? `${t.offset < 0 ? "-" : "+"}${two(Math.floor(o / 60))}${two(o % 60)}` : "Z"}`;
}

// "Fri, Dec 25, 8:00 PM UTC-8": the sender's clock. The year is added when it isn't obvious.
export function setAs(t: At, now: number): string {
  const o = Math.abs(t.offset), zone = t.offset ? `UTC${t.offset < 0 ? "-" : "+"}${Math.floor(o / 60)}${o % 60 ? `:${two(o % 60)}` : ""}` : "UTC";
  return `${new Date(t.at + t.offset * 60000).toLocaleString("en-US", {
    timeZone: "UTC", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(Math.abs(t.at - now) > 300 * DAY ? { year: "numeric" as const } : {}),
  }).replace(/\u202f/g, " ")} ${zone}`;
}
