// Cc when@swish.vibe-research.net on an email with a line like "when: tue 6pm, thu 7pm". The person who wrote it gets a poll link
// to send to everyone. Mail arrives through Cloudflare Email Routing, which hands it to the worker's email() handler. Off until
// WHEN_EMAIL is set to the address.
//
// Manners: it writes only to the sender, never to the others on the thread, and only when Cloudflare has checked that they are who
// they say. Once it's on a thread it also gets every reply to all, so it stays quiet unless someone writes a new "when:" line.
//
// Cloudflare's rules for replies: https://developers.cloudflare.com/email-service/api/route-emails/email-handler/
import { EmailMessage } from "cloudflare:email";
import PostalMime, { type Email } from "postal-mime";
import { readAsk } from "./ask";
import { looksLikeLink } from "./group-links";
import { footer, head, widgetStyles } from "./guides";
import { typedName } from "./names";
import { escapeHtml } from "./pages";
import { parseTimes } from "./times";

export const EMAIL_CLIENT = "email"; // as links made here are counted in stats
const MAX_READ = 256_000; // the text comes before any attachments
const EXAMPLE = "when: tue 6pm, thu 7pm";

export type WhenEmailDeps = {
  address: string; origin: string; now: number;
  hash: (text: string) => Promise<string>;
  allow: (sender: string) => Promise<boolean>;
  thread: (messages: string[]) => Promise<{ line: string | null }[]>; // what we answered among these emails
  claim: (row: { id: string; message: string; line: string | null }) => Promise<boolean>; // false: already answered
  make: (sender: string, body: Record<string, unknown>) => Promise<{ planId: number; share_text: string; organizer_link: string; times: string[] }>;
  made: (id: string, planId: number) => Promise<void>;
  undo: (id: string) => Promise<void>; // the answer couldn't be sent: forget it, and the poll
  problem: (err: unknown) => string | null; // what to tell someone, or null for a fault of ours
};

// ---------- who sent it ----------

// Cloudflare puts its own result first. Later ones can be written by anyone.
function proved(mail: Email): boolean {
  const first = mail.headers.find((h) => h.key === "authentication-results")?.value ?? "";
  const [server, ...results] = first.replace(/\([^()]*\)/g, " ").split(";").map((r) => r.trim().toLowerCase());
  if (server.split(/\s/)[0] !== "mx.cloudflare.net") return false;
  const said = results.filter((r) => r.startsWith("dmarc=")), dmarc = said.length === 1 ? said[0].match(/^dmarc=(\w+)/)?.[1] : null;
  // With no DMARC policy, SPF for the sender's address will do: we only answer when that is also the address in "From".
  return dmarc === "pass" || (dmarc === "none" && results.some((r) => /^spf=pass\s.*\bsmtp\.mailfrom=/.test(r)));
}

// Lists, newsletters, out-of-office replies and other machines.
const automatic = (h: Headers) => !/^(?:no\b.*)?$/i.test(h.get("auto-submitted")?.trim() ?? "") || /bulk|list|junk|auto/i.test(h.get("precedence") ?? "") || h.has("list-id")
  || !/^(?:none)?$/i.test(h.get("x-auto-response-suppress")?.trim() ?? "");
// Ordinary addresses only: a quoted one can hold brackets and semicolons, which would confuse the result above and the headers we write.
const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/;
const MACHINE = /^(?:no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?)(?:[+@-]|$)/i;

async function start(raw: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = raw.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_READ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---------- what they wrote ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const plain = (html: string) => html.replace(/<blockquote\b[\s\S]*(?:<\/blockquote>|$)/i, "\n").replace(/<(head|style|script)\b[\s\S]*?(?:<\/\1>|$)/gi, "\n").replace(/[\r\n]+/g, " ").replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h\d)>/gi, "\n").replace(/<[^<>]*>/g, "")
  .replace(/&(\w+);/g, (all, name) => ENTITIES[name.toLowerCase()] ?? all).replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))));

