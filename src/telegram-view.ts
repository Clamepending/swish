// What a poll looks like in a Telegram chat. No imports, so tests can run it as it is.

export type TelegramView = {
  title: string; status: string; organizer: { name: string } | null; guest_link?: string; best_slots: number[];
  slots: { index: number; start: string; local: string; available: string[]; count: number }[];
  guests: { name: string; response: string }[]; chosen: { index: number } | null; timezone: string;
};
export type Button = { text: string; callback_data?: string; url?: string; switch_inline_query?: string };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const short = (iso: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)).replace(/:00(?=\s?[AP]M)/, "");

export const header = (title: string) => `<b>${esc(title)}</b>\nTap every time you can make. Tap again to undo.\n`;
const some = (names: string[]) => names.slice(0, 8).map(esc).join(", ") + (names.length > 8 ? ` and ${names.length - 8} more` : "");

export function render(v: TelegramView, settling = false): { text: string; keyboard: Button[][] } {
  const who = esc(v.organizer?.name ?? "the organizer");
  if (v.status === "cancelled") return { text: `<b>${esc(v.title)}</b>\n${who} cancelled this.`, keyboard: [] };
  if (v.status === "confirmed" && v.chosen) {
    const s = v.slots[v.chosen.index];
    return { text: `<b>${esc(v.title)} is on</b>\n${esc(s.local)}\n\nGoing: ${some([v.organizer?.name ?? "", ...s.available].filter(Boolean))}`, keyboard: v.guest_link ? [[{ text: "Add to calendar", url: v.guest_link }]] : [] };
  }
  const best = new Set(v.best_slots), no = v.guests.filter((g) => g.response === "declined").map((g) => g.name);
  const text = header(v.title) + v.slots.map((s) => `\n${best.has(s.index) && s.count ? "<b>" : ""}${esc(s.local)}${best.has(s.index) && s.count ? "</b>" : ""}\n${s.count ? `${s.count}: ${some(s.available)}` : "no one yet"}\n`).join("") +
    (no.length ? `\nCan't make any: ${some(no)}\n` : "") + `\nAsked by ${who}, who settles it.`;
  const label = (s: TelegramView["slots"][number]) => short(s.start, v.timezone);
  if (settling) return { text, keyboard: [...v.slots.map((s) => [{ text: `Confirm ${label(s)} (${s.count})`, callback_data: `c:${s.index}` }]), [{ text: "Cancel the plan", callback_data: "k" }, { text: "Back", callback_data: "b" }]] };
  return { text, keyboard: [...v.slots.map((s) => [{ text: `${label(s)}${s.count ? ` · ${s.count}` : ""}`, callback_data: `t:${s.index}` }]),
    [{ text: "None of these", callback_data: "x" }, ...(v.guest_link ? [{ text: "Answer on the web", url: v.guest_link }] : [])], [{ text: "Settle it", callback_data: "s" }]] };
}
