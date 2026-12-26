// One page of 2027 to print (/calendar-2027/uk.pdf): twelve months with the public holidays and, if asked, the best days of leave. A sheet is
// a list of shapes; toPdf and toSvg write the same list, so the picture on the page is what the printer gives.
// Only types are imported: tests run this file as it is.
import type { Country, Planned } from "./holidays";

type Kind = "" | "take" | "holiday" | "off";
export type Box = { x: number; y: number; w: number; h: number; fill?: string; date?: string; kind?: Kind; text?: undefined };
export type Words = { x: number; y: number; text: string; size: number; bold?: boolean; fill: string; centre?: boolean; list?: boolean }; // y is the line the letters stand on
export type Sheet = { width: number; height: number; shapes: (Box | Words)[]; link: { x: number; y: number; w: number; h: number; url: string } };

export const PAPERS = { a4: [595.28, 841.89], letter: [612, 792] } as const;
export type Paper = keyof typeof PAPERS;
const FILL: Record<Exclude<Kind, "">, string> = { take: "#e8590c", holiday: "#1c4f9c", off: "#ffe0c7" }, INK = "#1a1a1a", GREY = "#5f5f5f", WHITE = "#ffffff";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// How wide Helvetica's letters are, from the space to "~", in thousandths of the size. Every PDF reader has the font, so none is sent along.
const W = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
// The bold ones are up to a tenth wider.
export const widthOf = (s: string, size: number, bold = false) => [...s].reduce((n, c) => n + (W[c.charCodeAt(0) - 32] ?? 556), 0) * size / 1000 * (bold ? 1.08 : 1);

