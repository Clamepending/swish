// Draws the letters for the previews of shared bingo cards (src/bingo-image.ts) and leave pictures (src/leave-image.ts), and writes src/bingo-font.ts. Only needed to change the font or
// add letters. Needs playwright-core, a Chrome (CHROME=/path/to/chrome) and the Geist font (OFL) installed:
//   CHROME=... node scripts/bingo-font.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.env.PW ?? import.meta.url)("playwright-core");
const chars = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") + "\u2019\u2018\u201c\u201d\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f8\u00f9\u00fa\u00fb\u00fc\u00df\u00c0\u00c1\u00c4\u00c5\u00c7\u00c9\u00d3\u00d6\u00d8\u00dc\u00a3\u20ac\u00bf\u00a1\u0131\u0130\u011f\u011e\u015f\u015e";
const browser = await chromium.launch({ executablePath: process.env.CHROME }), page = await browser.newPage();
const draw = (size, weight) => page.evaluate(async ([chars, size, weight]) => {
  const font = `${weight} ${size}px Geist`; await document.fonts.load(font);
  const high = Math.ceil(size * 1.3), base = Math.round(size * 1), c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }), widths = [], out = [];
  c.width = size * 2; c.height = high;
  for (const ch of chars) {
    x.font = font; const w = Math.ceil(x.measureText(ch).width); widths.push(w);
    x.clearRect(0, 0, c.width, high); x.fillStyle = "#fff"; x.fillText(ch, 0, base);
    const d = x.getImageData(0, 0, Math.max(w, 1), high).data; for (let i = 3; i < d.length; i += 4) out.push(Math.round(d[i] / 17));
  }
  return { size, high, widths, out };
}, [chars, size, weight]);
const sheet = ({ size, high, widths, out }) => {
  const b = Buffer.alloc(Math.ceil(out.length / 2)); out.forEach((v, i) => { b[i >> 1] |= i % 2 ? v : v << 4; });
  return JSON.stringify({ size, high, widths, dots: deflateSync(b, { level: 9 }).toString("base64") });
};
writeFileSync(new URL("../src/bingo-font.ts", import.meta.url), `// Made by scripts/bingo-font.mjs from the Geist font (OFL). Every letter as rows of dots, 4 bits each, one letter after the other.
export type Sheet = { size: number; high: number; widths: number[]; dots: string };
export type Font = { chars: string; small: Sheet; medium: Sheet; large: Sheet };
export const FONT: Font = { chars: ${JSON.stringify(chars)}, small: ${sheet(await draw(23, 600))}, medium: ${sheet(await draw(30, 600))}, large: ${sheet(await draw(54, 700))} };
`);
await browser.close();
