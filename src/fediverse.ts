// The Fediverse (Mastodon and others): mention @when@swish.vibe-research.net in a post, "@when board games fri 7pm, sat 2pm Berlin",
// and it answers in the thread with a poll link. Our domain is its own small server with this one account, so there is nothing to
// install and no account anywhere else. Off (404) until FEDIVERSE_KEY, an RSA private key, is set.
//
// Manners: it speaks only when asked, once per post, and never on public timelines. Mastodon adds "@when" to every reply in a
// thread by itself, so inside a thread with a poll it stays quiet unless the organizer settles it or a post opens with its name.
//
// The rules other servers follow: https://docs.joinmastodon.org/spec/activitypub/ and /spec/security/. We sign with the older
// "HTTP Signatures" draft, which every version still accepts.
import { cityZone } from "./cities";
import { looksLikeLink } from "./group-links";
import { footer, head, widgetStyles } from "./guides";
import { typedName } from "./names";
import { escapeHtml } from "./pages";
import { parseTimes, splitPlan, splitZone } from "./times";

export const FEDIVERSE_CLIENT = "fediverse"; // as links made here are counted in stats
const PUBLIC = "https://www.w3.org/ns/activitystreams#Public", AS = "https://www.w3.org/ns/activitystreams";
const AP = "application/activity+json", MAX_BODY = 200_000, HOUR = 3600000;
const EXAMPLE = "board games fri 7pm, sat 2pm";

export type FediverseRow = { id: string; mention: string; author: string; conversation: string | null; draft: string | null; group_plan_id: number | null; note: string | null };
export type FediverseDeps = {
  origin: string; key: string; now: number;
  safeUrl: (url: string) => boolean; // a public address we may contact
  allow: (what: "ip" | "author" | "server", who: string) => Promise<boolean>;
  timezoneOf: (actor: string) => Promise<string | null>;
  setTimezone: (actor: string, tz: string) => Promise<void>;
  newId: () => string;
  claim: (row: Pick<FediverseRow, "id" | "mention" | "author" | "conversation" | "draft">) => Promise<boolean>; // false: already answered
  update: (id: string, set: Partial<Pick<FediverseRow, "draft" | "group_plan_id" | "note">>) => Promise<void>;
  answered: (mention: string) => Promise<FediverseRow | null>;
  thread: (id: string | null, post: string | null, conversation: string | null, author: string) => Promise<FediverseRow | null>; // the closest poll, or question about one
  make: (server: string, actor: string, body: Record<string, unknown>) => Promise<{ planId: number; group_link: string; organizer_link: string; what: string; times: string[] }>;
  confirm: (planId: number, slot: number) => Promise<void>;
  cancel: (planId: number) => Promise<void>;
  plan: (planId: number) => Promise<{ what: string; status: string; times: string[]; final: string | null; link: string } | null>;
  problem: (err: unknown) => string | null; // what to tell someone, or null for a fault of ours
  defer: (p: Promise<unknown>) => void;
};

type Obj = Record<string, unknown>;
type Actor = { id: string; type: string; name: string; user: string; url: string; inbox: string; keyId: string; pem: string };
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const idOf = (v: unknown): string => str(v) || str(obj(v).id);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const hostOf = (u: string): string => { try { return new URL(u).host; } catch { return ""; } };
const json = (body: unknown, status = 200, type = AP) => new Response(JSON.stringify(body), { status, headers: { "content-type": `${type}; charset=utf-8`, vary: "accept", "access-control-allow-origin": "*" } });

// ---------- keys and signatures ----------

const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(Array.from(new Uint8Array(b as ArrayBuffer), (c) => String.fromCharCode(c)).join(""));
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s);
const digestOf = async (body: string) => "SHA-256=" + b64(await crypto.subtle.digest("SHA-256", utf8(body)));