export function sheet(o: { country: Country; paper: Paper; plan: { breaks: Planned[]; free: Planned[] } | null; title?: string; qr: boolean[][]; link: string }): Sheet {
  const [width, height] = PAPERS[o.paper], M = 36, GAP = 18, col = (width - 2 * M - 2 * GAP) / 3, step = col + GAP, shapes: Sheet["shapes"] = [];
  const say = (x: number, y: number, text: string, size: number, more: Partial<Words> = {}) => shapes.push({ x, y, text, size, fill: INK, ...more });
  const holidays = new Set(o.country.days.map((d) => d.date)), take = new Set(o.plan?.breaks.flatMap((b) => b.take[0])), off = o.plan ? [...o.plan.breaks, ...o.plan.free] : [];
  const kindOf = (d: string): Kind => (take.has(d) ? "take" : holidays.has(d) ? "holiday" : off.some((b) => b.start <= d && d <= b.end) ? "off" : "");

  say(M, 70, "2027", 40, { bold: true });
  say(M + widthOf("2027", 40, true) + 10, 70, o.country.short, 22, { bold: true });
  if (o.title) say(M, 90, o.title, 13, { bold: true });
  // What the colours mean, from the right.
  let x = width - M;
  for (const [kind, text] of (o.plan ? [["off", "Also off"], ["holiday", "Public holiday"], ["take", "Book these"]] : [["holiday", "Public holiday"]]) as [Exclude<Kind, "">, string][]) {
    x -= widthOf(text, 9); say(x, 90, text, 9); x -= 14; shapes.push({ x, y: 82, w: 10, h: 10, fill: FILL[kind] }); x -= 12;
  }

  const TOP = 106, FOOT = height - M - 130, pitch = (FOOT - TOP) / 4, row = (pitch - 36) / 6, cell = col / 7;
  MONTHS.forEach((name, m) => {
    const left = M + (m % 3) * step, top = TOP + Math.floor(m / 3) * pitch, first = (new Date(Date.UTC(2027, m, 1)).getUTCDay() + (o.country.sunday ? 0 : 6)) % 7, last = new Date(Date.UTC(2027, m + 1, 0)).getUTCDate();
    say(left + 3, top + 11, name, 12, { bold: true });
    [..."MTWTFSS"].forEach((_, i) => say(left + (i + 0.5) * cell, top + 24, (o.country.sunday ? "SMTWTFS" : "MTWTFSS")[i], 8, { centre: true, fill: GREY }));
    for (let d = 1; d <= last; d++) {
      const n = first + d - 1, at = { x: left + (n % 7) * cell, y: top + 28 + Math.floor(n / 7) * row }, date = `2027-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, kind = kindOf(date);
      shapes.push({ ...at, w: cell, h: row, date, kind, ...(kind ? { fill: FILL[kind] } : {}) });
      say(at.x + cell / 2, at.y + row / 2 + 3.7, String(d), 10.5, { centre: true, bold: !!kind, fill: kind === "take" || kind === "holiday" ? WHITE : INK });
    }
  });

  // The holidays by name in two columns, and what to do next in the third.
  const half = Math.max(6, Math.ceil(o.country.days.length / 2)), room = step - 34 - 8;
  o.country.days.forEach((d, i) => {
    const at = M + Math.floor(i / half) * step, y = FOOT + 10 + (i % half) * 13, name = d.name.replace(/, moved from \w+$/, "") + (d.note ? "*" : ""), size = Math.min(8.5, 8.5 * room / widthOf(name, 8.5));
    say(at + 3, y, `${MONTHS[+d.date.slice(5, 7) - 1].slice(0, 3)} ${+d.date.slice(8)}`, 8.5, { fill: GREY });
    say(at + 34, y, name, size, { list: true });
  });
  if (o.country.days.some((d) => d.note)) say(M + 3, FOOT + 10 + half * 13 + 1, "* Not in every region, or some people work.", 7.5, { fill: GREY });
  const third = M + 2 * step, unit = 82 / o.qr.length;
  o.qr.forEach((r, y) => { for (let a = 0; a < r.length; a++) if (r[a]) { let b = a; while (r[b + 1]) b++; shapes.push({ x: third + 3 + a * unit, y: FOOT + 2 + y * unit, w: (b - a + 1) * unit, h: unit, fill: "#000000" }); a = b; } });
  (o.plan ? ["Which days", "would you", "book? Get", "yours free."] : ["Which days of", "leave give you", "the most time", "off? Scan me."]).forEach((t, i) => say(third + 95, FOOT + 14 + i * 13, t, 9.5, { bold: true }));
  say(third + 3, FOOT + 99, "swish.vibe-research.net/calendar-2027", 8.5);
  return { width, height, shapes, link: { x: third, y: FOOT, w: col, h: 104, url: o.link } };
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toSvg(s: Sheet, title: string): string {
  const body = s.shapes.map((x) => (x.text === undefined ? (x.fill ? `<path fill="${x.fill}" d="M${n(x.x)} ${n(x.y)}h${n(x.w)}v${n(x.h)}h-${n(x.w)}z"/>` : "")
    : `<text x="${n(x.x)}" y="${n(x.y)}" font-size="${n(x.size)}" fill="${x.fill}"${x.bold ? ' font-weight="700"' : ""}${x.centre ? ' text-anchor="middle"' : ""}>${xml(x.text)}</text>`)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.width} ${s.height}" width="${s.width}" height="${s.height}" font-family="Helvetica, Arial, 'Liberation Sans', sans-serif"><title>${xml(title)}</title><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`;
}

// A PDF is numbered objects, then a table of where each one starts. One byte per letter (Latin-1), so string positions are file positions.
export function toPdf(s: Sheet, title: string): Uint8Array {
  const esc = (t: string) => t.replace(/[\\()]/g, "\\$&"), up = (y: number) => n(s.height - y), rgb = (hex: string) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
  const ops = s.shapes.flatMap((x) => (x.text === undefined ? (x.fill ? [`${rgb(x.fill)} rg ${n(x.x)} ${up(x.y + x.h)} ${n(x.w)} ${n(x.h)} re f`] : [])
    : [`BT /${x.bold ? "B" : "R"} ${n(x.size)} Tf ${rgb(x.fill)} rg ${n(x.centre ? x.x - widthOf(x.text, x.size, false) / 2 : x.x)} ${up(x.y)} Td (${esc(x.text)}) Tj ET`])).join("\n");
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`, l = s.link;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${s.width} ${s.height}] /Contents 4 0 R /Annots [7 0 R] /Resources << /Font << /R 5 0 R /B 6 0 R >> >> >>`,
    `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`,
    font("Helvetica"), font("Helvetica-Bold"),
    `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${n(l.x)} ${up(l.y + l.h)} ${n(l.x + l.w)} ${up(l.y)}] /A << /S /URI /URI (${esc(l.url)}) >> >>`,
    `<< /Title (${esc(title)}) /Creator (Swish) >>`,
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const from = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return from; }), table = out.length;
  out += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${at.length + 1} /Root 1 0 R /Info 8 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
