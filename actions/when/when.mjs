// "/when" in GitHub comments:
//   /when contributor call fri 5pm, mon 6pm   makes a Swish link where everyone taps the times they can make
//   /when                                     shows who can make each time
//   /when confirm 2                           settles it
// "/fair" is in fair.mjs.
//
// Issues are public, and so are their logs, so the organizer's private link is never written anywhere readable. The tally
// comes from the group link, which needs no secret. With the optional `key`, the private link is kept encrypted in the
// bot's own comment, and confirming also updates the link's page.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { typedName } from "../../src/names.ts";
import { parseTimes, splitPlan, splitZone } from "../../src/times.ts";
import { fair, parseFair } from "./fair.mjs";
import { plain } from "./text.mjs";

const AGENT = "swish-when-action"; // the server knows this name: links made here aren't made by an AI agent
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
export const EXAMPLE = "/when contributor call fri 5pm, mon 6pm";

// ---------- reading a comment ----------

export function parseComment(body) {
  const line = String(body ?? "").split(/\r?\n/, 1)[0].trim();
  const m = line.match(/^\/when(?:\s+(.*))?$/i);
  if (!m) return null;
  const rest = (m[1] ?? "").trim();
  if (!rest) return { kind: "status" };
  if (/^help$/i.test(rest)) return { kind: "help" };
  const c = rest.match(/^confirm(?:\s+(?:#|option\s+)?(\d{1,2}))?$/i);
  if (c) return { kind: "confirm", option: c[1] ? Number(c[1]) : null };
  const { rest: plan, timezone } = splitZone(rest);
  return { kind: "make", ...splitPlan(plan), timezone };
}

// ---------- writing replies ----------

export { plain };
const utc = (iso) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) + " UTC";
const option = (s) => `${plain(s.local)}${/UTC$/.test(s.local) ? "" : ` · ${utc(s.start)}`}`;
const people = (list) => (list.length ? list.map(plain).join(", ") : "no one yet");
const stamp = (iso) => iso.replace(/[-:]|\.\d{3}/g, "");
const calendar = (title, s, link) => "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(s.start)}/${stamp(s.end)}`, details: link });
const FOOT = "\n\n<sub>Made with [Swish](https://swish.vibe-research.net/)</sub>";
const HELP = "Comment `" + EXAMPLE + "` with up to 5 times. Everyone taps the ones they can make, with no account.\n\n" +
  "- `/when` shows who can make each time\n- `/when confirm 2` settles it\n- End with a time zone to use another one: `/when standup tue 9am, wed 9am Europe/Berlin`";

// ---------- remembering the poll ----------

// The poll is remembered in the bot's own comment, in a hidden note: the group link's code (public anyway), who started
// it, the settled option, and the private link if there is a key to encrypt it with.
const NOTE = /<!-- swish-when (\{[^\n]*?\}) -->/;
export const note = (data) => `\n\n<!-- swish-when ${JSON.stringify(data)} -->`;
export function readNote(body) {
  try {
    const d = JSON.parse(String(body).match(NOTE)[1]);
    return /^[0-9a-f]{32}$/.test(d.link) && typeof d.by === "string" ? d : null;
  } catch {
    return null;
  }
}
const aesKey = (key) => createHash("sha256").update(key).digest();
// Tied to the thread, so a note copied to another issue can't be opened there.
export function seal(text, key, thread) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", aesKey(key), iv);
  c.setAAD(Buffer.from(thread));
  return Buffer.concat([iv, c.update(text, "utf8"), c.final(), c.getAuthTag()]).toString("base64url");
}
export function unseal(sealed, key, thread) {
  try {
    const b = Buffer.from(sealed, "base64url"), d = createDecipheriv("aes-256-gcm", aesKey(key), b.subarray(0, 12));
    d.setAAD(Buffer.from(thread));
    d.setAuthTag(b.subarray(-16));
    return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString("utf8");
  } catch {
    return null; // another key, another thread, or changed
  }
}

// ---------- the command ----------

// Swish wants a person's name: letters, spaces and . ' - only.
export const personName = (name, login) => typedName([name, login], "The organizer");

export async function run({ event, api, token, swish, timezone, minutes, who, key, guess = true, fetch: get = fetch, now = Date.now() }) {
  const comment = event.comment, issue = event.issue, repo = event.repository?.full_name;
  if (event.action !== "created" || !comment || !issue || !repo || comment.user?.type === "Bot") return "ignored";
  const cmd = parseComment(comment.body) ?? parseFair(comment.body);
  if (!cmd) return "ignored";

  const thread = `${repo}#${issue.number}`;
  const gh = async (method, path, body) => {
    const r = await get(`${api}/repos/${repo}${path}`, { method, headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": AGENT, "x-github-api-version": "2022-11-28" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} ${path.split("?")[0]}. The workflow needs "issues: write" (and "pull-requests: write" for pull requests).`);
    return r.status === 204 ? null : r.json();
  };
  const say = (body) => gh("POST", `/issues/${issue.number}/comments`, { body });
  const react = (content) => gh("POST", `/issues/comments/${comment.id}/reactions`, { content }).catch(() => {}); // a nicety
  const call = async (method, path, body) => {
    const r = await get(swish + path, { method, headers: { "content-type": "application/json", "user-agent": `${AGENT}/1.0` }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    throw Object.assign(new Error(data.error || `Swish answered ${r.status}.`), { status: r.status, code: data.code });
  };

  const login = comment.user.login, role = comment.author_association;
  const trusted = TRUSTED.includes(role), allowed = who === "everyone" || trusted || role === "CONTRIBUTOR";
  if (parseFair(comment.body)) return fair({ cmd, event, allowed, gh, say, react, guess, now, patch: (sha) => get(`${api}/repos/${repo}/commits/${sha}`, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github.patch", "user-agent": AGENT } }) });
  if (!allowed) {
    await react("confused"); // no reply: a stranger must not be able to make the bot fill a thread
    return "not allowed";
  }
  await react("eyes");
  if (cmd.kind === "help") { await say(HELP); return "help"; }

  if (cmd.kind === "make") {
    let zone, times;
    try {
      zone = new Intl.DateTimeFormat("en-US", { timeZone: cmd.timezone ?? timezone }).resolvedOptions().timeZone;
    } catch {
      await say(`\`${(cmd.timezone ?? timezone).replace(/`/g, "")}\` isn't a time zone I know. Use one like \`America/New_York\` or \`Europe/Berlin\`.`);
      return "bad time zone";
    }
    try {
      times = parseTimes(cmd.times, zone, now);
    } catch (err) {
      await say(`${plain(err.message)}\n\nFor example: \`${EXAMPLE}\``);
      return "bad times";
    }
    const linky = /:\/\/|www\.|\w\.(?:com|net|org|io|dev|co|app)\b/i;
    const title = (cmd.what || (linky.test(issue.title) ? "" : issue.title) || "Call").replace(/\s+/g, " ").slice(0, 120).trim();
    const profile = await get(`${api}/users/${encodeURIComponent(login)}`, { headers: { authorization: `Bearer ${token}`, "user-agent": AGENT } }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    const ask = (name) => call("POST", "/api/group-links", { name, what: title, times, timezone: zone, duration_minutes: minutes });
    let made;
    try {
      made = await ask(personName(profile.name, login)).catch((err) => {
        if (err.code !== "invalid_name" && err.code !== "name_reserved") throw err;
        return ask("The organizer");
      });
    } catch (err) {
      if (err.status === 400 || err.status === 409) { await say(plain(err.message)); return "refused"; }
      await say(`I couldn't make the link just now. You can make it in a browser: ${swish}/pick?${new URLSearchParams({ what: title, ref: "embed-github-when" })}`);
      throw new Error(`Swish couldn't make the link (${err.status ?? "no answer"}).`);
    }
    const link = made.group_link.match(/\/g\/([0-9a-f]{32})$/)[1];
    const { slots } = await call("GET", `/api/g/${link}`);
    await say(`**${plain(title)}**: tap the times you can make. No account needed.\n\n### [Pick your times](${swish}/g/${link})\n\n` +
      slots.map((s) => `${s.index + 1}. ${option(s)}`).join("\n") +
      `\n\n\`/when\` shows who can make it. ${plain(login)} or a maintainer settles it with \`/when confirm 1\`.${FOOT}` +
      note({ link, by: login, ...(key.length >= 32 ? { private: seal(made.organizer_link, key, thread) } : {}) }));
    return "made";
  }

  // The latest poll in this thread, from the bot's own comments only: anyone can type a hidden note.
  let poll = null;
  for (let page = Math.max(1, Math.ceil(((issue.comments ?? 0) + 1) / 100)), n = 0; page >= 1 && !poll && n < 5; page--, n++) {
    const comments = await gh("GET", `/issues/${issue.number}/comments?per_page=100&page=${page}`);
    poll = comments.reverse().filter((c) => c.user?.type === "Bot" && c.user.login === "github-actions[bot]").map((c) => readNote(c.body)).find(Boolean) ?? null;
  }
  if (!poll) { await say(`There's no poll in this thread yet.\n\n${HELP}`); return "no poll"; }

  let p;
  try {
    p = await call("GET", `/api/g/${poll.link}`);
  } catch (err) {
    if (err.status !== 404) throw err;
    await say(`That link has expired. Start a new one: \`${EXAMPLE}\``);
    return "expired";
  }
  const page = `${swish}/g/${poll.link}`;
  const settled = p.chosen ? p.slots[p.chosen.index] : Number.isInteger(poll.settled) ? p.slots[poll.settled] : null;

  if (cmd.kind === "status") {
    if (p.status === "cancelled") { await say(`**${plain(p.title)}** was cancelled.`); return "status"; }
    if (settled) { await say(`**${plain(p.title)}** is on: ${option(settled)}. Can make it: ${people(settled.available)}.`); return "status"; }
    const best = new Set(p.best_slots), lead = p.slots.filter((s) => best.has(s.index) && s.count && !s.past);
    const count = (s) => `${s.count} can make it`;
    const headline = !lead.length ? "" : lead.length === 1 ? `\n\n**Leading: ${lead[0].index + 1}. ${option(lead[0])}** (${count(lead[0])})`
      : `\n\n**Level: ${lead.map((s) => s.index + 1).join(" and ")}** (${count(lead[0])} each)`;
    await say(`**${plain(p.title)}**: ${p.answered.length === 1 ? "1 answer" : `${p.answered.length} answers`} so far.${headline}\n\n| | Time | Can make it |\n|---|---|---|\n` +
      p.slots.map((s) => `| ${s.index + 1} | ${best.has(s.index) ? `**${option(s)}**` : option(s)} | ${s.count ? `${s.count}: ` : ""}${people(s.available)} |`).join("\n") +
      `\n\n[Pick your times](${page}). ${lead.length ? `Settle it with \`/when confirm ${lead[0].index + 1}\`.` : "Settle it with `/when confirm` and a number."}`);
    return "status";
  }

  // confirm
  if (!trusted && login !== poll.by) { await say(`Only ${plain(poll.by)} or a maintainer can settle this.`); return "not allowed"; }
  if (cmd.option === null || !p.slots[cmd.option - 1]) { await say(`Say which one: \`/when confirm 1\` to \`/when confirm ${p.slots.length}\`.`); return "which one"; }
  if (p.status === "cancelled") { await say(`**${plain(p.title)}** was cancelled.`); return "cancelled"; }
  if (settled) { await say(`This is already settled: ${option(settled)}.`); return "already settled"; }
  const s = p.slots[cmd.option - 1];
  if (s.past) { await say("That time has already passed."); return "past"; }
  const secret = poll.private && key ? unseal(poll.private, key, thread) : null;
  let updated = false;
  if (secret) {
    try { await call("POST", "/api/group-links/confirm", { organizer_link: secret, slot: s.index }); updated = true; } catch (err) { if (err.status >= 500 || !err.status) throw err; }
  }
  await say(`### ${plain(p.title)} is on: ${option(s)}\n\nCan make it: ${people(s.available)}.\n\n` +
    (updated ? `[Add it to your calendar](${page})` : `[Add it to Google Calendar](${calendar(p.title, s, issue.html_url)})`) + "." +
    (updated ? "" : "\n\n<sub>The link's own page still shows the poll. Adding a `key` to the workflow lets this command update it too.</sub>") +
    note({ ...poll, settled: s.index }));
  return updated ? "confirmed" : "confirmed in the thread";
}