let ours: { from: string; key: CryptoKey; pem: string } | null = null;
async function ourKey(secret: string) {
  if (ours?.from === secret) return ours;
  const key = await crypto.subtle.importKey("pkcs8", unb64(secret), RSA, true, ["sign"]);
  const { kty, n, e } = (await crypto.subtle.exportKey("jwk", key)) as JsonWebKey;
  const spki = (await crypto.subtle.exportKey("spki", await crypto.subtle.importKey("jwk", { kty, n, e }, RSA, true, ["verify"]))) as ArrayBuffer;
  return (ours = { from: secret, key, pem: `-----BEGIN PUBLIC KEY-----\n${b64(spki).match(/.{1,64}/g)!.join("\n")}\n-----END PUBLIC KEY-----\n` });
}

const me = (origin: string) => `${origin}/fediverse/when`;

// A signed request to another server. mastodon.social and others refuse unsigned reads too.
async function send(d: FediverseDeps, url: string, body?: string): Promise<Response> {
  const u = new URL(url), date = new Date().toUTCString(), method = body === undefined ? "get" : "post";
  const digest = body === undefined ? null : await digestOf(body);
  const lines = [`(request-target): ${method} ${u.pathname}${u.search}`, `host: ${u.host}`, `date: ${date}`, ...(digest ? [`digest: ${digest}`] : [])];
  const signature = b64(await crypto.subtle.sign(RSA.name, (await ourKey(d.key)).key, utf8(lines.join("\n"))));
  return fetch(url, {
    method: method.toUpperCase(), body, redirect: "manual", signal: AbortSignal.timeout(8000),
    headers: { date, accept: AP, "user-agent": `Swish/1.0 (+${d.origin}/fediverse)`, ...(digest ? { digest, "content-type": AP } : {}),
      signature: `keyId="${me(d.origin)}#main-key",algorithm="rsa-sha256",headers="(request-target) host date${digest ? " digest" : ""}",signature="${signature}"` },
  });
}

// Reads at most MAX_BODY bytes, whatever the other side says or sends.
async function limited(from: Request | Response): Promise<string | null> {
  if (Number(from.headers.get("content-length")) > MAX_BODY) return null;
  const body = from.body as ReadableStream<Uint8Array> | null;
  if (!body) return "";
  const reader = body.getReader(), out = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + out.decode();
    if ((size += value.length) > MAX_BODY) return null;
    text += out.decode(value, { stream: true });
  }
}

