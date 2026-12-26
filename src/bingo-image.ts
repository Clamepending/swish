// The preview of a shared bingo card: the card itself, 1200 by 630. Drawn by src/draw.ts, which is passed in, so tests run it as it is.
import type { Painter } from "./draw";

// Behind, ink, a marked square, text on it. The same as COLOURS in src/bingo-js.ts.
export const CARD_COLOURS = { ink: ["#ffffff", "#111111", "#111111", "#ffffff"], pink: ["#ffe3ec", "#4a0d23", "#d6336c", "#ffffff"], green: ["#e3f4e6", "#0f3318", "#2b8a3e", "#ffffff"], blue: ["#e2eeff", "#0b2550", "#1c62d1", "#ffffff"] } as const;
export type CardColour = keyof typeof CARD_COLOURS;

export function cardDrawer({ canDraw, known, width, wrap, paint }: Painter) {
  // squares: 25, with the free one in the middle.
  const cardPng = (title: string, squares: { text: string; on: boolean }[], colour: CardColour): Promise<Uint8Array> => {
    const [back, ink, on, onText] = CARD_COLOURS[colour];
    return paint(1200, 630, [[back, ink], ["#ffffff", "#111111"], [on, onText]], ({ W, small, large, box, line }) => {
      const head = wrap(large, known(title), W - 60)[0] ?? "";
      line(large, head, Math.round((W - width(large, head)) / 2), 10, 0);
      const cw = 228, ch = 104, gap = 5, left = (W - 5 * cw - 4 * gap) / 2, top = 84;
      squares.forEach((s, i) => {
        const x = left + (i % 5) * (cw + gap), y = top + Math.floor(i / 5) * (ch + gap), ramp = s.on ? 2 : 1, f = i === 12 ? large : small, step = Math.round(f.size * 1.16);
        box(x, y, cw, ch, 15);
        box(x + 2, y + 2, cw - 4, ch - 4, ramp * 16);
        const lines = wrap(f, known(s.text), cw - 20).slice(0, Math.floor((ch - 8) / step));
        lines.forEach((l, j) => line(f, l, x + Math.round((cw - width(f, l)) / 2), y + Math.round((ch - lines.length * step) / 2) + j * step - Math.round((f.high - step) / 2), ramp));
      });
    });
  };
  return { canDraw, cardPng };
}
