// Telegram: type "@<bot> board games fri 7pm, sat 6pm" in any chat. The poll appears there, friends tap the times they can make
// on the message itself, and the organizer settles it with a tap. Nobody adds the bot, opens a page or makes an account.
//
// Telegram posts updates to POST /telegram/webhook with a secret header. Off (404) until TELEGRAM_BOT_TOKEN and
// TELEGRAM_WEBHOOK_SECRET are set. scripts/telegram-setup.mjs switches on what this needs, including inline feedback: that is
// how we learn a poll was really sent, so typing makes no plans.
//
// The plan is an ordinary group link made without an account, so its web page works too, and answers from both show in both.
import { looksLikeLink } from "./group-links";
import { typedName } from "./names";
import { esc, header, render, short, type Button, type TelegramView } from "./telegram-view";
import { parseTimes, splitPlan, splitZone } from "./times";

export const TELEGRAM_CLIENT = "telegram"; // as links made here are counted in stats

export { render, type TelegramView };

export type TelegramDeps = {
  token: string; secret: string; apiBase: string; now: number;
  timezoneOf: (user: string) => Promise<string | null>;
  setTimezone: (user: string, tz: string) => Promise<void>;
  forget: (user: string) => Promise<void>;
  claim: (message: string, user: string) => Promise<boolean>; // false if this message already has a plan
  make: (message: string, user: string, body: Record<string, unknown>) => Promise<void>;
  poll: (message: string) => Promise<{ planId: number | null; organizer: string } | null>;
  view: (planId: number) => Promise<TelegramView | null>; // null once it has expired
  mine: (planId: number, user: string) => Promise<number[] | "declined" | null>;
  answer: (planId: number, user: string, name: string, answer: number[] | "declined" | null) => Promise<void>; // null takes it back
  confirm: (planId: number, slot: number) => Promise<void>;
  cancel: (planId: number) => Promise<void>;
};

type User = { id: number; first_name?: string; username?: string; is_bot?: boolean };
type Update = {
  inline_query?: { id: string; from: User; query: string };
  chosen_inline_result?: { result_id: string; from: User; query: string; inline_message_id?: string };
  callback_query?: { id: string; from: User; data?: string; inline_message_id?: string; message?: { message_id: number; chat: { id: number } } };
  message?: { from?: User; text?: string; chat: { id: number; type: string } };
};

const EXAMPLE = "board games fri 7pm, sat 6pm";
const cap = (s: string) => s && s[0].toLocaleUpperCase() + s.slice(1);

// Offered when we don't know where the organizer is: picking one sends the poll and is remembered.
const PLACES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Sao_Paulo", "Europe/London", "Europe/Berlin", "Europe/Istanbul", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];
const place = (tz: string) => tz.split("/").at(-1)!.replace(/_/g, " ");
function zoneNamed(text: string): string | null {
  const t = text.trim().replace(/\s+/g, "_").toLowerCase();
  if (!/^[a-z_/+-]{3,40}[0-9]*$/.test(t)) return null;
  if (t === "utc") return "UTC";
  return Intl.supportedValuesOf("timeZone").find((z) => z.toLowerCase() === t || z.toLowerCase().endsWith("/" + t)) ?? (t.includes("/") ? validZone(text.trim()) : null);
}
function validZone(tz: string): string | null {
  try { return new Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions().timeZone; } catch { return null; }
}

// What someone typed after the bot's name -> a plan, or what to fix (shown above the box, so it has to be short).
type Draft = { what: string; slots: string[]; zone: string };
function draft(query: string, zone: string, now: number): Draft | string {
  const { rest } = splitZone(query.replace(/\s+/g, " ").trim());
  const { what, times } = splitPlan(rest);
  if (!times) return rest ? "Now add times, like fri 7pm, sat 6pm" : "Type a plan and times: dinner fri 7pm, sat 6pm";
  if (looksLikeLink(what)) return "No links in the plan, please";
  try { return { what: cap(what.slice(0, 120)) || "Hanging out", slots: parseTimes(times, zone, now), zone }; } catch (err) { return (err as Error).message; }
}

// ---------- talking to Telegram ----------

