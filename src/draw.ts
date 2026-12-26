// Draws PNG pictures in the Worker. No library: the letters are ready-made dots (src/bingo-font.ts), and every pixel is a number in a palette.
// The letters are passed in, so tests run it as it is.
import type { Font, Sheet } from "./bingo-font";

export type Letters = Sheet & { at: number[]; bytes: Uint8Array };
const through = async (data: Uint8Array, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
const open = async (sheet: Sheet): Promise<Letters> => {
  const at: number[] = [];
  let n = 0;
  for (const w of sheet.widths) { at.push(n); n += Math.max(w, 1) * sheet.high; }
  return { ...sheet, at, bytes: await through(Uint8Array.from(atob(sheet.dots), (c) => c.charCodeAt(0)), new DecompressionStream("deflate")) };
};
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12), v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
  v.setUint32(data.length + 8, (c ^ 0xffffffff) >>> 0);
  return out;
}
export type Canvas = { W: number; H: number; small: Letters; medium: Letters; large: Letters; box: (x: number, y: number, w: number, h: number, colour: number) => void; line: (f: Letters, s: string, x: number, y: number, ramp: number) => void };
export type Painter = ReturnType<typeof painter>;

export function painter(font: Font) {
  const index = new Map([...font.chars].map((c, i) => [c, i]));
  // Letters we don't have lose their accent; what's left (emoji, other alphabets) is dropped.
  const known = (s: string) => [...s.normalize("NFC")].map((c) => (index.has(c) ? c : c.normalize("NFD")[0])).filter((c) => index.has(c)).join("").replace(/ +/g, " ").trim();
  const canDraw = (s: string) => { const letters = [...s.normalize("NFC").replace(/\s/g, "")]; return letters.filter((c) => index.has(c) || index.has(c.normalize("NFD")[0])).length >= letters.length * 0.8; };

  let ready: Promise<Letters[]> | undefined;

  const width = (f: Letters, s: string) => [...s].reduce((n, c) => n + f.widths[index.get(c)!], 0);
  function wrap(f: Letters, text: string, max: number): string[] {
    const lines: string[] = [];
    for (let w of text.split(" ")) {
      const last = lines[lines.length - 1];
      if (last !== undefined && width(f, `${last} ${w}`) <= max) { lines[lines.length - 1] = `${last} ${w}`; continue; }
      while (width(f, w) > max) { let n = w.length - 1; while (n > 1 && width(f, w.slice(0, n)) > max) n--; lines.push(w.slice(0, n)); w = w.slice(n); }
      lines.push(w);
    }
    return lines;
  }

  // ramps: up to 16 pairs of colours, behind and ink. Ramp n is the 16 shades from one to the other: colour 16 * n is behind, 16 * n + 15 is ink.
  async function paint(W: number, H: number, ramps: (readonly [string, string])[], draw: (c: Canvas) => void): Promise<Uint8Array> {
    const [small, medium, large] = await (ready ??= Promise.all([font.small, font.medium, font.large].map(open)));
    const px = new Uint8Array((W + 1) * H); // each row starts with a 0: "not filtered"
    draw({
      W, H, small, medium, large,
      box: (x, y, w, h, c) => { for (let r = y; r < y + h; r++) px.fill(c, r * (W + 1) + 1 + x, r * (W + 1) + 1 + x + w); },
      line: (f, s, x, y, ramp) => {
        for (const ch of s) {
          const i = index.get(ch)!, w = Math.max(f.widths[i], 1);
          for (let r = 0, n = f.at[i]; r < f.high; r++) for (let c = 0; c < w; c++, n++) { const v = n & 1 ? f.bytes[n >> 1] & 15 : f.bytes[n >> 1] >> 4; if (v) px[(y + r) * (W + 1) + 1 + x + c] = ramp * 16 + v; }
          x += f.widths[i];
        }
      },
    });
    const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), plte = new Uint8Array(ramps.length * 48);
    ramps.map((p) => p.map(rgb)).forEach(([a, b], k) => { for (let v = 0; v < 16; v++) for (let c = 0; c < 3; c++) plte[(k * 16 + v) * 3 + c] = Math.round(a[c] + ((b[c] - a[c]) * v) / 15); });
    const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
    v.setUint32(0, W); v.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 3;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", await through(px, new CompressionStream("deflate"))), chunk("IEND", new Uint8Array())];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  return { canDraw, known, width, wrap, paint };
}
