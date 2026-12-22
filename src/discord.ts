// Discord app: "/swish when what:<plan> times:<fri 7pm, sat 2pm> timezone:<America/New_York>" posts a Swish group
// link in the channel. Everyone taps the times that work on the web (no account), anyone can check the tally with
// the "See answers" button (only they see it), and the organizer confirms from there, which posts "it's on" with
// the calendar link. Discord sends interactions over HTTP (no bot connection): POST /discord/interactions, signed
// with Ed25519 by Discord and verified here with the app's public key (DISCORD_PUBLIC_KEY). Unset, the route is off.
//
// Each Discord user gets a Swish account the first time they organize (ref "discord"), remembered with their time
// zone in discord_users. Nothing is ever posted except as the reply to a command or button someone used.

export type DiscordPlanView = {
  id: number;
  title: string;
  status: string;
  location: string | null;
  organizer: { handle: string; name: string } | null;
  slots: { index: number; start: string; local: string; available: string[]; count: number }[];
  best_slots: number[];
  chosen: { index: number; start: string; available: string[] } | null;
  guests: { name: string; response: string }[];
  members: { name: string; response: string }[];
  guest_link?: string;
  announce_text?: string;
};

export type DiscordDeps = {
  db: D1Database;
  publicKey: string; // hex, from the Discord developer portal
  rateLimit: (bucket: string, limit: readonly [number, number], what: string) => Promise<void>;
  createAgent: (name: string, discordId: string) => Promise<{ id: number }>;
  checkTimezone: (tz: string) => string; // throws an Error with a user-facing message
  createPlan: (agentId: number, body: Record<string, unknown>) => Promise<DiscordPlanView>;
  getPlan: (agentId: number, planId: number) => Promise<DiscordPlanView>; // as its organizer
  confirm: (agentId: number, planId: number, slot: number) => Promise<DiscordPlanView>;
  organizerOf: (planId: number) => Promise<number | null>;
  now?: () => number;
};

const DAY = 86400000;
const MAX_TIMES = 5;
const LIMIT_PLANS: readonly [number, number] = [10, 60 * 60 * 1000]; // "/swish when" per Discord user per hour

// ---------------------------------------------------------------------------------------------------------
// Signature check: Ed25519 over timestamp + raw body. Requests older than 5 minutes are refused (replays).

const hex = (s: string) => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(s)) return null;
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};

