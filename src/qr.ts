// QR codes, for the terminal (src/terminal.ts) and the printed notice (src/notice.ts). Only what those need: version 6, bytes. Level L holds
// 134 characters. Level M holds 106 and still reads with about 15% of it covered or worn. Longer text gets null.
const SIZE = 41;
const LEVELS = { L: { DATA: 68, ECC: 18, BLOCKS: 2, MAX: 134, bits: 1 }, M: { DATA: 27, ECC: 16, BLOCKS: 4, MAX: 106, bits: 0 } };

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const mul = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function errorCorrection(data: number[], ECC: number): number[] {
  let gen = [1];
  for (let i = 0; i < ECC; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    gen = next;
  }
  const rem = [...data, ...new Array(ECC).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) gen.forEach((c, j) => { rem[i + j] ^= mul(c, f); }); }
  return rem.slice(data.length);
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => r * c % 2 + r * c % 3 === 0,
  (r, c) => (r * c % 2 + r * c % 3) % 2 === 0, (r, c) => ((r + c) % 2 + r * c % 3) % 2 === 0,
];

// true = dark
export function qrMatrix(text: string, level: keyof typeof LEVELS = "L"): boolean[][] | null {
  const { DATA, ECC, BLOCKS, MAX, bits: levelBits } = LEVELS[level];
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > MAX) return null;
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("") + "0000";
  bits = bits.slice(0, DATA * BLOCKS * 8);
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const words = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; words.length < DATA * BLOCKS; i++) words.push(i % 2 ? 0x11 : 0xec);
  const data = Array.from({ length: BLOCKS }, (_, i) => words.slice(i * DATA, (i + 1) * DATA)), ecc = data.map((d) => errorCorrection(d, ECC));
  const stream: number[] = [];
  for (let i = 0; i < DATA; i++) for (const d of data) stream.push(d[i]);
  for (let i = 0; i < ECC; i++) for (const e of ecc) stream.push(e[i]);

  const m: (boolean | null)[][] = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const square = (r0: number, c0: number, half: number, dark: (d: number) => boolean) => {
    for (let r = -half; r <= half; r++) for (let c = -half; c <= half; c++) {
      if (m[r0 + r]?.[c0 + c] !== undefined) m[r0 + r][c0 + c] = dark(Math.max(Math.abs(r), Math.abs(c)));
    }
  };
  for (const [r, c] of [[3, 3], [3, SIZE - 4], [SIZE - 4, 3]]) square(r, c, 4, (d) => d !== 2 && d !== 4);
  square(34, 34, 2, (d) => d !== 1);
  for (let i = 8; i < SIZE - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;
  // The 15 format bits, twice; reserved now, written once the mask is chosen.
  const format: [number, number][][] = [[], []];
  for (let i = 0; i < 15; i++) {
    format[0].push(i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i]);
    format[1].push(i < 8 ? [8, SIZE - 1 - i] : [SIZE - 15 + i, 8]);
  }
  for (const [r, c] of format.flat()) m[r][c] = false;
  m[SIZE - 8][8] = true;

  const free: [number, number][] = [];
  for (let right = SIZE - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let k = 0; k < SIZE; k++) for (const c of [right, right - 1]) { const r = up ? SIZE - 1 - k : k; if (m[r][c] === null) free.push([r, c]); }
  }
  let best: boolean[][] | null = null, least = Infinity;
  MASKS.forEach((mask, id) => {
    const q = m.map((row) => row.map(Boolean));
    free.forEach(([r, c], i) => { q[r][c] = ((stream[i >> 3] ?? 0) >> (7 - (i & 7)) & 1) === 1 !== mask(r, c); });
    let rem = (levelBits << 3 | id) << 10;
    for (let i = 14; i >= 10; i--) if (rem >> i & 1) rem ^= 0x537 << (i - 10);
    const fmt = ((levelBits << 3 | id) << 10 | rem) ^ 0x5412;
    for (const copy of format) copy.forEach(([r, c], i) => { q[r][c] = (fmt >> i & 1) === 1; });
    // Prefer the mask with the fewest long runs and solid blocks, which scanners find hardest.
    let bad = 0;
    for (let a = 0; a < SIZE; a++) for (const at of [(b: number) => q[a][b], (b: number) => q[b][a]]) {
      for (let b = 1, run = 1; b < SIZE; b++) { run = at(b) === at(b - 1) ? run + 1 : 1; if (run === 5) bad += 3; else if (run > 5) bad++; }
    }
    for (let r = 1; r < SIZE; r++) for (let c = 1; c < SIZE; c++) if (q[r][c] === q[r - 1][c] && q[r][c] === q[r][c - 1] && q[r][c] === q[r - 1][c - 1]) bad += 3;
    if (bad < least) { least = bad; best = q; }
  });
  return best;
}

// Two rows of the code per line of text, light on dark with the colours set, so it scans on any terminal theme.
export function qrText(text: string): string | null {
  const q = qrMatrix(text);
  if (!q) return null;
  const light = (r: number, c: number) => !q[r]?.[c];
  const lines: string[] = [];
  for (let r = -2; r < SIZE + 2; r += 2) {
    let line = "";
    for (let c = -2; c < SIZE + 2; c++) line += light(r, c) ? (light(r + 1, c) ? "█" : "▀") : light(r + 1, c) ? "▄" : " ";
    lines.push(`\x1b[97;40m${line}\x1b[0m`);
  }
  return lines.join("\n");
}
