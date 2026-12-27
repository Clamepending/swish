// The live map on /midnight: land as 144 by 56 dots, 2.5 degrees each, from 82.5 north and 180 west. A letter says which hours from UTC a dot
// keeps on January 1, 2027, "." is sea, and a number repeats what follows it. Land: Natural Earth. Zones: tz-lookup (CC0) with IANA 2026f, so
// Cuba, Morocco and western Canada are as they are this winter. All of China is on Beijing time. No imports: tests run it as it is.
const HOURS = [14, 13, 12, 11, 10.5, 10, 9.5, 9, 8, 7, 6.5, 6, 5.75, 5.5, 5, 4.5, 4, 3.5, 3, 2, 1, 0, -1, -2, -3, -3.5, -4, -5, -6, -7, -8, -9, -10, -11];
const DOTS = "34.4c9b20X24.S2.2S13.2J63.2d.5c4b.b21X11.6U28.4J53.5c4d7cb4.3a16X2V13.U16.4S10.8J10.3H36.6c.d.dc.5cb9.15X29.3S4.O3.12J4H.2H5.H22.h5f7.8c7d3c7b4.15X16.4UT7.4S2.6O12J9H5F6D9.2C13fd7c13dc10b17XW6U3V7UT2U2.6S3.S2.6O12J9H3F8D3.3C.C.3C11f3d7c6d6c10b12X8VW3V10U2T2.4S60.10f4d9c3d6c2b3.3b5.5X7.3V9.6U3T12S10O9J13H2F7D7C5.11f6d13c6.3b8.3X19.5U.4T10S12O8J2I12H3F4D.2D4C9.5f4.f7d8c3b6.6b27.6U.2T10S9O12J5I6H4F.F.2D.2C14.2f9.f5d8c3b2cb3.6ba21.2V4.4U.3T10SQ7OL9J8I6H3F6.3C27.4d7c8b.5b5a18.4V2.7U10S2Q10O8J7I7H4F5.2C29.4d7c15b2aZ18.V.3V8U5T3S3Q12O7J5I4H3I2H4FD4.D30.3ded6c14b2.3Z19.11U7T3S16O3J6IH7IH4FD36.4e6d4c9b3a23.9U7T4SQ13O4IJ15I3F38.3e7d5c9b22.13U3T3.4S.12O21I2F.2H36.4e6d5c7b24.V4U2.U.4U2T6S3Q.7O4L19IH4.H37.4e6d5c5b19.W6.V3U6.U.2T8SRQ.9O18I2.2H4.H38.3e5d7c4b27.2U.5U6.7S6R2O3PO19I.2H.4H39.2e5d7c3b28.2V6U9.4S6R4P3ON16I4.3H42.e4d8c2b28.3V5U10T5S6R2P3O2N17I49.e2d5c.c3.b27.2V7U10T6S5R4O3N2M15I50.2d4c6.b26.3V7U10T6S.4R3O6NM3N2K8I51.d.d3c32.6V6U10T6S3Q3.8NL2NK8I.I31.g21.3c3.c3.2a23.7V8U7T8SQ4.8N.3K3J2I36.g20.6cb5.2b21.9V8U5T.6SQ6.5N3.2K4JI4.I55.6c27.9V8U5TS.4SQ7.4N5.2K4J4.I58.4c23.W2.7V9U6T5S10.2N7.K4J4.I8.F51.2c3.2ba20.8V8U5T7S9.2N7.K.3J5.I60.c4b5a18.7V9U4T6S10.3N6.J2.J6.2I62.4b5aY16.6V10U3T6S12.N7.J5.2I.I63.4b4a3Y23.6U5T5S19.2J2I3.2I34.A30.4b5a3Y24.5U3T6S21.2JI.3JI.I2.H17.C41.5b5a5Y21.7U2T5S23.2J2.3J2I3.2H.H55.5b6a7Y19.4U4T4S25.2J.2J3I4.3H2F53.5b5a9Y19.3U4T4S26.3J10.H3F.F51.5b4a9Y19.4U4T3S28.2J3.IH4.H4F53.4b7a5Y20.4U5T2S36.2G21.Bh36.3b8a5Y20.4U8T2.S30.I.3G.2F56.2b7a6Y19.T4U7T2.2S29.3I3G.3F25.g31.7a5Y21.3TU6T2.3S28.4I4G3F12.C.B42.Y2a2Y2a5Y21.9T3.3S3.Q22.6I4G4F56.11Y23.8T3.2S26.7I4G5F54.10Y25.8T31.7I4G5F54.10Y25.7T33.6I4E3D3F53.9Y27.5T34.6I4E5D54.8Y28.4T35.4I4.2E5D54.6Y78.E4D9.B44.7Y79.E2D11.B43.5Y83.D10.2B43.4Y84.D8.2B45.3Y94.B46.4Y140.3Y142.3Y242.";
export const MAP_WIDE = 144, MAP_HIGH = 56;

// Hours from UTC for each dot, row by row from the top left. null is sea.
export function mapHours(): (number | null)[] {
  return [...DOTS.matchAll(/(\d*)([A-Za-z.])/g)].flatMap(([, n, c]) => Array<number | null>(Number(n || 1)).fill(c === "." ? null : HOURS[c < "a" ? c.charCodeAt(0) - 65 : c.charCodeAt(0) - 71]));
}

// For the page script (no backticks). mapWords needs left() from ANSWER_JS; W is worldOf(year).
export const MAP_JS = `function mapWords(now, W, year) {
  const and = (l) => l.map((p) => p.name).join(" and "), next = W.filter((p) => p.at > now), last = W.filter((p) => p.at <= now), same = (l, at) => l.filter((p) => p.at === at);
  if (!next.length) return "Everyone's in " + year + ".";
  const soon = same(next, next[0].at);
  if (!last.length) return "Nowhere is in " + year + " yet. " + and(soon) + " is first, in " + left(next[0].at - now) + ".";
  const just = same(last, last[last.length - 1].at);
  return and(just) + (just.length === 1 ? " is" : " are") + " in " + year + ". Next: " + and(soon) + ", in " + left(next[0].at - now) + ".";
}
function drawMap(canvas, dots, wide, start, now) {
  const css = getComputedStyle(document.documentElement), lit = css.getPropertyValue("--text"), dim = css.getPropertyValue("--muted"), g = canvas.getContext("2d"), size = canvas.width / wide;
  g.clearRect(0, 0, canvas.width, canvas.height);
  dots.forEach((h, i) => { if (h === null) return; const there = start - h * 3600000 <= now; g.fillStyle = there ? lit : dim; g.globalAlpha = there ? 1 : 0.4; g.beginPath(); g.arc((i % wide + 0.5) * size, (Math.floor(i / wide) + 0.5) * size, size * 0.42, 0, 7); g.fill(); });
}`;
// The same dots for the page, decoded there: 2 KB instead of 30.
export const MAP_DATA_JS = `const DOTS = [], HOURS = ${JSON.stringify(HOURS)};
"${DOTS}".replace(/(\\d*)([A-Za-z.])/g, (all, n, c) => { for (let i = Number(n || 1); i; i--) DOTS.push(c === "." ? null : HOURS[c < "a" ? c.charCodeAt(0) - 65 : c.charCodeAt(0) - 71]); });`;
