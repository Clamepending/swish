// "/fair" in GitHub comments: the least painful time for the people in this thread, and who has it worst.
//   /fair          works it out
//   /fair Tokyo    says where you are, then works it out
//   /fair skip     leaves you out
//
// Everything happens here: nothing is sent to Swish. Only people who took part in the thread are counted. What they said in the
// thread comes first. Otherwise the time is guessed from the clock on their own recent commits in this repository, and marked as a
// guess. The answer has everyone's local time, never where they are.
import { cityZone } from "../../src/cities.ts";
import { aheadAt, fairest } from "../../src/fair-time.ts";
import { plain } from "./text.mjs";

const HOUR = 3600000, DAY = 24 * HOUR;
const MOST = 20; // people in one answer
const RECENT = 60 * DAY; // people move and travel, so older commits say little
const BOT = "github-actions[bot]";
// Only comments by the bot that start with this are ever deleted.
const MARK = "<!-- swish-fair -->\n";
const HOW = "Comment `/fair Tokyo` with a big city near you, or a time zone like `UTC+2`.";
const HELP = `${MARK}\`/fair\` finds the least painful time for the people in this thread, and says who has it worst.\n\n` +
  "- `/fair Tokyo` says where you are. It counts from then on\n- `/fair skip` leaves you out\n- `/when` then lets everyone tap the days they can make";

// ---------- reading ----------

