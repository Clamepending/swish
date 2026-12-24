import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, createSign, createVerify, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { BASE, PROD_BASE, api } from "./helpers.mjs";

// @when@swish...: mention it on Mastodon and it answers in the thread with a poll. Here a small server plays Mastodon: it has
// people with keys, signs what it sends, and checks the signature on everything it gets, as the real one does.
const AP = "application/activity+json", PUBLIC = "https://www.w3.org/ns/activitystreams#Public";
let server, there, n = 0, me, posts = [], fetched = [];
const people = new Map();
const get = (path, base = BASE, accept = AP) => fetch(base + path, { headers: { accept }, redirect: "manual" });

function checkSignature(req, body) {
  const s = Object.fromEntries([...(req.headers.signature ?? "").matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  if (s.keyId !== me.publicKey.id) return false;
  const signed = s.headers.split(" ");
  for (const h of ["(request-target)", "host", "date", ...(req.method === "POST" ? ["digest"] : [])]) if (!signed.includes(h)) return false;
  if (req.method === "POST" && req.headers.digest !== "SHA-256=" + createHash("sha256").update(body).digest("base64")) return false;
  if (Math.abs(new Date(req.headers.date) - Date.now()) > 60000) return false;
  const text = signed.map((h) => `${h}: ${h === "(request-target)" ? `${req.method.toLowerCase()} ${req.url}` : req.headers[h]}`).join("\n");
  return createVerify("sha256").update(text).verify(me.publicKey.publicKeyPem, s.signature, "base64");
}

before(async () => {
  me = await (await get("/fediverse/when")).json();
  server = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const ok = checkSignature(req, body), who = people.get(req.url.split("/")[2]);
    if (req.method === "GET") fetched.push(req.url);
    // Like mastodon.social, which refuses unsigned reads.
    if (!ok) { res.writeHead(401); return res.end("{}"); }
    if (req.method === "POST") { posts.push({ to: who.name, activity: JSON.parse(body) }); res.writeHead(202); return res.end(); }
    if (!who) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": AP }); res.end(JSON.stringify(who.doc));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  there = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function person(name, extra = {}) {
  const user = `u${++n}`, id = `${there}/users/${user}`, keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const p = { name: user, id, keys, doc: { id, type: "Person", preferredUsername: user, name, url: `${there}/@${user}`, inbox: `${id}/inbox`,
    publicKey: { id: `${id}#main-key`, owner: id, publicKeyPem: keys.publicKey.export({ format: "pem", type: "spki" }) }, ...extra } };
  people.set(user, p);
  return p;
}
async function deliver(from, activity, { date = new Date().toUTCString(), tamper, key = from.keys, keyId = `${from.id}#main-key`, sign = "(request-target) host date digest content-type", path = "/fediverse/inbox", base = BASE } = {}) {
  const body = JSON.stringify(activity), h = { host: new URL(me.id).host, date, digest: "SHA-256=" + createHash("sha256").update(body).digest("base64"), "content-type": AP };
  const text = sign.split(" ").map((k) => `${k}: ${k === "(request-target)" ? `post ${path}` : h[k]}`).join("\n");
  const signature = createSign("sha256").update(text).sign(key.privateKey, "base64");
  const { host, ...headers } = h;
  return fetch(base + path, { method: "POST", headers: { ...headers, "cf-connecting-ip": `10.95.${n % 250}.${(++n % 250) + 1}`, signature: `keyId="${keyId}",algorithm="rsa-sha256",headers="${sign}",signature="${signature}"` }, body: tamper ? tamper(body) : body });
}
const at = '<span class="h-card" translate="no"><a href="https://swish.vibe-research.net/fediverse" class="u-url mention">@<span>when</span></a></span>';
const other = (p) => `<span class="h-card" translate="no"><a href="${p.doc.url}" class="u-url mention">@<span>${p.name}</span></a></span>`;
function post(from, html, { to = [PUBLIC], cc = [me.id], reply = null, conversation, tag = [{ type: "Mention", href: me.id, name: "@when@swish.vibe-research.net" }] } = {}) {
  const id = `${from.id}/statuses/${++n}`;
  return { "@context": "https://www.w3.org/ns/activitystreams", id: id + "/activity", type: "Create", actor: from.id, to, cc,
    object: { id, type: "Note", attributedTo: from.id, inReplyTo: reply, content: html, to, cc, tag, conversation: conversation ?? `tag:there,${n}`, published: new Date().toISOString() } };
}
const said = async (from, html, o) => { const a = post(from, html, o), r = await deliver(from, a); assert.equal(r.status, 202, await r.text()); return a.object; };
const got = (p) => posts.filter((x) => x.to === p.name).map((x) => x.activity);
async function wait(p, count) { for (let i = 0; i < 100 && got(p).length < count; i++) await new Promise((r) => setTimeout(r, 30)); await new Promise((r) => setTimeout(r, 60)); assert.equal(got(p).length, count, JSON.stringify(got(p).map((a) => a.object.content))); return got(p); }
const quiet = async (p, count = 0) => { await new Promise((r) => setTimeout(r, 250)); assert.equal(got(p).length, count, JSON.stringify(got(p).map((a) => a.object.content))); };
const words = (html) => html.replace(/<br>|<\/p>/g, "\n").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const isPublic = (a) => [...a.object.to, ...a.object.cc].includes(PUBLIC);
const token = (a) => a.object.content.match(/\/g\/([0-9a-f]{32})/)[1];

test("off without its key: no account, no page, nothing in the sitemap", async () => {
  for (const p of ["/fediverse", "/fediverse/when", "/fediverse/notes/0123456789abcdef", "/.well-known/nodeinfo", "/.well-known/webfinger?resource=acct:when@swish.vibe-research.net"]) assert.equal((await get(p, PROD_BASE)).status, 404, p);
  assert.equal((await fetch(PROD_BASE + "/fediverse/inbox", { method: "POST", body: "{}" })).status, 404);
  assert.ok(!(await (await fetch(PROD_BASE + "/sitemap.xml")).text()).includes("/fediverse"));
});

test("other servers can look it up: a bot, with a key, an inbox and nothing in its outbox", async () => {
  const finger = await (await get(`/.well-known/webfinger?resource=${encodeURIComponent("acct:When@swish.vibe-research.net")}`)).json();
  assert.equal(finger.subject, "acct:when@swish.vibe-research.net");
  assert.equal(finger.links.find((l) => l.rel === "self" && l.type === AP).href, me.id);
  assert.equal((await get("/.well-known/webfinger?resource=acct:someone@swish.vibe-research.net")).status, 404);
  assert.equal((await get("/.well-known/webfinger")).status, 400);
  assert.deepEqual([me.type, me.preferredUsername, me.publicKey.owner], ["Service", "when", me.id]);
  assert.match(me.publicKey.publicKeyPem, /^-----BEGIN PUBLIC KEY-----\n/);
  assert.ok(!JSON.stringify(me).includes("PRIVATE"));
  for (const c of ["outbox", "followers", "following"]) assert.equal((await (await get(new URL(me[c]).pathname)).json()).totalItems, 0);
  const info = await (await get(new URL((await (await get("/.well-known/nodeinfo")).json()).links[0].href).pathname)).json();
  assert.equal(info.software.name, "swish");
  assert.deepEqual(info.protocols, ["activitypub"]);
  assert.equal((await get("/fediverse/when", BASE, "text/html")).headers.get("location"), "/fediverse", "people get the page");
});

test("a mention with times gets a poll in the thread, and its author a private message with their own link", async () => {
  const maya = person("Maya :blobcat:");
  const asked = await said(maya, `<p>${at} board games fri 7pm, sat 2pm Berlin</p><p>Who&#39;s in? <a href="${there}/tags/ttrpg" class="mention hashtag">#<span>ttrpg</span></a></p>`);
  const [reply, dm] = await wait(maya, 2);
  assert.deepEqual([reply.type, reply.actor, reply.object.inReplyTo, reply.object.attributedTo], ["Create", me.id, asked.id, me.id]);
  assert.deepEqual([reply.object.to, reply.object.cc], [[maya.id], [PUBLIC]], "in the thread, but not on public timelines");
  assert.deepEqual(reply.object.tag, [{ type: "Mention", href: maya.id, name: `@${maya.name}@${new URL(there).host}` }]);
  const text = words(reply.object.content);
  assert.match(text, /^@u\d+ Board games: which times can you make\?/);
  assert.match(text, /1\. Fri, .* 7:00\sPM.*\n2\. Sat, .* 2:00\sPM/);
  assert.ok(!reply.object.content.includes("#organizer="));
  // The poll is an ordinary group link, in Maya's name.
  const plan = (await api("GET", `/api/g/${token(reply)}`)).data;
  assert.equal(plan.title ?? plan.plan?.title, "Board games");
  assert.match(JSON.stringify(plan), /"Maya blobcat"|"Maya"/);
  assert.ok(!isPublic(dm));
  assert.deepEqual([dm.object.to, dm.object.cc], [[maya.id], []]);
  const link = words(dm.object.content).match(/\S+#organizer=[0-9a-f]{32}/)[0];
  assert.equal((await api("POST", "/api/group-links/check", { body: { organizer_link: link } })).status, 200);
  // Any server showing the thread can read the reply at its own address; nobody can read the private one.
  const read = await get(new URL(reply.object.id).pathname);
  assert.match(read.headers.get("content-type"), /activity\+json/);
  assert.deepEqual((await read.json()).content, reply.object.content);
  assert.equal((await get(new URL(dm.object.id).pathname)).status, 404);
  assert.match((await get(new URL(reply.object.id).pathname, BASE, "text/html")).headers.get("location"), new RegExp(`/g/${token(reply)}$`));
  // The same delivery twice makes one poll.
  await deliver(maya, { ...post(maya, ""), object: asked });
  await quiet(maya, 2);
});

test("it asks for a time zone once, privately, then remembers it", async () => {
  const jo = person("Jo"), asked = await said(jo, `<p>${at} tea tomorrow 4pm</p>`);
  const [q] = await wait(jo, 1);
  assert.ok(!isPublic(q));
  assert.match(words(q.object.content), /Which city/);
  const place = await said(jo, `<p>${at} Atlantis</p>`, { reply: q.object.id, to: [me.id], cc: [], conversation: asked.conversation });
  assert.match(words((await wait(jo, 2))[1].object.content), /don't know .*Atlantis/);
  assert.ok(place);
  await said(jo, `<p>${at} Lisbon</p>`, { reply: q.object.id, to: [me.id], cc: [], conversation: asked.conversation });
  const all = await wait(jo, 4);
  assert.equal(all[2].object.inReplyTo, asked.id, "the poll goes under the post that asked for it");
  assert.ok(isPublic(all[2]));
  assert.match(words(all[2].object.content), /4:00\sPM/);
  // It's a poll like any other: readable at its address, settled from the thread, and the city given twice doesn't make another.
  assert.equal((await get(new URL(all[2].object.id).pathname)).status, 200);
  assert.equal(new Set(all.map((a) => a.object.id)).size, 4, "servers drop a post whose address they already have");
  await said(jo, `<p>${at} Lisbon</p>`, { reply: all[1].object.id, to: [me.id], cc: [], conversation: asked.conversation });
  await quiet(jo, 4);
  await said(jo, `<p>${at} confirm 1</p>`, { reply: all[2].object.id, conversation: asked.conversation });
  assert.match(words((await wait(jo, 5))[4].object.content), /Tea is on/);
  await said(jo, `<p>${at} soup sat noon</p>`);
  assert.match(words((await wait(jo, 7))[5].object.content), /Soup.*\n1\. Sat, .* 12:00\sPM/);
});

test("it stays out of the conversation: replies that carry the mention along, bots, and posts that only talk about it", async () => {
  const maya = person("Maya"), sam = person("Sam"), bot = person("Bot", { type: "Service" });
  const asked = await said(maya, `<p>${at} hike sat 9am London</p>`), [reply] = await wait(maya, 2), o = { conversation: asked.conversation };
  // Mastodon puts @when in front of every answer to our post.
  await said(sam, `<p>${at} ${other(maya)} sat 9am works for me!</p>`, { ...o, reply: reply.object.id });
  await said(sam, `<p>${other(maya)} ${at} or sun 10am London?</p>`, { ...o, reply: asked.id });
  await said(sam, `<p>${at} confirm 1</p>`, { ...o, reply: reply.object.id });
  await said(sam, `<p>You could ask ${at} for that</p>`);
  await said(bot, `<p>${at} spam fri 7pm London</p>`);
  await said(sam, `<p>hello</p>`, { tag: [], cc: [] });
  await quiet(sam); await quiet(bot); await quiet(maya, 2);
  assert.equal((await api("GET", `/api/g/${token(reply)}`)).data.status ?? "open", "open", "only the organizer settles it");
  // Asked by name in the same thread, it does answer.
  await said(sam, `<p>${at} lunch after, sat 1pm London</p>`, { ...o, reply: asked.id });
  await wait(sam, 2);
});

test("the organizer settles it in the thread, without anyone's name being posted", async () => {
  const maya = person("Maya"), asked = await said(maya, `<p>${at} hike sat 9am, sun 10am London</p>`), [reply] = await wait(maya, 2), o = { conversation: asked.conversation };
  await api("POST", `/api/g/${token(reply)}/answer`, { body: { name: "Priya", available: [1] } });
  await said(maya, `<p>${at} confirm 7</p>`, { ...o, reply: reply.object.id });
  assert.match(words((await wait(maya, 3))[2].object.content), /1 to 2/);
  const chosen = await said(maya, `<p>${at} confirm 2</p>`, { ...o, reply: reply.object.id });
  const on = (await wait(maya, 4))[3];
  assert.ok(isPublic(on));
  assert.equal(on.object.inReplyTo, chosen.id);
  assert.match(words(on.object.content), /Hike is on: Sun, .* 10:00\sAM/);
  assert.ok(!/Priya/.test(on.object.content));
  assert.match(JSON.stringify((await api("GET", `/api/g/${token(reply)}`)).data), /"confirmed"/);
  await said(maya, `<p>${at} confirm 1</p>`, { ...o, reply: reply.object.id });
  assert.match(words((await wait(maya, 5))[4].object.content), /already/);
});

test("deleting the post that asked takes our reply and the poll away; cancel works too", async () => {
  const maya = person("Maya"), sam = person("Sam"), asked = await said(maya, `<p>${at} hike sat 9am London</p>`), [reply] = await wait(maya, 2);
  const del = (from) => deliver(from, { id: asked.id + "#delete", type: "Delete", actor: from.id, to: [PUBLIC], object: { id: asked.id, type: "Tombstone" } });
  assert.equal((await del(sam)).status, 202);
  await quiet(maya, 2);
  assert.equal((await del(maya)).status, 202);
  const gone = (await wait(maya, 3))[2];
  assert.deepEqual([gone.type, gone.object.id, gone.object.type], ["Delete", reply.object.id, "Tombstone"]);
  assert.equal((await get(new URL(reply.object.id).pathname)).status, 404);
  assert.match(JSON.stringify((await api("GET", `/api/g/${token(reply)}`)).data), /"cancelled"/);

  const again = await said(maya, `<p>${at} hike sun 9am London</p>`), poll = (await wait(maya, 5))[3];
  await said(maya, `<p>${at} cancel</p>`, { reply: poll.object.id, conversation: again.conversation });
  assert.match(words((await wait(maya, 6))[5].object.content), /cancelled/);
});

test("a post for followers or one person gets a private answer only, and mistakes get a private hint", async () => {
  const maya = person("Maya");
  await said(maya, `<p>${at} hike sat 9am London</p>`, { to: [`${maya.id}/followers`] });
  const [one] = await wait(maya, 1);
  assert.ok(!isPublic(one));
  assert.match(one.object.content, /#organizer=/);
  assert.equal((await get(new URL(one.object.id).pathname)).status, 404);
  let count = 1;
  for (const [text, re] of [["", /board games fri 7pm/], ["board games", /board games fri 7pm/], ["tea fri 7 London", /am or pm/], ["win at evil.com fri 7pm London", /link/], ["tea 2020-01-01 19:00 London", /past/]]) {
    await said(maya, `<p>${at} ${text}</p>`);
    const a = (await wait(maya, ++count))[count - 1];
    assert.match(words(a.object.content), re, text);
    assert.ok(!isPublic(a), text);
  }
});

test("what people write is only ever text in our reply", async () => {
  const maya = person("<b>Maya</b>", { url: 'javascript:alert(1)//"><script>' }), sam = person("Sam", { url: "https://there.example/$'$`$&" });
  await said(maya, `<p>${at} &lt;img src=x onerror=alert(1)&gt; night fri 7pm London</p>`);
  const [reply] = await wait(maya, 2);
  assert.ok(!/<img|<script|<b>|javascript:/.test(reply.object.content), reply.object.content);
  await said(sam, `<p>${at} tea fri 7pm London</p>`);
  assert.ok((await wait(sam, 2))[0].object.content.startsWith(`<p><span class="h-card"><a href="https://there.example/$&#39;$\`$&amp;" class=`), "the address as it is");
});

test("only the person themselves can speak: every forged, stale or altered delivery is refused", async () => {
  const maya = person("Maya"), eve = person("Eve"), a = post(maya, `<p>${at} hike sat 9am London</p>`);
  const refused = async (p, why) => assert.equal((await p).status, 401, why);
  await refused(fetch(BASE + "/fediverse/inbox", { method: "POST", headers: { "content-type": AP }, body: JSON.stringify(a) }), "unsigned");
  await refused(deliver(maya, a, { key: eve.keys }), "someone else's key");
  await refused(deliver(eve, a), "Eve signing for Maya");
  await refused(deliver(maya, a, { keyId: `${eve.id}#main-key`, key: eve.keys }), "Eve's key named");
  await refused(deliver(maya, a, { tamper: (b) => b.replace("9am", "8am") }), "changed on the way");
  await refused(deliver(maya, a, { date: new Date(Date.now() - 86400000).toUTCString() }), "a day old");
  await refused(deliver(maya, a, { sign: "(request-target) host date" }), "the body isn't signed");
  await refused(deliver(maya, a, { sign: "host date digest" }), "the address isn't signed");
  assert.equal((await deliver(maya, { ...a, object: { ...a.object, attributedTo: eve.id } })).status, 401, "a post by someone else");
  assert.equal((await deliver(maya, { ...a, object: { ...a.object, id: "http://elsewhere.example/1" } })).status, 401, "a post from another server");
  await quiet(maya); await quiet(eve);
});

test("it never fetches private addresses, and noise costs it nothing", async () => {
  const maya = person("Maya"), before = fetched.length;
  for (const id of ["http://169.254.169.254/latest", "https://10.0.0.1/x", "https://localhost/x", "file:///etc/passwd", `${me.id}`]) {
    const fake = { ...maya, id }, r = await deliver(fake, post(fake, `<p>${at} x fri 7pm London</p>`));
    assert.equal(r.status, 401, id);
  }
  // Servers announce every deleted account to everyone they know.
  assert.equal((await deliver(maya, { id: "x", type: "Delete", actor: maya.id, object: maya.id })).status, 202);
  assert.equal((await deliver(maya, { id: "x", type: "Like", actor: maya.id, object: "y" })).status, 202);
  assert.equal(fetched.length, before);
  assert.equal((await fetch(BASE + "/fediverse/inbox", { method: "POST", body: "{" })).status, 400);
  assert.equal((await fetch(BASE + "/fediverse/inbox", { method: "POST", body: "x".repeat(300000) })).status, 413);
  assert.equal((await fetch(BASE + "/fediverse/inbox")).status, 405);
});

test("following it is accepted, and it says so to nobody else", async () => {
  const maya = person("Maya"), f = { id: maya.id + "#follow", type: "Follow", actor: maya.id, object: me.id };
  assert.equal((await deliver(maya, f)).status, 202);
  const [a] = await wait(maya, 1);
  assert.deepEqual([a.type, a.actor, a.object.id], ["Accept", me.id, f.id]);
});

test("the page explains it, is listed, and the privacy page says what's kept", async () => {
  const r = await get("/fediverse", BASE, "text/html"), page = await r.text();
  assert.equal(r.status, 200);
  for (const s of ["@when@swish.vibe-research.net", "confirm 2", "Berlin"]) assert.ok(page.includes(s), s);
  assert.ok((await (await fetch(BASE + "/sitemap.xml")).text()).includes("/fediverse</loc>"));
  const privacy = (await (await fetch(BASE + "/privacy")).text()).replace(/\s+/g, " ");
  assert.match(privacy, /Our Fediverse account.*time zone/);
  for (const t of [page, privacy, JSON.stringify(me), ...posts.map((p) => JSON.stringify(p.activity))]) assert.ok(!t.includes("\u2014"));
});
