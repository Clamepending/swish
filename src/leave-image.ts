// Your 2027 leave as a picture (/time-off/uk.png): a tall one to post, with 12 months and the days to book, and a wide one for link previews.
// Drawn by src/draw.ts, which is passed in, so tests run it as it is.
import type { Painter } from "./draw";
import type { Country, Planned } from "./holidays";
import type { PictureWords } from "./leave-words";

type Plan = { breaks: Planned[]; free: Planned[]; used: number[]; off: number };
export const YEAR_COLOURS = { plain: "#ffffff", take: "#e8590c", off: "#ffe0c7", holiday: "#1c4f9c" };
const INK = "#1a1a1a", RAMPS = [[YEAR_COLOURS.plain, INK], [YEAR_COLOURS.take, "#ffffff"], [YEAR_COLOURS.off, INK], [YEAR_COLOURS.holiday, "#ffffff"], ["#ffffff", "#6b6b6b"]] as [string, string][];
const [PLAIN, TAKE, OFF, HOLIDAY, GREY] = [0, 1, 2, 3, 4], ADDRESS = "swish.vibe-research.net/leave";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CW = 46, CH = 36, LEFT = 35, TOP = 158, ACROSS = 344, DOWN = 288, HEAD = 70; // a day, the first month, from one month to the next, above its days