export function parseFair(body) {
  const m = String(body ?? "").split(/\r?\n/, 1)[0].trim().match(/^\/fair(?:\s+(.*))?$/i);
  if (!m) return null;
  const rest = (m[1] ?? "").trim();
  if (/^help$/i.test(rest)) return { kind: "fair help" };
  if (/^(skip|without)( me)?$/i.test(rest)) return { kind: "skip" };
  return { kind: "fair", place: rest.replace(/^(?:i'?m|i am)\s+/i, "").replace(/^(?:in|from)\s+/i, "").replace(/[.!]+$/, "").trim() || null };
}

const offset = (sign, h, m) => (h <= 14 && [0, 30, 45].includes(m) ? `${sign}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : null);
export function placeZone(typed) {
  const t = String(typed ?? "").trim();
  if (/^(utc|gmt)$/i.test(t)) return "UTC";
  const o = t.match(/^(?:utc|gmt)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i);
  if (o) return offset(o[1], +o[2], +(o[3] ?? 0));
  const known = cityZone(t, Intl.supportedValuesOf("timeZone"));
  if (known || !/^\w+\/[\w/+-]+$/.test(t)) return known;
  try { return new Intl.DateTimeFormat("en-US", { timeZone: t }).resolvedOptions().timeZone; } catch { return null; }
}

// "-0800" -> "-08:00". Not UTC: containers and build machines use it, so it says nothing about the person.
export function offsetZone(raw) {
  const m = String(raw ?? "").match(/^([+-])(\d\d)(\d\d)$/);
  return m && +(m[2] + m[3]) ? offset(m[1], +m[2], +m[3]) : null;
}
// Whether the clocks that change have stayed put between two moments. An offset from before a change is an hour out.
export const clockHeld = (then, now) => ["America/New_York", "Europe/Berlin", "Australia/Sydney"].every((z) => aheadAt(then, z) === aheadAt(now, z));

// GitHub's API gives commit dates in UTC. Only the patch keeps the offset, in its third line, so the rest isn't downloaded. The lines
// before it have an email address: nothing but the offset leaves this function.
async function commitOffset(patch, sha) {
  const r = await patch(sha).catch(() => null);
  if (!r?.ok || !r.body) { await r?.body?.cancel(); return null; }
  let head = "";
  const text = new TextDecoder();
  for await (const chunk of r.body) { // leaving the loop stops the download
    head += text.decode(chunk, { stream: true });
    if (/^Date: .*\n/m.test(head) || head.length > 4000) break;
  }
  return offsetZone(head.match(/^Date: .* ([+-]\d{4})\r?$/m)?.[1]);
}

// Only commits a person made on their own machine: the ones GitHub makes when it merges can carry somebody else's clock. Where
// everything is squashed, those are found inside the person's latest pull request.
async function guessZones(logins, { read, patch, now }) {
  const own = (list, login) => (list ?? []).filter((c) => c.author?.login === login && c.committer?.login === login && (c.parents?.length ?? 1) < 2)
    .map((c) => ({ sha: c.sha, at: Date.parse(c.commit?.author?.date) })).filter((c) => c.at <= now && now - c.at < RECENT && clockHeld(c.at, now)).sort((a, b) => b.at - a.at);
  const since = new Date(now - RECENT).toISOString();
  let pulls;
  const found = await Promise.all(logins.map(async (login) => {
    let commits = own(await read(`/commits?author=${encodeURIComponent(login)}&since=${since}&per_page=30`), login);
    if (!commits.length) {
      pulls ??= read("/pulls?state=all&sort=updated&direction=desc&per_page=100");
      const pr = ((await pulls) ?? []).find((p) => p.user?.login === login);
      if (pr) commits = own(await read(`/pulls/${pr.number}/commits?per_page=100`), login);
    }
    for (const c of commits.slice(0, 3)) {
      const zone = await commitOffset(patch, c.sha);
      if (zone) return [login, zone];
    }
    return null;
  }));
  return new Map(found.filter(Boolean));
}

// ---------- the answer ----------

const clock = (ms, zone) => new Date(ms).toLocaleTimeString("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(/\u202f/g, " ");
const day = (ms, zone) => new Date(ms).toLocaleDateString("en-US", { timeZone: zone, weekday: "short" });
const utc = (ms) => new Date(ms).toISOString().slice(11, 16);

// people: [{ login, zone, guessed }], at least two.
export function fairReply(people, unknown, now) {
  const list = people.map((p, id) => ({ id, timezone: p.zone, turns: 0 })), best = fairest(list, now), worst = best.worst === null ? null : people[best.worst];
  const after = worst && fairest(list.map((p) => (p.id === best.worst ? { ...p, turns: 1 } : p)), now), next = after && after.worst !== best.worst ? people[after.worst] : null;
  const rows = [...people].sort((a, b) => Number(a === worst) - Number(b === worst)).map((p) => {
    const name = plain(p.login), time = `${clock(best.start, p.zone)} ${day(best.start, p.zone)}`, notes = [p === worst && "has it worst", p.guessed && "a guess"].filter(Boolean).join(", ");
    return `| ${p === worst ? `**${name}** | **${time}**` : `${name} | ${time}`} |${notes ? ` ${notes}` : ""} |`;
  });
  // Three days that are weekdays for everyone, at that time.
  const ahead = [...Array(7)].map((_, i) => best.start + i * DAY), weekdays = ahead.filter((t) => people.every((p) => !/^S/.test(day(t, p.zone))));
  const days = (weekdays.length ? weekdays : ahead).slice(0, 3).map((t) => `${day(t, "UTC").toLowerCase()} ${utc(t)}`);
  return {
    start: best.start,
    body: `${MARK}### ${utc(best.start)} UTC is the fairest time for ${people.length} people here\n\n` +
      (worst ? `**${plain(worst.login)} has it worst: ${clock(best.start, worst.zone)}.**${next ? ` Next time, take ${utc(after.start)} UTC: then it's ${plain(next.login)}'s turn, at ${clock(after.start, next.zone)}.` : ""}`
        : "Nobody has it bad: it's between 8 AM and 11 PM for everyone.") +
      `\n\n| | Their time | |\n|---|---|---|\n${rows.join("\n")}` +
      (unknown.length ? `\n\nI don't know the time for ${unknown.slice(0, 10).map(plain).join(", ")}${unknown.length > 10 ? " and others" : ""}. ${HOW}` : "") +
      `\n\nTo pick a day, comment this. Everyone taps the ones they can make, with no account:\n\n\`\`\`\n/when ${days.join(", ")} UTC\n\`\`\`\n\n<sub>` +
      (people.some((p) => p.guessed) ? "Guesses come from the clock on people's own recent commits here. " : "") +
      "Wrong? `/fair Tokyo`. Rather not be counted? `/fair skip`. Made with [Swish](https://swish.vibe-research.net/fair)</sub>",
  };
}

// ---------- the command ----------

export async function fair({ cmd, event, allowed, gh, say, react, patch, guess, now }) {
  const { comment, issue } = event, me = comment.user.login;
  if (cmd.kind !== "skip") {
    const zone = cmd.place && placeZone(cmd.place);
    // No reply to strangers: they must not be able to make the bot fill a thread. Where they said they are still counts next time.
    if (!allowed) { await react(zone ? "+1" : "confused"); return zone ? "noted" : "not allowed"; }
    await react("eyes");
    if (cmd.kind === "fair help") { await say(HELP); return "help"; }
    if (cmd.place && !zone) { await say(`${MARK}"${plain(cmd.place.slice(0, 60))}" isn't a place I know. ${HOW}`); return "unknown place"; }
  }

  // The latest 500 comments, oldest first.
  const last = Math.max(1, Math.ceil(((issue.comments ?? 0) + 1) / 100)), pages = [...Array(Math.min(last, 5))].map((_, i) => last - i).reverse();
  const comments = (await Promise.all(pages.map((page) => gh("GET", `/issues/${issue.number}/comments?per_page=100&page=${page}`)))).flat();
  if (!comments.some((c) => c.id === comment.id)) comments.push(comment);
  const old = comments.filter((c) => c.user?.login === BOT && c.user.type === "Bot" && c.body?.startsWith(MARK));
  if (cmd.kind === "skip") {
    await react("+1");
    if (!old.some((c) => c.body.includes(plain(me)))) return "skipped"; // not in an answer, so there's nothing to change
  }

  // Who took part, the most recent first, and the last thing each said about where they are.
  const people = new Map([[me, { login: me }]]), said = new Map();
  const joined = (user, role) => {
    if (!user?.login || user.type === "Bot") return;
    const p = people.get(user.login) ?? { login: user.login };
    people.set(user.login, { ...p, contributor: p.contributor || ["OWNER", "MEMBER", "COLLABORATOR", "CONTRIBUTOR"].includes(role) });
  };
  for (const c of [...comments].reverse()) {
    joined(c.user, c.author_association);
    const f = parseFair(c.body), login = c.user?.login;
    if (!f || !login || said.has(login)) continue;
    if (f.kind === "skip") said.set(login, null);
    else if (f.place && placeZone(f.place)) said.set(login, placeZone(f.place));
  }
  joined(issue.user, issue.author_association);

  // Only contributors have commits to look at.
  const unsaid = [...people.values()].filter((p) => !said.has(p.login) && p.contributor).map((p) => p.login).slice(0, MOST);
  const read = (path) => gh("GET", path).catch(() => null); // without "contents: read" there's simply nothing to guess from
  const guessed = guess ? await guessZones(unsaid, { read, patch, now }) : new Map();
  const placed = [...people.keys()].map((login) => ({ login, zone: said.get(login) ?? guessed.get(login), guessed: !said.has(login) }))
    .filter((p) => p.zone).sort((a, b) => Number(a.guessed) - Number(b.guessed)).slice(0, MOST);

  const unknown = unsaid.filter((l) => !guessed.has(l));
  await say(placed.length > 1 ? fairReply(placed, unknown, now).body
    : `${MARK}I ${placed.length ? "only know the time for one person" : "don't know the time for anyone"} in this thread, and it takes two. ${HOW}`);
  // One answer at a time, and nobody who has left is still in an old one.
  await Promise.all(old.map((c) => gh("DELETE", `/issues/comments/${c.id}`).catch(() => {})));
  return placed.length > 1 ? "answered" : "too few";
}