// The lines they wrote themselves, without the emails quoted below or between them.
function own(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\u00a0/g, " ").trim()), out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^-{2,}\s*(?:original message|forwarded message)/i.test(l) || /^_{10,}$/.test(l) || (/^\*?From:/i.test(l) && lines.slice(i + 1, i + 5).some((x) => /^\*?(?:Sent|Date|To|Subject):/i.test(x)))) break;
    if (!l.startsWith(">")) out.push(l);
  }
  return out;
}
// The last "when:" line, with the next line too if it ends in a comma.
function whenLine(lines: string[]): string | null {
  const at = lines.map((l) => /^when\s*:/i.test(l)).lastIndexOf(true);
  if (at < 0) return null;
  let text = lines[at].replace(/^when\s*:\s*/i, "");
  for (let i = at + 1; text.endsWith(",") && lines[i]; i++) text += ` ${lines[i]}`;
  return text.slice(0, 500);
}
const tidy = (line: string) => line.replace(/\bor\b/gi, ",").replace(/\b(\d{1,2})\.(\d{2})(?=\s*(?:[ap]m)?\b)/gi, "$1:$2").replace(/(?:\s*,)+\s*/g, ", ");
const topic = (subject: string) => {
  const s = subject.replace(/\s+/g, " ").replace(/^(?:\s*(?:re|fwd?|aw|wg|sv|vs|tr|rv|antw)\s*(?:\[\d+\])?\s*:)+/i, "").trim().slice(0, 120).trim();
  return s && !looksLikeLink(s) ? s : "Getting together";
};

// Places whose clocks change, by the offsets they use. An offset alone doesn't say which of them someone is in.
const CHANGING = ["America/Anchorage", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "America/Halifax", "America/Santiago", "Europe/London", "Europe/Berlin", "Europe/Athens", "Africa/Cairo",
  "Asia/Jerusalem", "Australia/Sydney", "Pacific/Auckland"];
const offset = (zone: string, ms: number) => {
  const m = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).format(ms).match(/GMT(?:([+-])(\d{2}):(\d{2}))?$/);
  return m?.[1] ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
// The time zone of the clock an email was written by: "Tue, 5 Jan 2027 09:00:00 -0800". Null if it doesn't say (many servers
// write +0000 for everyone), or if the clocks may change there before one of the times.
export function clockZone(date: string, now: number, times: number[]): string | null {
  const m = date.match(/([+-])(\d{2})(\d{2})(?:\s*\([^)]*\))?\s*$/);
  if (!m) return null;
  const minutes = (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  if (minutes === 330) return "Asia/Kolkata";
  if (!minutes || minutes % 60 || minutes < -720 || minutes > 840) return null;
  if (CHANGING.some((z) => offset(z, now) === minutes && times.some((t) => offset(z, t) !== minutes))) return null;
  return `Etc/GMT${minutes < 0 ? "+" : "-"}${Math.abs(minutes / 60)}`;
}

// ---------- the answer ----------

const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (c) => String.fromCharCode(c)).join(""));
// Encoded in short pieces, never inside a character, so any subject is safe in a header.
const encoded = (s: string) => (/^[\x20-\x7e]{0,60}$/.test(s) && !s.includes("=?") ? s : (s.match(/.{1,10}/gsu) ?? []).map((p) => `=?utf-8?B?${b64(p)}?=`).join("\r\n "));

