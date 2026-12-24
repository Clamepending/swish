// "board games fri 7pm, sat 2pm Berlin" -> the plan, the times and the time zone. Used where people write to us in their own
// words: the Fediverse account and the email address.
import { cityZone } from "./cities";
import { splitPlan, splitZone } from "./times";

const ZONES = Intl.supportedValuesOf("timeZone");
export function zoneNamed(text: string): string | null {
  const t = text.trim().replace(/^in\s+/i, "").replace(/\s+time$/i, "").replace(/[.!?]+$/, "");
  return /^utc$/i.test(t) ? "UTC" : cityZone(t, ZONES);
}

export type Ask = { what: string; times: string; zone: string | null; place: string | null }; // place: as typed, known or not
export function readAsk(text: string): Ask | null {
  const { rest: said, timezone } = splitZone(text.replace(/\s+/g, " ").trim().replace(/[.!?\s]+$/, "")), { what, times } = splitPlan(said);
  if (!times) return null;
  const tail = timezone ? null : times.match(/^(.*(?:\d|[ap]m|noon|midnight))[\s,(]+(?!(?:[ap]m|and|noon|midnight)\b)([\p{L}][\p{L} .'_-]*)\)?$/iu);
  return { what: what.slice(0, 120), times: tail ? tail[1] : times, zone: timezone ?? (tail ? zoneNamed(tail[2]) : null), place: tail ? tail[2].slice(0, 60) : null };
}
