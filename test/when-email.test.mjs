import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import PostalMime from "postal-mime";
import { BASE, PROD_BASE, api, uniq } from "./helpers.mjs";

// Real emails through the worker's email() handler. The local runtime checks replies much as Cloudflare does (same sender, same
// thread, not an automatic email), and saves each one to a file.
const US = "when@swish.example", PASS = "mx.cloudflare.net; dkim=pass header.d=x.example; dmarc=pass header.from=x.example policy.dmarc=none; spf=pass (mx.cloudflare.net: domain of a@x.example designates 1.2.3.4 as permitted sender) smtp.mailfrom=a@x.example";
const person = (name = "Maya Lopez") => ({ name, address: `${uniq("p")}@choir.example` });
const newId = () => `<${uniq("m")}@choir.example>`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function mail(who, body, { id = newId(), to = "group@choir.example", cc = US, subject = "Choir picnic", envelope = who.address, rcpt = US, auth = PASS, date = "+0900", refs, headers = [], type = "text/plain; charset=utf-8", base = BASE } = {}) {
  const stamp = new Date().toUTCString().replace("GMT", date);
  const raw = [...(auth ? [`Authentication-Results: ${auth}`] : []), `From: "${who.name}" <${who.address}>`, `To: ${to}`, ...(cc ? [`Cc: ${cc}`] : []), `Subject: ${subject}`, `Date: ${stamp}`, `Message-ID: ${id}`,
    ...(refs ? [`In-Reply-To: ${refs.at(-1)}`, `References: ${refs.join(" ")}`] : []), ...headers, "MIME-Version: 1.0", `Content-Type: ${type}`, "", body].join("\r\n");
  const r = await fetch(`${base}/cdn-cgi/handler/email?from=${encodeURIComponent(envelope)}&to=${encodeURIComponent(rcpt)}`, { method: "POST", body: raw });
  return { id, status: r.status, said: await r.text() };
}
async function replies(id) {
  const out = [], files = new Set(readFileSync(process.env.SWISH_TEST_DEV_OUTPUT, "utf8").match(/\/\S+\.eml/g) ?? []);
  for (const f of files) { const raw = readFileSync(f); if (raw.includes(id)) { const m = await PostalMime.parse(raw); if (m.inReplyTo === id) out.push(m); } }
  return out;
}
async function answered(sent) {
  assert.equal(sent.status, 200, sent.said);
  for (let i = 0; i < 40; i++) { const r = await replies(sent.id); if (r.length) return r[0]; await wait(50); }
  assert.fail("no reply");
}
async function silent(sent, why) { assert.equal(sent.status, 200, sent.said); await wait(250); assert.equal((await replies(sent.id)).length, 0, why); }
const links = (m) => ({ group: m.text.match(/https:\/\/swish\.example\/g\/([0-9a-f]{32})(?=\s|$)/)?.[1], organizer: m.text.match(/https:\/\/swish\.example\/g\/[0-9a-f]{32}#organizer=[0-9a-f]{32}/)?.[0] });
const plan = async (token) => (await api("GET", `/api/g/${token}`)).data;

test("cc the address with a when: line: the sender alone gets a poll, in the same thread", async () => {
  const who = person(), sent = await mail(who, "Hi all,\r\n\r\ncan we meet next week?\r\nWhen: tue 6pm, thu 7.30pm or sat 2pm\r\n\r\nMaya"), m = await answered(sent);
  assert.deepEqual([m.from.address, m.to.map((t) => t.address), m.cc ?? []], [US, [who.address], []]);
  assert.equal(m.subject, "Re: Choir picnic");
  assert.equal(m.references, sent.id);
  assert.equal(m.headers.find((h) => h.key === "auto-submitted").value, "auto-replied");
  const { group, organizer } = links(m), g = await plan(group);
  assert.deepEqual([g.title, g.organizer.name, g.organizer.uses_agent], ["Choir picnic", "Maya Lopez", false]);
  assert.deepEqual(g.slots.map((s) => s.local.replace(/^(\w+), .*?, (\d+:\d+ [AP]M).*$/, "$1 $2")), ["Tue 6:00 PM", "Thu 7:30 PM", "Sat 2:00 PM"]);
  assert.match(g.slots[0].local, /GMT\+9$/);
  assert.ok(m.text.indexOf(`/g/${group}\n`) < m.text.indexOf("#organizer="), "what to send first, the private link after it");
  assert.match(m.text, /GMT\+9/);
  assert.equal((await api("POST", "/api/group-links/check", { body: { organizer_link: organizer } })).data.what, "Choir picnic");
  assert.ok(!m.text.includes("\u2014"));
});

test("a city sets the time zone, words on the line name the plan, and a reply's subject loses its Re:", async () => {
  const a = links(await answered(await mail(person(), "when: tue 6pm, thu 7pm Berlin", { subject: "Re: Fwd: AW: Spring concert", date: "+0000" })));
  const g = await plan(a.group);
  assert.deepEqual([g.title, g.timezone], ["Spring concert", "Europe/Berlin"]);
  assert.equal((await plan(links(await answered(await mail(person(), "when: potluck at ours sat 6pm, sun 1pm America/Chicago"))).group)).title, "potluck at ours");
  assert.equal((await plan(links(await answered(await mail(person("Lopez, Maya 🎶"), "when: sat 6pm", { subject: "See www.spam.example now" }))).group)).title, "Getting together");
});

test("HTML-only and encoded emails are read too", async () => {
  const html = '<html><head><style>p{when: x}</style></head><body><div>Hi all</div><div>when:&nbsp;tue 6pm,<br>thu 7pm</div><blockquote><p>when: mon 1pm</p></blockquote></body></html>';
  assert.equal((await plan(links(await answered(await mail(person(), html, { type: "text/html; charset=utf-8" }))).group)).slots.length, 2);
  const b64 = Buffer.from("when: tue 6pm\n").toString("base64");
  const m = await answered(await mail(person(), `--q\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}\r\n--q\r\nContent-Type: application/pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n${("A".repeat(76) + "\r\n").repeat(10000)}--q--`, { type: 'multipart/mixed; boundary="q"', subject: "=?utf-8?Q?Caf=C3=A9_am_See?=" }));
  assert.equal((await plan(links(m).group)).title, "Café am See");
  assert.equal(m.subject, "Re: Café am See");
});

test("everyone replying to all: quiet, whatever they quote", async () => {
  const who = person(), first = await mail(who, "when: tue 6pm, thu 7pm"), jo = person("Jo");
  await answered(first);
  const refs = [first.id];
  await silent(await mail(jo, "Tuesday works for me!", { refs }), "nothing asked");
  await silent(await mail(jo, "Works!\r\n\r\nOn Tue, Dec 1, 2026 at 9:00 AM Maya Lopez <maya@choir.example>\r\nwrote:\r\n\r\n> Hi\r\n> when: tue 6pm, thu 7pm", { refs }), "quoted");
  await silent(await mail(jo, "Works!\r\n\r\n________________________________\r\nFrom: Maya\r\nSent: Tuesday\r\n\r\nwhen: mon 1pm", { refs }), "Outlook's way of quoting");
  await silent(await mail(jo, "Works!\r\nwhen: tue 6pm,  Thu 7pm", { refs: ["<other@x.example>", first.id] }), "the same line in the same thread");
  assert.ok(links(await answered(await mail(jo, "> when: tue 6pm\r\n\r\nNone of those work for me.\r\nwhen: sun 1pm, sun 5pm", { refs }))).group, "new times are a new poll, for the person who wrote them");
  assert.equal((await mail(who, "when: tue 6pm, thu 7pm", { id: first.id })).status, 200);
  await wait(250);
  assert.equal((await replies(first.id)).length, 1, "the same email delivered twice");
});

test("help when it's asked and can't be read, only where nobody else would get it by accident", async () => {
  const m = await answered(await mail(person(), "Can we all meet next week?"));
  assert.match(m.text, /a line that starts with "when:"/);
  assert.ok(!links(m).group);
  assert.match((await answered(await mail(person(), "help?", { to: US, cc: null, refs: ["<x@y.example>"] }))).text, /when: tue 6pm, thu 7pm/);
  assert.match((await answered(await mail(person(), "when: next week sometime"))).text, /when: tue 6pm, thu 7pm/);
  assert.match((await answered(await mail(person(), "when: tue 6"))).text, /add am or pm/);
  assert.match((await answered(await mail(person(), "when: tue 6pm Atlantis"))).text, /don't know the place "Atlantis"/);
  const ask = await answered(await mail(person(), "when: tue 6pm", { date: "+0000" }));
  assert.match(ask.text, /which city/i);
  assert.match(ask.text, /when: tue 6pm Berlin/);
});

test("it writes only to someone who proved they wrote to us", async () => {
  const body = "when: tue 6pm";
  await silent(await mail(person(), body, { envelope: "victim@else.example" }), "the envelope names someone else");
  await silent(await mail(person(), body, { auth: "mx.cloudflare.net; dkim=fail; dmarc=fail header.from=x.example; spf=pass smtp.mailfrom=a@x.example" }), "failed DMARC");
  await silent(await mail(person(), body, { auth: null }), "no result");
  await silent(await mail(person(), body, { auth: `evil.example; dmarc=pass\r\nAuthentication-Results: ${PASS}` }), "only the first result counts");
  await silent(await mail(person(), body, { auth: "mx.cloudflare.net; dmarc=none; spf=pass smtp.helo=mail.x.example; spf=softfail (dmarc=pass) smtp.mailfrom=a@x.example" }), "a pass for the server or in a comment isn't one for the person");
  assert.ok(await answered(await mail(person(), body, { auth: "mx.cloudflare.net; dmarc=none; spf=pass smtp.mailfrom=a@x.example" })), "a domain with no DMARC policy, but SPF");
  const sly = '"a); dmarc=pass ("@evil.example';
  await silent(await mail({ name: "X", address: sly }, body, { auth: `mx.cloudflare.net; spf=fail (domain of ${sly} does not) smtp.mailfrom=x` }), "an address made to look like a result");
  await silent(await mail(person(), body, { auth: "mx.cloudflare.net; dmarc=pass; dmarc=fail" }), "two answers");
  for (const headers of [["Auto-Submitted: auto-replied"], ["Precedence: bulk"], ["List-Id: <choir.lists.example>"], ["X-Auto-Response-Suppress: All"]]) await silent(await mail(person(), body, { headers }), headers[0]);
  for (const address of ["no-reply@shop.example", "MAILER-DAEMON@mx.example", US]) await silent(await mail({ name: "X", address }, body), address);
});

test("an answer that can't be sent: they're told by their own server, and no poll is left", async () => {
  const refs = Array.from({ length: 101 }, (_, i) => `<r${i}@choir.example>`), who = person(), id = newId(); // more than Cloudflare answers
  for (let i = 0; i < 2; i++) {
    const r = await mail(who, "when: tue 6pm", { refs, id });
    assert.equal(r.status, 400, "the second time too: it wasn't marked as answered");
    assert.match(r.said, /couldn't answer this email\. You can make a poll at https:\/\/swish\.example\/try/);
  }
});

test("a hostile page of HTML doesn't hold it up", async () => {
  const t = Date.now();
  await answered(await mail(person(), "<".repeat(200000), { type: "text/html" }));
  assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`);
});

test("limits: one person can't make it send mail all day", async () => {
  const who = person(), got = [];
  for (let i = 0; i < 12; i++) got.push(await mail(who, "hello"));
  await wait(300);
  const n = await Promise.all(got.map(async (g) => (await replies(g.id)).length));
  assert.deepEqual([n.slice(0, 10).every((x) => x === 1), n.slice(10)], [true, [0, 0]]);
});

test("off until its address is set, and other addresses are refused", async () => {
  assert.equal((await mail(person(), "when: tue 6pm", { rcpt: "sales@swish.example" })).status, 400);
  assert.equal((await mail(person(), "when: tue 6pm", { base: PROD_BASE })).status, 400);
  const page = (base) => fetch(base + "/email", { headers: { accept: "text/html" } });
  assert.equal((await page(PROD_BASE)).status, 404);
  assert.ok(!(await (await fetch(PROD_BASE + "/sitemap.xml")).text()).includes("/email<"));
  assert.ok(!(await (await fetch(PROD_BASE + "/connect", { headers: { accept: "text/html" } })).text()).includes('"/email"'));
});

test("/email says how, and the privacy page says what's kept", async () => {
  const html = async (p) => (await fetch(BASE + p, { headers: { accept: "text/html" } })).text(), p = await html("/email");
  assert.match(p, /<h1>Find a time by email<\/h1>/);
  assert.match(p, /<link rel="canonical" href="[^"]+\/email">/);
  assert.ok(p.includes(US) && p.includes("mailto:?cc=when%40swish.example&amp;") && !p.includes("\u2014"));
  assert.ok((await html("/sitemap.xml")).includes("/email</loc>"));
  assert.ok((await html("/connect")).includes('href="/email"'));
  assert.match((await html("/privacy")).replace(/\s+/g, " "), /<b>Our email address<\/b>.*don't keep your email address or the email/);
});

test("the clock on an email is trusted only when every place it could be agrees", async () => {
  const out = await build({ entryPoints: [new URL("../src/when-email.ts", import.meta.url).pathname], bundle: true, write: false, format: "esm", external: ["cloudflare:email"], platform: "neutral", mainFields: ["module", "main"], conditions: ["import"], loader: { ".md": "text" }, plugins: [{ name: "stub", setup: (b) => { b.onResolve({ filter: /^cloudflare:email$/ }, () => ({ path: "x", namespace: "stub" })); b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export class EmailMessage {}" })); } }] });
  const { clockZone } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
  const jan = Date.parse("2027-01-10T00:00:00Z"), feb = Date.parse("2027-02-10T00:00:00Z"), april = Date.parse("2027-04-10T00:00:00Z");
  const zone = (offset, ...at) => clockZone(`Sun, 10 Jan 2027 00:00:00 ${offset}`, jan, at);
  assert.equal(zone("-0800", feb), "Etc/GMT+8");
  assert.equal(zone("-0800", feb, april), null, "the clocks change before the last time");
  assert.equal(zone("-0800 (PST)", feb), "Etc/GMT+8");
  assert.equal(zone("+0900", april), "Etc/GMT-9");
  assert.equal(zone("+0530", april), "Asia/Kolkata");
  assert.equal(zone("+0000", feb), null, "many servers write this wherever you are");
  assert.equal(zone("+0545", feb), null);
  assert.equal(clockZone("garbage", jan, [feb]), null);
});