async function call(d: Pick<TelegramDeps, "token" | "apiBase">, method: string, body: unknown): Promise<void> {
  try {
    const r = await fetch(`${d.apiBase}/bot${d.token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (r.ok) return;
    const said = ((await r.json().catch(() => ({}))) as { description?: string }).description ?? "";
    if (!/not modified/i.test(said)) console.error(`telegram ${method}: ${r.status} ${said.slice(0, 200)}`); // never the address: it holds the token
  } catch (err) {
    console.error(`telegram ${method}: ${(err as Error).name}`);
  }
}
export const showPoll = (d: Pick<TelegramDeps, "token" | "apiBase">, message: string, m: { text: string; keyboard: Button[][] }) =>
  call(d, "editMessageText", { inline_message_id: message, text: m.text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: m.keyboard } });

// One call can be made by answering the webhook with it, which saves a round trip.
const now200 = (method: string, body: Record<string, unknown>) => Response.json({ method, ...body });
const nothing = () => new Response(null, { status: 200 });

export async function handleTelegram(req: Request, d: TelegramDeps): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  if (!(await same(req.headers.get("x-telegram-bot-api-secret-token") ?? "", d.secret))) return new Response("wrong secret", { status: 401 });
  const u = (await req.json().catch(() => null)) as Update | null;
  // Always 200 from here on: Telegram repeats an update that fails, and a repeated tap would undo itself.
  try {
    if (u?.inline_query) return await typing(u.inline_query, d);
    if (u?.chosen_inline_result) return await sent(u.chosen_inline_result, d);
    if (u?.callback_query) return await tapped(u.callback_query, d);
    if (u?.message?.chat.type === "private" && u.message.from && !u.message.from.is_bot) return await privateChat(u.message as Required<NonNullable<Update["message"]>>, d);
  } catch (err) {
    console.error("telegram update failed", err);
    if (u?.callback_query) return now200("answerCallbackQuery", { callback_query_id: u.callback_query.id, text: "Something went wrong. Try again in a minute.", show_alert: true });
  }
  return nothing();
}
async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))));
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

// Each keystroke. Shows what would be sent; stores nothing.
async function typing(q: NonNullable<Update["inline_query"]>, d: TelegramDeps): Promise<Response> {
  const typed = splitZone(q.query.replace(/\s+/g, " ").trim()).timezone;
  const answer = (results: unknown[], button?: string, start = "help") => now200("answerInlineQuery", { inline_query_id: q.id, results, cache_time: 0, is_personal: true, ...(button ? { button: { text: button.slice(0, 64), start_parameter: start } } : {}) });
  const saved = typed ? validZone(typed) : await d.timezoneOf(String(q.from.id));
  if (typed && !saved) return answer([], `I don't know the time zone ${typed}`, "tz");
  const first = draft(q.query, saved ?? "UTC", d.now);
  if (typeof first === "string") return answer([], first);
  const results = (saved ? [saved] : PLACES).flatMap((zone) => {
    const p = draft(q.query, zone, d.now); // "today 5pm" may already be over in some places
    if (typeof p === "string") return [];
    const times = p.slots.map((s) => short(s, zone));
    return [{ type: "article", id: `z:${zone}`, title: saved ? p.what : `${p.what}, in ${place(zone)} time`, description: times.join(" / "),
      input_message_content: { message_text: `${header(p.what)}\n${times.map((t) => `${esc(t)} (${esc(place(zone))} time)`).join("\n")}`, parse_mode: "HTML" },
      reply_markup: { inline_keyboard: [[{ text: "Getting the buttons ready…", callback_data: "w" }]] } }];
  });
  return answer(results, saved ? `Times are in ${place(saved)} time. Change` : "Where are you? Pick below, or tap for others", "tz");
}

// The poll was sent to a chat: now make the plan and put the real buttons on the message.
async function sent(c: NonNullable<Update["chosen_inline_result"]>, d: TelegramDeps): Promise<Response> {
  const message = c.inline_message_id, user = String(c.from.id), zone = validZone(c.result_id.replace(/^z:/, ""));
  if (!message || !zone || !(await d.claim(message, user))) return nothing();
  if (!(await d.timezoneOf(user))) await d.setTimezone(user, zone);
  const p = draft(c.query, zone, d.now);
  try {
    if (typeof p === "string") throw new Error(p);
    await d.make(message, user, { name: typedName([c.from.first_name, c.from.username], "The organizer"), what: p.what, times: p.slots, timezone: zone });
    const poll = await d.poll(message), v = poll?.planId ? await d.view(poll.planId) : null;
    if (v) await showPoll(d, message, render(v));
  } catch (err) {
    console.error("telegram poll not made", err);
    await showPoll(d, message, { text: `This poll couldn't be set up: ${esc((err as Error).message.slice(0, 300))}`, keyboard: [] });
  }
  return nothing();
}

async function tapped(c: NonNullable<Update["callback_query"]>, d: TelegramDeps): Promise<Response> {
  const user = String(c.from.id), data = c.data ?? "", message = c.inline_message_id;
  const tell = (text: string, alert = false) => now200("answerCallbackQuery", { callback_query_id: c.id, text: text.slice(0, 200), show_alert: alert });
  // The place buttons in the private chat.
  if (data.startsWith("z:") && c.message) {
    const zone = validZone(data.slice(2));
    if (!zone) return tell("That place isn't available.");
    await d.setTimezone(user, zone);
    await call(d, "editMessageText", { chat_id: c.message.chat.id, message_id: c.message.message_id, text: `Your times are now in ${place(zone)} time.`, reply_markup: { inline_keyboard: [[{ text: "Plan something in a chat", switch_inline_query: "" }]] } });
    return tell("Saved");
  }
  const poll = message ? await d.poll(message) : null;
  if (!message || !poll?.planId) return tell("Still getting ready. Try again in a second.", true);
  const v = await d.view(poll.planId);
  if (!v) return tell("This poll has expired.", true);
  const id = poll.planId, mine = user === poll.organizer, who = v.organizer?.name ?? "The organizer";
  const redraw = async (settling = false) => { const next = await d.view(id); if (next) await showPoll(d, message, render(next, settling)); };
  if (v.status !== "open") { await redraw(); return tell(v.status === "confirmed" ? "It's already settled." : "It was cancelled.", true); }

  try {
    const slot = v.slots[Number(data.match(/^[tc]:(\d)$/)?.[1] ?? NaN)];
    if (data.startsWith("t:") && slot) {
      if (mine) return tell("You asked, so you count as free for all of these. Tap Settle it to pick one.", true);
      const had = await d.mine(id, user), list = Array.isArray(had) ? had : [], on = !list.includes(slot.index);
      const next = on ? [...list, slot.index].sort() : list.filter((x) => x !== slot.index);
      await d.answer(id, user, typedName([c.from.first_name, c.from.username], "A friend"), next.length ? next : null);
      await redraw();
      return tell(`${on ? "You can make" : "Took back"} ${short(slot.start, v.timezone)}`);
    }
    if (data === "x") {
      if (mine) return tell("To call it off, tap Settle it, then Cancel the plan.", true);
      const undo = (await d.mine(id, user)) === "declined";
      await d.answer(id, user, typedName([c.from.first_name, c.from.username], "A friend"), undo ? null : "declined");
      await redraw();
      return tell(undo ? "Took that back" : `${who} will see you can't make these.`);
    }
    if (["s", "b", "k"].includes(data) || data.startsWith("c:")) {
      if (!mine) return tell(`Only ${who} can settle this.`, true);
      if (data === "k") await d.cancel(id);
      if (data.startsWith("c:") && slot) await d.confirm(id, slot.index);
      await redraw(data === "s");
      return tell(data === "k" ? "Cancelled" : data.startsWith("c:") ? "It's on" : data === "s" ? "Pick the time" : "");
    }
    await redraw(); // an old button: show the current ones
    return tell("");
  } catch (err) {
    if (typeof (err as { status?: unknown }).status !== "number") throw err;
    return tell((err as Error).message, true); // something the person can act on, such as "30 answers already"
  }
}

async function privateChat(m: { from: User; text: string; chat: { id: number } }, d: TelegramDeps): Promise<Response> {
  const user = String(m.from.id), text = (m.text ?? "").trim();
  const say = (t: string, keyboard: Button[][] = []) => now200("sendMessage", { chat_id: m.chat.id, text: t, link_preview_options: { is_disabled: true }, ...(keyboard.length ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
  const back: Button[][] = [[{ text: "Plan something in a chat", switch_inline_query: "" }]];
  if (/^\/(timezone|settings)\b|^\/start tz$/i.test(text)) {
    const rows: Button[][] = [];
    PLACES.forEach((z, i) => { if (i % 2 === 0) rows.push([]); rows.at(-1)!.push({ text: place(z), callback_data: `z:${z}` }); });
    return say("Where are you? Tap a place in your time zone, or send me a city, like Madrid.", rows);
  }
  if (/^\/forget\b/i.test(text)) { await d.forget(user); return say("Done. I've forgotten your time zone. Polls you made disappear when they expire."); }
  if (/^\/privacy\b/i.test(text)) return say("What's stored and who sees it: https://swish.vibe-research.net/privacy\n\nSend /forget to delete your time zone.");
  if (text && !text.startsWith("/")) {
    const zone = zoneNamed(text);
    if (zone) { await d.setTimezone(user, zone); return say(`Your times are now in ${place(zone)} time.`, back); }
  }
  return say(`I find a time with friends, right in your chat.\n\n1. Open the chat and type my name, then the plan and times: ${EXAMPLE}\n2. Tap the poll that pops up to send it.\n3. Everyone taps the times they can make. You tap Settle it.\n\nUp to 5 times. Send /timezone to change where you are.`,
    [[{ text: "Try it in a chat", switch_inline_query: EXAMPLE }]]);
}