const days = (n: number) => (n === 1 ? "1 day" : `${n} days`), md = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)} ${Number(d.slice(8))}`;
const range = (a: string, b: string) => (a === b ? md(a) : `${md(a)} to ${a.slice(0, 7) === b.slice(0, 7) ? Number(b.slice(8)) : md(b)}`);
// ["2027-11-08", "2027-11-09", "2027-11-12"] -> "Nov 8 to 9 and 12"
function book(dates: string[]): string {
  const runs: [string, string][] = [];
  for (const d of dates) { const run = runs.at(-1); if (run && Date.parse(d) - Date.parse(run[1]) === 864e5) run[1] = d; else runs.push([d, d]); }
  return runs.map(([a, b], i) => { const t = range(a, b); return i && runs[0][1].slice(0, 7) === a.slice(0, 7) ? t.slice(4) : t; }).join(" and ");
}
const cellOf = (c: Country, date: string): [number, number] => {
  const m = Number(date.slice(5, 7)) - 1, d = Number(date.slice(8)), first = (new Date(Date.UTC(2027, m, 1)).getUTCDay() + (c.sunday ? 0 : 6)) % 7, n = first + d - 1;
  return [LEFT + (m % 3) * ACROSS + (n % 7) * CW, TOP + Math.floor(m / 3) * DOWN + HEAD + Math.floor(n / 7) * CH];
};
// Every day off around a public holiday: in the breaks, and in the long weekends that take no leave. It's how others count, so it compares.
export const totalOff = (p: Pick<Plan, "free" | "off">) => p.free.reduce((n, b) => n + b.days, p.off);
const WORD: Record<string, string> = { us: "PTO", canada: "vacation" };
// In India a day of leave is "a leave".
export const planTitle = (c: Country, p: Plan) => `${c.slug === "india" ? (p.used[0] === 1 ? "1 leave" : `${p.used[0]} leaves`) : `${days(p.used[0])} of ${WORD[c.slug] ?? "leave"}`}, ${totalOff(p)} days off`;

export function yearDrawer({ width, wrap, paint }: Painter) {
  // t: the words in another language.
  const tall = (c: Country, plan: Plan, t?: PictureWords): Promise<Uint8Array> => paint(1080, 1440, RAMPS, ({ W, small, medium, large, box, line }) => {
    const middle = (f: typeof small, s: string, y: number, ramp: number) => line(f, s, Math.round((W - width(f, s)) / 2), y, ramp);
    middle(large, t?.title(plan.used[0], totalOff(plan)) ?? planTitle(c, plan), 12, PLAIN);
    middle(medium, t?.place ?? `${c.short}, 2027`, 86, GREY);
    const take = new Set(plan.breaks.flatMap((b) => b.take[0])), holiday = new Set(c.days.map((d) => d.date));
    (t?.months ?? MONTHS).forEach((name, m) => {
      const x = LEFT + (m % 3) * ACROSS, y = TOP + Math.floor(m / 3) * DOWN;
      line(medium, name, x + 4, y, PLAIN);
      [..."MTWTFSS"].forEach((_, i) => { const l = (t?.letters ?? (c.sunday ? "SMTWTFS" : "MTWTFSS"))[i]; line(small, l, x + i * CW + Math.round((CW - width(small, l)) / 2), y + 38, GREY); });
      for (let d = 1; d <= new Date(Date.UTC(2027, m + 1, 0)).getUTCDate(); d++) {
        const date = `2027-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, [cx, cy] = cellOf(c, date);
        const ramp = take.has(date) ? TAKE : holiday.has(date) ? HOLIDAY : [...plan.breaks, ...plan.free].some((b) => b.start <= date && date <= b.end) ? OFF : PLAIN;
        if (ramp !== PLAIN) box(cx, cy, CW, CH, ramp * 16);
        line(medium, String(d), cx + Math.round((CW - width(medium, String(d))) / 2), cy - 2, ramp);
      }
    });
    const legend: [number, string][] = [[TAKE, t?.book ?? "Book these"], [HOLIDAY, t?.holiday ?? "Public holiday"], [OFF, t?.off ?? "Also off"]], wide = legend.map(([, w]) => 38 + width(medium, w));
    let x = Math.round((W - wide.reduce((a, b) => a + b, 0) - 2 * 44) / 2);
    legend.forEach(([ramp, w], i) => { box(x, 1329, 26, 26, ramp * 16); line(medium, w, x + 38, 1322, PLAIN); x += wide[i] + 44; });
    middle(medium, t?.make ?? `Make yours: ${ADDRESS}`, 1380, GREY);
  });

  const wide = (c: Country, plan: Plan, t?: PictureWords): Promise<Uint8Array> => paint(1200, 630, RAMPS, ({ W, H, medium, large, box, line }) => {
    line(large, t?.title(plan.used[0], totalOff(plan)) ?? planTitle(c, plan), 50, 22, PLAIN);
    line(medium, t?.place ?? `${c.short}, 2027`, 50, 98, GREY);
    const rows = plan.breaks.slice(0, plan.breaks.length > 7 ? 6 : 7);
    rows.forEach((b, i) => {
      const y = 152 + i * 56, dates = t?.ask(t.list(b.take[0])) ?? `Book ${book(b.take[0])}`;
      box(50, y, W - 100, 50, OFF * 16);
      box(50, y, 10, 50, TAKE * 16);
      line(medium, (t?.range ?? range)(b.start, b.end), 78, y + 5, OFF);
      line(medium, t?.daysOff(b.days) ?? days(b.days) + " off", t ? 530 : 390, y + 5, OFF);
      line(medium, width(medium, dates) <= (t ? 450 : 480) ? dates : t?.askDays(b.take[0].length) ?? `Book ${days(b.take[0].length)}`, t ? 685 : 640, y + 5, OFF);
    });
    const more = plan.breaks.length - rows.length, free = plan.free.length;
    const rest = [more ? `${more} more` : "", free ? `${free === 1 ? "a long weekend" : `${free} long weekends`} you have anyway` : ""].filter(Boolean).join(", and ");
    if (rest) line(medium, t?.rest(more, free) ?? `And ${rest}`, 78, 152 + rows.length * 56, GREY);
    const address = t?.address ?? ADDRESS;
    line(medium, address, W - 50 - width(medium, address), H - 50, GREY);
  });
  // The top left dot of a day in the tall picture.
  return { tall, wide, dayAt: (c: Country, date: string) => cellOf(c, date).map((n) => n + 1) as [number, number] };
}
