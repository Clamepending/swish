// /when: a group link from a terminal, with nothing to install.
//   curl https://swish.vibe-research.net/when/maya -d "board games fri 7pm, sat 6pm"
//   curl https://swish.vibe-research.net/when -d "PRIVATE_LINK"               who can make it
//   curl https://swish.vibe-research.net/when -d "confirm 2 PRIVATE_LINK"     it's on
// Answers in plain text. Opened in a browser, it explains itself. The work is done by the same code as
// POST /api/group-links, with the same limits.
import { groupLinkWidget, head, footer, widgetStyles } from "./guides";
import { escapeHtml } from "./pages";
import { qrText } from "./qr";
import { parseTimes, splitPlan, splitZone } from "./times";

export const TERMINAL_CLIENT = "terminal"; // as links made here are counted in stats

type Made = { organizer_link: string };
type Checked = { what: string; status: string; share_text?: string; announce_text?: string; final_time?: string; waiting_for: string[];
  times: { slot: number; local: string; count: number; can_make_it: string[]; best: boolean }[]; answers: { name: string; response: string; note: string | null }[] };
export type TerminalDeps = {
  origin: string;
  timezone: string; // guessed from where the request came from
  now: number;
  make: (body: Record<string, unknown>) => Promise<Made>;
  use: (action: "check" | "confirm" | "cancel", body: Record<string, unknown>) => Promise<Checked>;
};

const EXAMPLE = "board games fri 7pm, sat 6pm";
const usage = (at: string) => `Find a time with friends, from your terminal.

  curl ${at}/when/maya -d "${EXAMPLE}"

Put your own name where it says maya. You get a message to paste in the group chat; friends tap the times
that work, with no account. Up to 5 times, like "fri 7pm", "tomorrow 18:30" or "2027-01-09 19:00".
Times are in your time zone, guessed from your connection. To set it, end with one: "... sat 6pm Europe/Berlin".
`;

export class TerminalError extends Error {}

