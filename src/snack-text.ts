// Words for a team's snack schedule: the message for the group chat, and a line for each game in the calendar. No imports: tests run it as it is.

export type SnackSlot = { id: number; day: string; name: string | null; bringing: string | null };
type Slot = Omit<SnackSlot, "id">;
const say = (day: string) => new Date(day).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

export function snackText(title: string | null, slots: Slot[], today: string, link: string): string {
  const open = [...new Set(slots.filter((s) => !s.name && s.day >= today).map((s) => s.day))].sort(), start = title ? `${title} snack schedule.` : "Snack schedule.";
  if (!open.length) return `${start} See who has which date, and swap if you can't make yours: ${link}`;
  const list = open.length > 3 ? `${open.slice(0, 2).map(say).join(", ")} and ${open.length - 2} more dates` : open.length > 1 ? `${open.slice(0, -1).map(say).join(", ")} and ${say(open[open.length - 1])}` : say(open[0]);
  return `${start} We still need someone for ${list}. Tap a date to take it: ${link}`;
}
export function snackDays(slots: SnackSlot[]): { day: string; summary: string }[] {
  return [...new Set(slots.map((s) => s.day))].sort().map((day) => {
    const who = slots.filter((s) => s.day === day && s.name).map((s) => s.name + (s.bringing ? ` (${s.bringing})` : ""));
    return { day, summary: `Snacks: ${who.join(", ") || "nobody yet"}` };
  });
}