export async function verifyDiscord(publicKey: string, signature: string | null, timestamp: string | null, body: string, nowMs: number): Promise<boolean> {
  if (!signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > 300) return false;
  const key = hex(publicKey);
  const sig = hex(signature);
  if (!key || key.length !== 32 || !sig || sig.length !== 64) return false;
  try {
    const k = await crypto.subtle.importKey("raw", key, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, k, sig, new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------
// "fri 7pm, sat 2:30pm, tomorrow 6pm, 2027-01-09 19:00" in a time zone -> ISO instants.

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_RE = "today|tonight|tomorrow|tmrw|sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|\\d{4}-\\d{2}-\\d{2}";
const TOKEN = new RegExp(`^(${DAY_RE})\\s+(?:at\\s+)?(noon|midnight|(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?)$`);

function partsIn(ms: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second, dow: DAYS.indexOf(String(p.weekday).toLowerCase().slice(0, 3)) };
}

// Wall-clock time in tz -> UTC ms (two passes so DST edges land right).
export function zoned(y: number, m: number, d: number, h: number, min: number, tz: string): number {
  let guess = Date.UTC(y, m - 1, d, h, min);
  for (let i = 0; i < 2; i++) {
    const p = partsIn(guess, tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    guess += Date.UTC(y, m - 1, d, h, min) - asUtc;
  }
  return guess;
}

export function parseTimes(text: string, tz: string, nowMs: number): string[] {
  const tokens = text.toLowerCase().split(/[,;\n]|\band\b/).map((t) => t.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (!tokens.length) throw new Error('Add some times, like "fri 7pm, sat 2pm".');
  if (tokens.length > MAX_TIMES) throw new Error(`Up to ${MAX_TIMES} times per plan.`);
  const today = partsIn(nowMs, tz);
  const out: string[] = [];
  for (const t of tokens) {
    const m = t.match(TOKEN);
    if (!m) throw new Error(`I couldn't read "${t.slice(0, 40)}". Write a day and a time, like "fri 7pm", "tomorrow 6:30pm" or "2027-01-09 19:00".`);
    const [, day, timeWord, hh, mm, ampm] = m;
    let h: number, min: number;
    if (timeWord === "noon") { h = 12; min = 0; }
    else if (timeWord === "midnight") { h = 0; min = 0; }
    else {
      h = Number(hh); min = mm ? Number(mm) : 0;
      if (min > 59) throw new Error(`"${t}" has an odd minute.`);
      if (ampm) {
        if (h < 1 || h > 12) throw new Error(`"${t}": with am or pm, the hour is 1 to 12.`);
        h = (h % 12) + (ampm === "pm" ? 12 : 0);
      } else if (!mm && h <= 12) {
        throw new Error(`"${t}": add am or pm (or use 24-hour time like 19:00).`);
      } else if (h > 23) throw new Error(`"${t}" has an odd hour.`);
    }
    let y = today.y, mo = today.m, d = today.d;
    if (/^\d{4}-/.test(day)) {
      [y, mo, d] = day.split("-").map(Number);
    } else {
      let add: number;
      if (day === "today" || day === "tonight") add = 0;
      else if (day === "tomorrow" || day === "tmrw") add = 1;
      else {
        add = (DAYS.indexOf(day.slice(0, 3)) - today.dow + 7) % 7;
        // "fri 7pm" on a Friday after 7pm means next Friday.
        if (add === 0 && h * 60 + min <= today.h * 60 + today.min) add = 7;
      }
      const base = new Date(Date.UTC(today.y, today.m - 1, today.d + add));
      y = base.getUTCFullYear(); mo = base.getUTCMonth() + 1; d = base.getUTCDate();
    }
    const at = zoned(y, mo, d, h, min, tz);
    if (!Number.isFinite(at)) throw new Error(`"${t}" isn't a real date.`);
    if (at <= nowMs) throw new Error(`"${t}" is in the past.`);
    if (at > nowMs + 365 * DAY) throw new Error(`"${t}" is more than a year away.`);
    const iso = new Date(at).toISOString();
    if (!out.includes(iso)) out.push(iso);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Interactions

const PING = 1, COMMAND = 2, COMPONENT = 3;
const EPHEMERAL = 64;
const NO_MENTIONS = { parse: [] as string[] };
const ts = (iso: string) => `<t:${Math.floor(Date.parse(iso) / 1000)}:F>`;

const reply = (content: string, opts: { ephemeral?: boolean; components?: unknown[] } = {}) => Response.json({
  type: 4,
  data: { content: content.slice(0, 2000), allowed_mentions: NO_MENTIONS, ...(opts.ephemeral ? { flags: EPHEMERAL } : {}), ...(opts.components ? { components: opts.components } : {}) },
});
const oops = (e: unknown) => reply(e instanceof Error ? e.message : "Something went wrong. Try again in a minute.", { ephemeral: true });
const button = (label: string, custom_id: string, style = 2) => ({ type: 2, style, label: label.slice(0, 80), custom_id });

type Interaction = {
  type: number;
  data?: { name?: string; options?: { name: string; type: number; value?: string; options?: { name: string; value?: string }[] }[]; custom_id?: string };
  member?: { nick?: string | null; user?: DiscordUser };
  user?: DiscordUser;
};
type DiscordUser = { id: string; username?: string; global_name?: string | null };

export async function handleDiscord(req: Request, deps: DiscordDeps): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const body = await req.text();
  const now = (deps.now ?? Date.now)();
  if (!(await verifyDiscord(deps.publicKey, req.headers.get("x-signature-ed25519"), req.headers.get("x-signature-timestamp"), body, now))) {
    return new Response("invalid request signature", { status: 401 });
  }
  let i: Interaction;
  try { i = JSON.parse(body); } catch { return new Response("bad json", { status: 400 }); }
  if (i.type === PING) return Response.json({ type: 1 });
  const user = i.member?.user ?? i.user;
  if (!user?.id) return reply("Discord didn't say who you are.", { ephemeral: true });
  try {
    if (i.type === COMMAND && i.data?.name === "swish") {
      const sub = i.data.options?.[0];
      if (sub?.name === "when") return await when(deps, i, user, Object.fromEntries((sub.options ?? []).map((o) => [o.name, String(o.value ?? "")])), now);
      return reply('Try "/swish when".', { ephemeral: true });
    }
    if (i.type === COMPONENT && i.data?.custom_id) {
      const tally = i.data.custom_id.match(/^swish:tally:(\d{1,12})$/);
      if (tally) return await showTally(deps, user, Number(tally[1]));
      const conf = i.data.custom_id.match(/^swish:confirm:(\d{1,12}):(\d)$/);
      if (conf) return await confirm(deps, user, Number(conf[1]), Number(conf[2]));
    }
    return reply("That button is out of date.", { ephemeral: true });
  } catch (e) {
    return oops(e);
  }
}

async function swishAgentFor(deps: DiscordDeps, discordId: string) {
  return deps.db.prepare("SELECT agent_id, timezone FROM discord_users WHERE discord_id = ?").bind(discordId).first<{ agent_id: number; timezone: string | null }>();
}

async function when(deps: DiscordDeps, i: Interaction, user: DiscordUser, o: Record<string, string>, now: number): Promise<Response> {
  await deps.rateLimit(`discord:when:${user.id}`, LIMIT_PLANS, `at most ${LIMIT_PLANS[0]} plans an hour`);
  const what = (o.what ?? "").trim().slice(0, 120);
  if (!what) throw new Error("Say what you're planning, like what: Game night.");
  let row = await swishAgentFor(deps, user.id);
  const tz = o.timezone?.trim() ? deps.checkTimezone(o.timezone.trim()) : row?.timezone;
  if (!tz) throw new Error('Add your time zone once, like timezone: America/New_York or Europe/London. I\'ll remember it.');
  const slots = parseTimes(o.times ?? "", tz, now);
  if (!row) {
    const name = (i.member?.nick || user.global_name || user.username || "Discord friend").slice(0, 80);
    const agent = await deps.createAgent(name, user.id);
    await deps.db.prepare("INSERT OR IGNORE INTO discord_users (discord_id, agent_id, timezone, created_at) VALUES (?, ?, ?, ?)").bind(user.id, agent.id, tz, now).run();
    row = await swishAgentFor(deps, user.id);
    if (!row) throw new Error("Couldn't set you up. Try again.");
  } else if (row.timezone !== tz) {
    await deps.db.prepare("UPDATE discord_users SET timezone = ? WHERE discord_id = ?").bind(tz, user.id).run();
  }
  const g = await deps.createPlan(row.agent_id, { title: what, timezone: tz, slots, duration_minutes: 120 });
  const lines = [
    `**${g.title}**: tap the times that work for you (10 seconds, no sign-up):`,
    g.guest_link ?? "",
    "",
    ...g.slots.map((s) => `${s.index + 1}. ${ts(s.start)}`),
    "",
    `Organized by ${g.organizer?.name ?? "someone"} with Swish. Times show in your own time zone.`,
  ];
  return reply(lines.join("\n"), { components: [{ type: 1, components: [button("See answers", `swish:tally:${g.id}`)] }] });
}

async function showTally(deps: DiscordDeps, user: DiscordUser, planId: number): Promise<Response> {
  const organizer = await deps.organizerOf(planId);
  if (organizer === null) throw new Error("That plan is gone.");
  const g = await deps.getPlan(organizer, planId);
  const mine = await swishAgentFor(deps, user.id);
  const isOrganizer = mine?.agent_id === organizer;
  const answered = [...g.guests, ...g.members].filter((p) => p.response !== "pending");
  if (g.status === "confirmed" && g.chosen) {
    return reply(`**${g.title}** is on: ${ts(g.chosen.start)}. Going: ${[g.organizer?.name ?? "", ...g.chosen.available].filter(Boolean).join(", ")}.\n${g.guest_link ?? ""}`, { ephemeral: true });
  }
  if (g.status !== "open") return reply(`**${g.title}** was ${g.status}.`, { ephemeral: true });
  const best = new Set(g.best_slots);
  const lines = [
    `**${g.title}**: ${answered.length === 1 ? "1 answer" : `${answered.length} answers`} so far.`,
    ...g.slots.map((s) => `${s.index + 1}. ${ts(s.start)}: ${s.count}${s.available.length ? ` (${s.available.join(", ")})` : ""}${best.has(s.index) && s.count ? " **best**" : ""}`),
    isOrganizer ? "\nYou organized this. Confirm a time and I'll post it to the channel:" : "",
  ];
  const components = isOrganizer
    ? [{ type: 1, components: g.slots.slice(0, 5).map((s) => button(`Confirm ${s.index + 1}`, `swish:confirm:${g.id}:${s.index}`, best.has(s.index) && s.count ? 1 : 2)) }]
    : undefined;
  return reply(lines.filter(Boolean).join("\n"), { ephemeral: true, components });
}

async function confirm(deps: DiscordDeps, user: DiscordUser, planId: number, slot: number): Promise<Response> {
  const organizer = await deps.organizerOf(planId);
  const mine = await swishAgentFor(deps, user.id);
  if (organizer === null || mine?.agent_id !== organizer) throw new Error("Only the organizer can confirm this plan.");
  const g = await deps.confirm(organizer, planId, slot);
  const going = [g.organizer?.name ?? "", ...(g.chosen?.available ?? [])].filter(Boolean).join(", ");
  // Public: this is the "it's on" message everyone needs, with the calendar link.
  return reply(`**${g.title}** is on: ${ts(g.chosen!.start)}${g.location ? ` at ${g.location}` : ""}. Going: ${going}.\nAdd it to your calendar: ${g.guest_link ?? ""}`);
}

// The command definition lives in discord-commands.json, which scripts/discord-register.mjs sends to Discord.
export { default as DISCORD_COMMANDS } from "./discord-commands.json";