async function readActor(d: FediverseDeps, id: string): Promise<Actor | null> {
  if (!d.safeUrl(id)) return null;
  try {
    const r = await send(d, id);
    if (r.status !== 200) return null;
    const a = obj(JSON.parse((await limited(r)) ?? "null")), key = list(a.publicKey).map(obj).find((k) => str(k.owner) === id);
    const inbox = str(a.inbox), url = list(a.url).map((u) => str(u) || str(obj(u).href)).find((u) => /^https?:\/\//.test(u) && hostOf(u)) ?? id;
    // The profile has to be the one we asked for, and its inbox on the same server.
    if (a.id !== id || !key || hostOf(inbox) !== hostOf(id) || !d.safeUrl(inbox)) return null;
    return { id, type: str(a.type), name: str(a.name).replace(/:\w+:/g, " "), user: str(a.preferredUsername).replace(/[^\w.-]/g, "").slice(0, 60) || "friend", url, inbox, keyId: str(key.id), pem: str(key.publicKeyPem) };
  } catch { return null; }
}

// Who sent this, proved by their signature over the address, the date and the body. null if it isn't proved.
async function sender(req: Request, raw: string, actorId: string, d: FediverseDeps): Promise<Actor | null> {
  const s = Object.fromEntries([...(req.headers.get("signature") ?? "").matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const names = (s.headers ?? "").toLowerCase().split(" "), date = Date.parse(req.headers.get("date") ?? "");
  if (!s.keyId || !s.signature || !["(request-target)", "host", "date", "digest"].every((h) => names.includes(h))) return null;
  if (!(Math.abs(d.now - date) < HOUR) || hostOf(s.keyId) !== hostOf(actorId)) return null;
  const digest = (req.headers.get("digest") ?? "").split(",").map((x) => x.trim()).find((x) => /^sha-256=/i.test(x));
  if (!digest || digest.slice(8) !== (await digestOf(raw)).slice(8)) return null;
  const actor = await readActor(d, actorId);
  if (!actor || actor.keyId !== s.keyId) return null;
  const url = new URL(req.url);
  const text = names.map((h) => `${h}: ${h === "(request-target)" ? `post ${url.pathname}${url.search}` : h === "host" ? url.host : req.headers.get(h) ?? ""}`).join("\n");
  try {
    const key = await crypto.subtle.importKey("spki", unb64(actor.pem), RSA, false, ["verify"]);
    return (await crypto.subtle.verify(RSA.name, key, unb64(s.signature), utf8(text))) ? actor : null;
  } catch { return null; }
}

// ---------- what we say ----------

const p = (...lines: string[]) => lines.map((l) => `<p>${l}</p>`).join("");
const anchor = (url: string) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`;

function note(d: FediverseDeps, to: Actor, id: string, replyTo: string, conversation: string | null, content: string, open: boolean): Obj {
  const hello = `<span class="h-card"><a href="${escapeHtml(to.url)}" class="u-url mention">@<span>${escapeHtml(to.user)}</span></a></span>`;
  const url = `${d.origin}/fediverse/notes/${id}`;
  return { "@context": AS, id: url, type: "Note", url, attributedTo: me(d.origin), inReplyTo: replyTo, to: [to.id], cc: open ? [PUBLIC] : [],
    published: new Date(d.now).toISOString().replace(/\.\d+/, ""), content: content.replace("<p>", () => `<p>${hello} `),
    tag: [{ type: "Mention", href: to.id, name: `@${to.user}@${hostOf(to.id)}` }], ...(conversation ? { conversation } : {}) };
}

async function deliver(d: FediverseDeps, to: Actor, activity: Obj): Promise<void> {
  const body = JSON.stringify({ "@context": AS, ...activity });
  for (const wait of [0, 3000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await send(d, to.inbox, body);
      if (r.ok) return;
      console.error(`fediverse: ${hostOf(to.inbox)} answered ${r.status}`);
      if (r.status < 500 && r.status !== 429) return;
    } catch (err) { console.error(`fediverse: ${hostOf(to.inbox)} ${(err as Error).name}`); }
  }
}
const post = (d: FediverseDeps, to: Actor, n: Obj) => {
  const { "@context": _, ...object } = n;
  return deliver(d, to, { id: `${n.id}/create`, type: "Create", actor: me(d.origin), to: n.to, cc: n.cc, published: n.published, object });
};

// ---------- what they say ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (html: string) => html.slice(0, 20000).replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]*>/g, "")
  .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (all, dec, hex, name) => (name ? ENTITIES[name.toLowerCase()] ?? all : String.fromCodePoint(Math.min(0x10ffff, dec ? Number(dec) : parseInt(hex, 16)))));

// The words after our name. opens: the post starts with it, rather than with someone else's or with a sentence.
// carried: other people's names come first, which is also how apps fill in a reply.
function spoken(text: string, host: string): { rest: string; opens: boolean; carried: boolean } | null {
  const us = `@when(?:@${host.replace(/[.]/g, "\\.")})?(?![\\w@-])`;
  const names = text.match(/^\s*(?:@[\w.-]+(?:@[\w.:-]+)?[\s,:]*)+/)?.[0] ?? "";
  if (new RegExp(us, "i").test(names)) {
    const opens = new RegExp(`^\\s*${us}`, "i").test(names);
    return { rest: text.slice(names.length), opens, carried: !opens };
  }
  const m = text.match(new RegExp(us, "i"));
  return m ? { rest: text.slice(m.index! + m[0].length), opens: false, carried: false } : null;
}

const ZONES = Intl.supportedValuesOf("timeZone");
function zoneNamed(text: string): string | null {
  const t = text.trim().replace(/^in\s+/i, "").replace(/\s+time$/i, "").replace(/[.!?]+$/, "");
  return /^utc$/i.test(t) ? "UTC" : cityZone(t, ZONES);
}

type Ask = { what: string; times: string; zone: string | null; place: string | null };
// "board games fri 7pm, sat 2pm Berlin": the first line has it all, or the whole post does.
function readAsk(rest: string): Ask | null {
  const clean = rest.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "$1");
  for (const text of [clean.trim().split("\n")[0], clean]) {
    const line = text.replace(/\s+/g, " ").trim().replace(/[.!?\s]+$/, "");
    const { rest: said, timezone } = splitZone(line), { what, times } = splitPlan(said);
    if (!times) continue;
    const tail = timezone ? null : times.match(/^(.*(?:\d|[ap]m|noon|midnight))[\s,(]+(?!(?:[ap]m|and|noon|midnight)\b)([\p{L}][\p{L} .'_-]*)\)?$/iu);
    return { what: what.slice(0, 120), times: tail ? tail[1] : times, zone: timezone ?? (tail ? zoneNamed(tail[2]) : null), place: tail ? tail[2].slice(0, 60) : null };
  }
  return null;
}

// ---------- the inbox ----------

export async function handleInbox(req: Request, d: FediverseDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "POST only." }, 405);
  const raw = await limited(req);
  if (raw === null) return json({ error: "Too long." }, 413);
  let a: Obj;
  try { a = obj(JSON.parse(raw)); } catch { return json({ error: "Not JSON." }, 400); }
  const o = obj(a.object), actorId = idOf(a.actor), done = () => new Response(null, { status: 202 });

  // Most of what servers send isn't for us (every deleted account, for one). Drop it before doing any work.
  const deleted = a.type === "Delete" ? await d.answered(idOf(a.object)) : null;
  const mentioned = a.type === "Create" && o.type === "Note" && list(o.tag).map(obj).some((t) => t.type === "Mention" && t.href === me(d.origin));
  if (!mentioned && !deleted && !(a.type === "Follow" && idOf(a.object) === me(d.origin))) return done();
  if (!(await d.allow("ip", req.headers.get("cf-connecting-ip") ?? ""))) return json({ error: "Too many requests." }, 429);

  const from = await sender(req, raw, actorId, d);
  if (!from) return json({ error: "The signature doesn't match the sender." }, 401);
  if (a.type === "Follow") { d.defer(deliver(d, from, { id: `${me(d.origin)}#accept-${d.newId()}`, type: "Accept", actor: me(d.origin), object: { id: str(a.id), type: "Follow", actor: from.id, object: me(d.origin) } })); return done(); }
  if (deleted) {
    if (deleted.author === from.id) await takeBack(d, from, deleted);
    return done();
  }
  if (idOf(o.attributedTo) !== from.id || hostOf(str(o.id)) !== hostOf(from.id)) return json({ error: "Not the sender's own post." }, 401);
  // Two bots answering each other would never stop.
  if (from.type === "Service" || from.type === "Application") return done();
  await answer(d, from, o);
  return done();
}

async function takeBack(d: FediverseDeps, from: Actor, row: FediverseRow): Promise<void> {
  if (row.group_plan_id !== null && (await d.plan(row.group_plan_id))?.status === "open") await d.cancel(row.group_plan_id);
  await d.update(row.id, { note: null, draft: null });
  const id = `${d.origin}/fediverse/notes/${row.id}`;
  if (row.note) d.defer(deliver(d, from, { id: `${id}/delete`, type: "Delete", actor: me(d.origin), to: [PUBLIC], object: { id, type: "Tombstone" } }));
}

async function answer(d: FediverseDeps, from: Actor, o: Obj): Promise<void> {
  const heard = spoken(plain(str(o.content)), new URL(d.origin).hostname);
  if (!heard) return;
  const reply = idOf(o.inReplyTo) || null, conversation = str(o.conversation).slice(0, 500) || null, postId = str(o.id);
  const ourId = reply?.startsWith(`${d.origin}/fediverse/notes/`) ? reply.split("/").pop()!.replace(/p$/, "") : null;
  const row = await d.thread(ourId, reply, conversation, from.id), mine = row?.author === from.id;
  const open = [...list(o.to), ...list(o.cc)].some((t) => t === PUBLIC || t === "as:Public");
  const rest = heard.rest.trim();

  // Sends one answer to this post. The claim makes sure a post delivered twice is answered once.
  const say = async (content: string, shown: boolean, set: { draft?: string; planId?: number } = {}) => {
    const id = d.newId();
    if (!(await d.claim({ id, mention: postId, author: from.id, conversation, draft: set.draft ?? null }))) return;
    if (!(await allowed())) return;
    const n = note(d, from, shown ? id : id + "p", postId, conversation, content, shown);
    if (shown || set.planId) await d.update(id, { ...(shown ? { note: JSON.stringify(n) } : {}), ...(set.planId ? { group_plan_id: set.planId } : {}) });
    d.defer(post(d, from, n));
  };
  const allowed = async () => (await d.allow("author", from.id)) && (await d.allow("server", hostOf(from.id)));

  if (row && mine && row.group_plan_id !== null) {
    const pick = rest.match(/^confirm\s*#?(\d{1,2})\b/i);
    if (pick || /^cancel\b/i.test(rest)) {
      const plan = await d.plan(row.group_plan_id);
      if (!plan) return;
      const shown = open && !!row.note;
      if (plan.status !== "open") return say(p(`${escapeHtml(plan.what)} is already ${plan.status === "confirmed" ? "settled" : "cancelled"}.`), false);
      if (!pick) { await d.cancel(row.group_plan_id); return say(p(`${escapeHtml(plan.what)} is cancelled.`), shown, { planId: row.group_plan_id }); }
      const slot = Number(pick[1]) - 1;
      if (slot < 0 || slot >= plan.times.length) return say(p(`Pick a time from 1 to ${plan.times.length}, like "@when confirm 1".`), false);
      try { await d.confirm(row.group_plan_id, slot); } catch (err) {
        const why = d.problem(err);
        if (why === null) throw err;
        return say(p(escapeHtml(why)), false);
      }
      const now = (await d.plan(row.group_plan_id))!;
      return say(p(`${escapeHtml(now.what)} is on: ${escapeHtml(now.final ?? now.times[slot])}`, `Details and a calendar file: ${anchor(now.link)}`), shown, { planId: row.group_plan_id });
    }
  }

  // The answer to "Which city?": the poll then goes under the post that first asked for it.
  if (row && mine && row.draft !== null && row.group_plan_id === null && !readAsk(rest)) {
    const zone = zoneNamed(rest);
    if (!zone) return say(p(`I don't know "${escapeHtml(rest.slice(0, 60))}". Try a big city in the same time zone, like Berlin or Chicago.`), false, { draft: row.draft });
    const first = JSON.parse(row.draft.split("\n").pop()!) as { post: string; open: boolean }, asked = await d.answered(first.post), own = d.newId();
    if (!asked || asked.group_plan_id !== null) return;
    if (!(await d.claim({ id: own, mention: postId, author: from.id, conversation, draft: null })) || !(await allowed())) return;
    await d.setTimezone(from.id, zone);
    return make(d, from, { ...readAsk(row.draft)!, zone }, { ...first, id: asked.id, own }, conversation);
  }

  // In a thread with a poll, only a post that opens with our name is a new request, and never one that answers us.
  const asking = row && mine && row.group_plan_id === null;
  if (row && !asking && (ourId || !heard.opens)) return;
  const ask = readAsk(rest);
  if (!ask) {
    if (heard.opens) await say(p(`Say what and when, like: "@when ${EXAMPLE} Berlin". I'll post a link where everyone taps the times they can make.`), false);
    return;
  }
  if (looksLikeLink(ask.what)) return say(p("I can't put a link in a poll. Use plain words for the plan."), false);
  const zone = ask.zone ?? (await d.timezoneOf(from.id));
  if (ask.place && !ask.zone) return say(p(`I don't know the place "${escapeHtml(ask.place)}". Try a big city in the same time zone, like Berlin or Chicago.`), false);
  try { parseTimes(ask.times, zone ?? "UTC", d.now); } catch (err) { return say(p(escapeHtml((err as Error).message)), false); }
  const id = d.newId();
  if (!zone) {
    const draft = `${ask.what} ${ask.times}\n${JSON.stringify({ post: postId, open })}`;
    return say(p(`Which city are your times in? Answer with a big one nearby, like "@when Berlin". I'll remember it.`), false, { draft });
  }
  if (!(await d.claim({ id, mention: postId, author: from.id, conversation, draft: null })) || !(await allowed())) return;
  if (ask.zone) await d.setTimezone(from.id, zone);
  return make(d, from, { ...ask, zone }, { post: postId, id, own: id, open }, conversation);
}

// Makes the poll, posts it in the thread (id) and sends the organizer their private link (own). Both posts lead back to the poll.
async function make(d: FediverseDeps, from: Actor, ask: Ask & { zone: string }, at: { post: string; id: string; own: string; open: boolean }, conversation: string | null): Promise<void> {
  const what = ask.what ? ask.what[0].toLocaleUpperCase() + ask.what.slice(1) : "Hanging out", hint = (text: string) => post(d, from, note(d, from, at.own + "p", at.post, conversation, p(text), false));
  let made: Awaited<ReturnType<FediverseDeps["make"]>>;
  try {
    made = await d.make(hostOf(from.id), from.id, { name: typedName([from.name, from.user], "A friend"), what, times: parseTimes(ask.times, ask.zone, d.now), timezone: ask.zone });
  } catch (err) {
    const why = d.problem(err);
    if (why === null) console.error(err);
    return d.defer(hint(escapeHtml(why ?? "Something went wrong making that poll. Try again in a few minutes.")));
  }
  const n = note(d, from, at.id, at.post, conversation, p(`${escapeHtml(made.what)}: which times can you make?`, made.times.map((t, i) => `${i + 1}. ${escapeHtml(t)}`).join("<br>"),
    `Tap yours, no account needed: ${anchor(made.group_link)}`), true);
  const own = `See who can come and settle it on your private page, or answer "@when confirm 1": ${anchor(made.organizer_link)}`;
  const text = at.open ? p("This part is only for you.", own, "Boost my post so your followers see the poll. Anyone who sees it can answer.")
    : p(`${escapeHtml(made.what)}: your poll is ready. Your post wasn't public, so only you can see this. Send people this link: ${anchor(made.group_link)}`, `${own} Keep that one to yourself.`);
  if (at.own !== at.id) await d.update(at.own, { group_plan_id: made.planId });
  await d.update(at.id, { group_plan_id: made.planId, draft: null, ...(at.open ? { note: JSON.stringify(n) } : {}) });
  // One after the other, so the thread shows them in order.
  d.defer((async () => { if (at.open) await post(d, from, n); await post(d, from, note(d, from, at.own + "p", at.post, conversation, text, false)); })());
}

// ---------- what other servers and people can look up ----------

export async function handleFediverseGet(url: URL, wantsPage: boolean, d: Pick<FediverseDeps, "origin" | "key"> & { noteFor: (id: string) => Promise<{ note: string; link: string | null } | null> }): Promise<Response | null> {
  const { origin } = d, id = me(origin), host = new URL(origin).hostname, path = url.pathname, go = (to: string) => new Response(null, { status: 302, headers: { location: to, vary: "accept" } });
  if (path === "/.well-known/webfinger") {
    const who = url.searchParams.get("resource");
    if (!who) return json({ error: '"resource" is required.' }, 400);
    if (who !== id && who.toLowerCase().replace(/^acct:@?/, "") !== `when@${host}`) return json({ error: "Not found." }, 404);
    return json({ subject: `acct:when@${host}`, aliases: [id, `${origin}/fediverse`], links: [{ rel: "http://webfinger.net/rel/profile-page", type: "text/html", href: `${origin}/fediverse` }, { rel: "self", type: AP, href: id }] }, 200, "application/jrd+json");
  }
  if (path === "/.well-known/nodeinfo") return json({ links: [{ rel: "http://nodeinfo.diaspora.software/ns/schema/2.1", href: `${origin}/nodeinfo/2.1` }] }, 200, "application/json");
  if (path === "/nodeinfo/2.1") {
    return json({ version: "2.1", software: { name: "swish", version: "1.0.0", repository: "https://github.com/Clamepending/swish", homepage: origin }, protocols: ["activitypub"],
      services: { inbound: [], outbound: [] }, openRegistrations: false, usage: { users: { total: 1 } }, metadata: {} }, 200, "application/json");
  }
  if (path === "/fediverse/when") {
    if (wantsPage) return go("/fediverse");
    return json({ "@context": [AS, "https://w3id.org/security/v1", { toot: "http://joinmastodon.org/ns#", discoverable: "toot:discoverable" }], id, type: "Service", preferredUsername: "when", name: "When? by Swish",
      summary: p(`A bot that finds a time. Mention me: "@when ${EXAMPLE} Berlin". I answer with a link where everyone taps the times they can make, no account needed.`, "I only speak when asked."),
      url: `${origin}/fediverse`, inbox: `${origin}/fediverse/inbox`, outbox: `${origin}/fediverse/outbox`, followers: `${origin}/fediverse/followers`, following: `${origin}/fediverse/following`,
      endpoints: { sharedInbox: `${origin}/fediverse/inbox` }, icon: { type: "Image", mediaType: "image/png", url: `${origin}/apple-touch-icon.png` }, manuallyApprovesFollowers: false, discoverable: true, published: "2026-12-24T00:00:00Z",
      publicKey: { id: `${id}#main-key`, owner: id, publicKeyPem: (await ourKey(d.key)).pem } });
  }
  if (/^\/fediverse\/(outbox|followers|following)$/.test(path)) return json({ "@context": AS, id: origin + path, type: "OrderedCollection", totalItems: 0, orderedItems: [] });
  const n = path.match(/^\/fediverse\/notes\/([0-9a-f]{16})$/);
  if (n) {
    const found = await d.noteFor(n[1]);
    if (!found) return json({ error: "Not found." }, 404);
    return wantsPage ? go(found.link ?? "/fediverse") : new Response(found.note, { headers: { "content-type": `${AP}; charset=utf-8`, vary: "accept", "access-control-allow-origin": "*" } });
  }
  return null;
}

const TITLE = "Find a time on Mastodon: mention one account, get a poll in the thread";
export function fediversePage(origin: string): string {
  const handle = `@when@${new URL(origin).hostname}`;
  const q = (question: string, text: string) => `<details><summary>${question}</summary><p>${text}</p></details>`;
  return `${head(origin, "/fediverse", `${TITLE} \u00b7 Swish`, "Mention @when in a Mastodon post with a plan and a few times. It answers in the thread with a link where everyone taps the times they can make. Nothing to install or sign up for.", `<style>${widgetStyles}
main { max-width: 600px; } .say { background: var(--soft); border-radius: 10px; padding: 14px 16px; margin: 12px 0; overflow-wrap: anywhere; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; } summary { cursor: pointer; font-weight: 500; } details p { color: var(--muted); margin-top: 6px; }</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Find a time on Mastodon</h1>
  <p class="lede">Mention one account in your post. It answers in the thread with a link where everyone taps the times they can make. Nothing to install or sign up for.</p>
  <h2>Post this, with your own plan</h2>
  <p class="say">${handle} ${EXAMPLE} Berlin</p>
  <p>The city at the end says whose time zone you mean. You only need it the first time. Works from Mastodon and other apps on the Fediverse.</p>
  <h2>Then</h2>
  <ol>
    <li>It answers in the thread with the times and the link. Boost that post so your followers see it.</li>
    <li>It sends you a private link too. That page shows who can come.</li>
    <li>To settle it, reply <b>@when confirm 2</b>, with the number of the time. <b>@when cancel</b> calls it off.</li>
  </ol>
  <h2>Questions</h2>
  ${q("Who can answer?", "Anyone who sees the link. In a public thread, that's anyone.")}
  ${q("Will it post on its own?", "No. It speaks only when a post asks it to, once per post. Its answers show in the thread, not on public timelines. It doesn't boost or follow anyone.")}
  ${q("What if I delete my post?", "The poll is cancelled, and it deletes its answer.")}
  ${q("What if my post isn't public?", "Then it answers only you, with a link to pass on.")}
  ${footer}
</main></body></html>`;
}