export async function handleWhenEmail(message: ForwardableEmailMessage, d: WhenEmailDeps): Promise<void> {
  if (message.to.toLowerCase().replace(/\+[^@]*/, "") !== d.address.toLowerCase()) return message.setReject("There's nobody at this address.");
  const sender = message.from.toLowerCase(), skip = (why: string) => console.log(`email: not answered, ${why}`); // never who or what
  if (!ADDRESS.test(sender) || automatic(message.headers) || MACHINE.test(sender) || sender.endsWith(d.address.slice(d.address.indexOf("@")).toLowerCase())) return skip("automatic");
  const mail = await PostalMime.parse(await start(message.raw)), id = mail.messageId;
  if (!id || mail.from?.address?.toLowerCase() !== sender) return skip("the sender isn't the address in From");
  if (!proved(mail)) return skip("the sender isn't proved");

  const text = mail.text?.trim() ? mail.text : plain(mail.html ?? ""), said = whenLine(own(text)), line = said === null ? null : tidy(said);
  const earlier = [mail.inReplyTo ?? "", mail.references ?? ""].join(" ").match(/<[^<>\s]+>/g) ?? [], everyone = [...(mail.to ?? []), ...(mail.cc ?? [])];
  const justUs = everyone.length === 1 && everyone[0].address?.toLowerCase() === message.to.toLowerCase();
  // Explain only to someone starting a thread or writing to us alone, not to everyone who replies to all.
  if (line === null && earlier.length && !justUs) return skip("nothing asked");
  const lineHash = line === null ? null : await d.hash(line.toLowerCase().replace(/\s+/g, " "));
  const thread = await d.thread(await Promise.all([...new Set(earlier)].slice(-20).map(d.hash)));
  if (lineHash && thread.some((t) => t.line === lineHash)) return skip("the same line again");

  const row = { id: await d.hash(`${sender}\n${id}`), message: await d.hash(id), line: lineHash };
  if (!(await d.allow(sender))) return skip("too many");
  if (!(await d.claim(row))) return skip("already answered");
  try {
    await reply(message, d, mail, await answer(d, mail, sender, line, row.id));
  } catch (err) {
    await d.undo(row.id);
    const code = String((err as { code?: unknown })?.code ?? "");
    console.error(`email: couldn't answer, ${code || (err as Error).name}: ${(err as Error).message}`);
    // Ask their server to try again later, or else tell them, rather than leave them waiting.
    if (/TEMPORARY|INTERNAL|RATE|LIMIT/.test(code)) throw err;
    return message.setReject(`Swish couldn't answer this email. You can make a poll at ${d.origin}/try`);
  }
}

async function answer(d: WhenEmailDeps, mail: Email, sender: string, line: string | null, row: string): Promise<string> {
  const how = `Write a line like this, with a day and a time for each option:\n\n${EXAMPLE}\n\nYou'll get a link to send to everyone, where they tap the times they can make. How it works: ${d.origin}/email`;
  if (line === null) return `You sent this to ${d.address}, which finds a time for a group. I didn't see a line that starts with "when:".\n\n${how}`;
  const ask = readAsk(line);
  if (!ask) return `I couldn't find any times in "${line.slice(0, 100)}".\n\n${how}`;
  if (ask.place && !ask.zone) return `I don't know the place "${ask.place}". Try a big city in the same time zone, like Berlin or Chicago:\n\nwhen: ${ask.times} Berlin`;
  let zone = ask.zone, times: string[];
  const date = mail.headers.find((h) => h.key === "date")?.value ?? "";
  try {
    // Read once by the clock on the email, to know which days they mean, then check that the clock holds for those days.
    const clock = zone ?? clockZone(date, d.now, []);
    times = parseTimes(ask.times, clock ?? "UTC", d.now);
    zone ??= clockZone(date, d.now, times.map((t) => Date.parse(t)));
  } catch (err) { return `${(err as Error).message}\n\n${how}`; }
  if (!zone) return `Which city are your times in? Your email doesn't say. Send the line again with a big city nearby at the end:\n\nwhen: ${ask.times} Berlin`;

  let made: Awaited<ReturnType<WhenEmailDeps["make"]>>;
  try {
    made = await d.make(sender, { name: typedName([mail.from?.name], "A friend"), what: ask.what && !looksLikeLink(ask.what) ? ask.what : topic(mail.subject ?? ""), times, timezone: zone });
  } catch (err) {
    const why = d.problem(err);
    if (why === null) throw err;
    return why;
  }
  await d.made(row, made.planId);
  const fixed = zone.match(/^Etc\/GMT([+-])(\d+)$/), clock = fixed ? `GMT${fixed[1] === "+" ? "-" : "+"}${fixed[2]}` : zone;
  return [
    "Your poll is ready. Only you got this email, so copy this part and send it to everyone as a reply to all:",
    made.share_text,
    `The times in it:\n${made.times.map((t) => `- ${t}`).join("\n")}`,
    `See who can come, and settle the time, on your private page. Keep this link to yourself, and don't forward this email:\n${made.organizer_link}`,
    ask.zone ? "" : `I took the time zone (${clock}) from the clock on your email. If that's wrong, send a new line with a city at the end, like "when: ${ask.times} Berlin".`,
  ].filter(Boolean).join("\n\n");
}