export async function runTerminal(path: string, raw: string, contentType: string, d: TerminalDeps): Promise<string> {
  // curl -d sends the text as typed; --data-urlencode encodes it.
  let text = raw;
  if (/urlencoded/i.test(contentType) && !/\s/.test(raw.trim()) && /%[0-9a-f]{2}|\+/i.test(raw)) {
    try { text = decodeURIComponent(raw.replace(/\+/g, " ")); } catch { /* as typed */ }
  }
  text = text.replace(/\s+/g, " ").trim();
  if (!text) throw new TerminalError(usage(d.origin));

  const link = text.match(/https?:\/\/\S+#organizer=[0-9a-f]{32}/)?.[0];
  if (link) {
    const ask = text.replace(link, "").trim().toLowerCase();
    const pick = ask.match(/^confirm #?(\d)$/);
    if (pick) return on(await d.use("confirm", { organizer_link: link, slot: Number(pick[1]) - 1 }));
    if (ask === "cancel") { await d.use("cancel", { organizer_link: link }); return "Cancelled. The group link says so. Let the group know: Swish can't message them.\n"; }
    if (ask) throw new TerminalError(`With your private link, use "confirm 2 LINK", "cancel LINK", or the link alone to see who can make it.\n`);
    return tally(await d.use("check", { organizer_link: link }), link, d.origin);
  }

  const { rest, timezone } = splitZone(text);
  let zone = d.timezone;
  if (timezone) {
    try { zone = new Intl.DateTimeFormat("en-US", { timeZone: timezone }).resolvedOptions().timeZone; } catch { throw new TerminalError(`"${timezone}" isn't a time zone I know. Use one like America/New_York.\n`); }
  }
  const { what, times } = splitPlan(rest);
  let slots: string[];
  try { slots = parseTimes(times, zone, d.now); } catch (err) { throw new TerminalError(`${(err as Error).message}\n\n  curl ${d.origin}/when/maya -d "${EXAMPLE}"\n`); }
  let name = "";
  try { name = decodeURIComponent(path.replace(/^\/when\/?/, "").replace(/\/$/, "")).replace(/[-_+]/g, " ").trim(); } catch { /* no name */ }
  name = name && name[0].toLocaleUpperCase() + name.slice(1);
  const made = await d.make({ name: name || "The organizer", what: what ? what[0].toLocaleUpperCase() + what.slice(1) : "Hanging out", times: slots, timezone: zone });
  const c = await d.use("check", { organizer_link: made.organizer_link });
  const qr = qrText(made.organizer_link);
  return [
    "Paste this in the group chat:", "", `  ${c.share_text}`, "",
    `Times (${zone}):`, ...c.times.map((t) => `  ${t.slot + 1}. ${t.local}`), "",
    ...(qr ? ["Scan this with your phone to send it from there, see answers and confirm.", "It's your private page: don't share the code.", "", qr, ""] : []),
    "Your private link. Save it:", `  ${made.organizer_link}`, "",
    "Later:",
    `  curl ${d.origin}/when -d "YOUR_PRIVATE_LINK"             who can make it`,
    `  curl ${d.origin}/when -d "confirm 1 YOUR_PRIVATE_LINK"   it's on`,
    ...(name ? [] : ["", `Tip: add your name so friends know who's asking: curl ${d.origin}/when/maya -d "..."`]),
  ].join("\n") + "\n";
}

const on = (c: Checked) => `It's on: ${c.final_time}\n\nPaste this in the group chat:\n\n  ${c.announce_text}\n`;

function tally(c: Checked, link: string, at: string): string {
  if (c.status === "confirmed") return on(c);
  if (c.status === "cancelled") return `${c.what} was cancelled.\n`;
  const n = c.answers.length;
  const notes = c.answers.filter((a) => a.note || a.response === "declined");
  return [
    `${c.what}: ${n === 1 ? "1 answer" : `${n} answers`} so far`, "",
    ...c.times.map((t) => `${t.best ? "*" : " "} ${t.slot + 1}. ${t.local}   ${t.count ? `${t.count}: ${t.can_make_it.join(", ")}` : "no one yet"}`),
    ...(notes.length ? ["", ...notes.map((a) => `  ${a.name}${a.response === "declined" ? " can't make any of these" : ""}${a.note ? `: "${a.note.replace(/\s+/g, " ")}"` : ""}`)] : []),
    "", ...(n ? ["Pick one:", `  curl ${at}/when -d "confirm ${(c.times.find((t) => t.best)?.slot ?? 0) + 1} ${link}"`] : ["Nobody has answered yet. Did you paste the message in the chat?", "", `  ${c.share_text}`]),
  ].join("\n") + "\n";
}

export const terminalUsage = usage;

export function terminalPage(origin: string): string {
  const cmd = `curl ${origin}/when/maya -d "${EXAMPLE}"`;
  return `${head(origin, "/when", "Find a time with friends from your terminal · Swish", "One curl command, nothing to install: get a link where friends tap the times that work, with no account.", `<style>${widgetStyles}
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--soft); border-radius: 10px; padding: 14px 16px; font-size: 14px; line-height: 1.5; }
</style>`, "og")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Find a time with friends, from your terminal</h1>
  <p class="lede">Nothing to install and no account. Put your name in place of maya, and paste what you get into the group chat.</p>
  <pre><code>${escapeHtml(cmd)}</code></pre>
  <h2>What you get</h2>
  <ul>
    <li>A message with a link. Friends tap the times that work in their browser.</li>
    <li>A QR code that opens your own page on your phone, to send the link from there and see who can come.</li>
    <li>A private link. Send it back to see the answers, or to settle the time.</li>
  </ul>
  <pre><code>curl ${escapeHtml(origin)}/when -d "YOUR_PRIVATE_LINK"
curl ${escapeHtml(origin)}/when -d "confirm 2 YOUR_PRIVATE_LINK"</code></pre>
  <h2>Make it shorter</h2>
  <p>Add this to your shell's settings, then type <code>when board games fri 7pm, sat 6pm</code>:</p>
  <pre><code>when() { curl -s ${escapeHtml(origin)}/when/maya -d "$*"; }</code></pre>
  <h2>Good to know</h2>
  <ul>
    <li>Up to 5 times: <code>fri 7pm</code>, <code>tomorrow 18:30</code> or <code>2027-01-09 19:00</code>, separated by commas.</li>
    <li>Your time zone is guessed from your connection and shown in the answer. To set it, end with one, such as <code>Europe/Berlin</code>.</li>
    <li>The link is deleted after 14 days if nobody answers. <a href="/privacy">Privacy</a></li>
  </ul>
  ${groupLinkWidget({ what: "Board games", ref: "when-page", days: "weekend", hour: 19, minutes: 120, oneField: true, heading: "Or make it here", intro: "Just your first name." })}
  ${footer}
</main></body></html>`;
}
