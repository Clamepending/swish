// /play: the shared times, and what the badge and status.json say. No imports, so tests can run it as it is.

export type Game = { slug: string; name: string; url: string | null; about: string; minutes: number; daily?: number }; // daily: minutes after midnight UTC

const HOUR = 3600000, DAY = 24 * HOUR;
// The next four. Ours: every day at 03:00 UTC (evening in the Americas), and at 19:00 UTC on Saturday and Sunday (evening in
// Europe). A page someone made: every day at the time they chose.
export function playTimes(now: number, daily?: number): number[] {
  const out: number[] = [];
  for (let d = Math.floor(now / DAY) * DAY; out.length < 4; d += DAY) {
    const weekend = [0, 6].includes(new Date(d).getUTCDay());
    for (const m of daily !== undefined ? [daily] : weekend ? [180, 1140] : [180]) if (d + m * 60000 > now + HOUR / 2 && out.length < 4) out.push(d + m * 60000);
  }
  return out;
}

export type Count = { start: number; count: number };
export function playStatus(g: Game, times: Count[], now: number, page: string) {
  const peak = times.reduce((a, b) => (b.count > a.count ? b : a)); // the earliest, if several are level
  const left = peak.start - now, h = Math.round(left / HOUR), d = Math.round(left / DAY);
  const when = left < 90 * 60000 ? `in ${Math.max(1, Math.round(left / 60000))} min` : h < 36 ? `in ${h} hours` : `in ${d} days`;
  const message = peak.count ? `${peak.count} ${peak.count === 1 ? "player" : "players"} on ${when}` : "Plan the next session";
  const iso = (t: Count) => ({ start: new Date(t.start).toISOString(), count: t.count });
  // The last four are what shields.io's endpoint badge reads.
  return { game: g.name, page, next: iso(times[0]), peak: peak.count ? iso(peak) : null, times: times.map(iso), schemaVersion: 1, label: "who's on", message, color: peak.count ? "2e7d32" : "555555" };
}

// Only our own words and a number go in, never the game's name, so there is nothing to escape.
export function badgeSvg(s: { message: string; peak: unknown }): string {
  const text = `${s.message} \u00b7 ${s.peak ? "tap to join" : "tap when you'll be on"}`, w = Math.round(text.length * 6.9), full = w + 44;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${full}" height="32" viewBox="0 0 ${full} 32" role="img" aria-label="${text}"><title>${text}</title>` +
    `<rect width="${full}" height="32" rx="8" fill="#111"/><rect x=".5" y=".5" width="${full - 1}" height="31" rx="7.5" fill="none" stroke="#fff" stroke-opacity=".25"/>` +
    `<circle cx="18" cy="16" r="5" fill="${s.peak ? "#4ade80" : "#fff"}"/>` +
    `<text x="32" y="20.5" font-family="Verdana,DejaVu Sans,Arial,sans-serif" font-size="12" fill="#fff" textLength="${w}" lengthAdjust="spacingAndGlyphs">${text}</text></svg>\n`;
}