async function reply(message: ForwardableEmailMessage, d: WhenEmailDeps, mail: Email, text: string): Promise<void> {
  const subject = (mail.subject ?? "").replace(/[\x00-\x1f\x7f]+/g, " ").trim().slice(0, 200), ours = `<${crypto.randomUUID()}@${d.address.split("@")[1]}>`;
  const raw = [
    `From: Swish <${d.address}>`, `To: <${message.from}>`, `Subject: ${encoded(/^re:/i.test(subject) ? subject : `Re: ${subject}`)}`, `Message-ID: ${ours}`, `In-Reply-To: ${mail.messageId}`,
    `Date: ${new Date(d.now).toUTCString().replace("GMT", "+0000")}`, "Auto-Submitted: auto-replied", "X-Auto-Response-Suppress: All", "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", ...(b64(text.replace(/\n/g, "\r\n") + "\r\n").match(/.{1,76}/g) ?? []), "",
  ].join("\r\n");
  await message.reply(new EmailMessage(d.address, message.from, raw));
}

// ---------- the page ----------

export function whenEmailPage(origin: string, address: string): string {
  const q = (question: string, text: string) => `<details><summary>${question}</summary><p>${text}</p></details>`, us = escapeHtml(address);
  const start = `mailto:?cc=${encodeURIComponent(address)}&subject=${encodeURIComponent("When can we meet?")}&body=${encodeURIComponent(`Hi all,\n\nwhen can you make it?\n\n${EXAMPLE}\n`)}`;
  return `${head(origin, "/email", "Find a meeting time by email: cc one address, get a poll \u00b7 Swish", `Cc ${address} on an email with a line like "${EXAMPLE}". You get a link where everyone taps the times they can make. No account, for you or for them.`, `<style>${widgetStyles}
main { max-width: 600px; } .say { background: var(--soft); border-radius: 10px; padding: 14px 16px; margin: 12px 0; overflow-wrap: anywhere; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; } summary { cursor: pointer; font-weight: 500; } details p { color: var(--muted); margin-top: 6px; }</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Find a time by email</h1>
  <p class="lede">For the committee, the choir or the book club that plans by email. Cc one address, and you get a link where everyone taps the times they can make. No account, for you or for them.</p>
  <h2>Write to your group as usual</h2>
  <p class="say"><b>Cc:</b> ${us}<br><br>Hi all, when can you make it?<br><br>${EXAMPLE}</p>
  <div class="hero-cta"><a class="btn" href="${escapeHtml(start)}">Start the email</a></div>
  <h2>Then</h2>
  <ol>
    <li>You get an answer in the same thread. Only you see it.</li>
    <li>Copy the first part and send it as a reply to all.</li>
    <li>Your private page shows who can come. Pick the time there, and it gives you a message for the group.</li>
  </ol>
  <h2>Questions</h2>
  ${q("How do I write the times?", "A day and a time for each, up to five, on a line that starts with \u201cwhen:\u201d. Like \u201ctue 6pm\u201d, \u201ctomorrow 18:30\u201d or \u201c2027-01-09 19:00\u201d.")}
  ${q("Which time zone?", "The one on your email's clock. Some email services don't say, and then it asks for a city. You can add one yourself: \u201cwhen: tue 6pm Berlin\u201d.")}
  ${q("Does it email the others?", "No. It only ever answers the person who wrote to it. When people reply to all, it gets those emails too and stays quiet, unless someone writes a new \u201cwhen:\u201d line.")}
  ${q("What does it keep?", 'The poll: your name, the subject as its title, and the times. Not your email address, and not the email. More in our <a href="/privacy">privacy page</a>.')}
  ${q("No answer?", "Look in your spam folder. It can't answer mailing lists, or email whose sender can't be checked. You can also <a href=\"/try\">make the poll in your browser</a>.")}
  ${footer}
</main></body></html>`;
}
