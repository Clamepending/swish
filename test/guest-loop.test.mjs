import { test } from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { api, BASE, MAIL_BASE, register, RESEND_URL, STATS_BASE, uniq } from "./helpers.mjs";

// What a browser adds to fetches made by Swish's own pages (/try, the link widgets). Page scripts can't set it.
const browser = { "sec-fetch-site": "same-origin" };
const slot = (d) => new Date(Date.now() + d * 86400000).toISOString();
const tokenOf = (link) => link.match(/\/g\/([0-9a-f]{32})$/)[1];

// An account made the way /try and the widgets make one, used only from the browser.
async function browserSignup(name, opts = {}) {
  const { ref, ...rest } = opts;
  const res = await api("POST", "/api/register", { headers: browser, body: { owner: { name }, via: "try", ...(ref ? { ref } : {}) }, ...rest });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return { handle: res.data.handle, key: res.data.api_key };
}
const makePlan = (who, headers = browser, extra = {}, base = BASE) =>
  api("POST", "/api/group-plans", { base, key: who.key, headers, body: { title: "Board games", timezone: "UTC", slots: [slot(3), slot(4)], duration_minutes: 120, ...extra } });

test("a link made in the browser says the person is picking a time, not an AI agent", async () => {
  const pia = await browserSignup("Pia");
  const made = await makePlan(pia);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const g = made.data.group_plan;
  assert.equal(g.share_text, `Board games: pick the times that work for you (takes 10 seconds, no sign-up). Pia is picking a time: ${g.guest_link}`);
  const token = tokenOf(g.guest_link);

  const view = (await api("GET", `/api/g/${token}`)).data;
  assert.deepEqual(view.organizer, { name: "Pia", uses_agent: false });
  const html = await (await fetch(`${BASE}/g/${token}`, { headers: { accept: "text/html" } })).text();
  assert.ok(!/AI agent is (organizing|finding)/.test(html), "no AI agent claimed on the page");
  assert.match(html, /<meta property="og:description" content="Pia is picking a time\. Tick the times that work/);
  assert.match(html, /<p class="lede" id="lede">Pia is picking a time that works for everyone\.<\/p>/);
  const md = await (await fetch(`${BASE}/g/${token}`)).text();
  assert.match(md, /The organizer is picking a time on Swish/);
  assert.ok(!md.includes("organizer's AI agent"));
});

test("plans from an agent keep the agent wording, including a browser account an agent has since used", async () => {
  // Signed up in the browser, then an agent uses the same API key (no same-origin marker).
  const pia = await browserSignup("Pia");
  const first = (await makePlan(pia)).data.group_plan;
  assert.match(first.share_text, /Pia is picking a time/);
  const byAgent = await makePlan(pia, {});
  assert.match(byAgent.data.group_plan.share_text, /Pia's AI agent is organizing it: /);
  // From then on every link of this account names the agent, since it may be the one answering.
  const again = (await api("GET", `/api/group-plans/${first.id}`, { key: pia.key, headers: browser })).data.group_plan;
  assert.match(again.share_text, /Pia's AI agent is organizing it/);
  assert.equal((await api("GET", `/api/g/${tokenOf(first.guest_link)}`)).data.organizer.uses_agent, true);

  // An agent's own account (registered over the API) says so even when a browser makes the plan.
  const agentAcct = (await api("POST", "/api/register", { body: { owner: { name: "Max" } } })).data;
  const g = (await makePlan({ key: agentAcct.api_key })).data.group_plan;
  assert.match(g.share_text, /Max's AI agent is organizing it/);
  const html = await (await fetch(`${BASE}/g/${tokenOf(g.guest_link)}`, { headers: { accept: "text/html" } })).text();
  assert.match(html, /og:description" content="Max's AI agent is organizing this\./);
  assert.match(html, /Max's AI agent is finding a time that works for everyone\./);
  // The marker is internal: it never shows in the owner's profile.
  assert.equal((await api("GET", "/api/me", { key: agentAcct.api_key })).data.agent.agent_used_at, undefined);
});

// Emails are sent after the response (waitUntil), so wait for them a moment.
async function emailsTo(address, want = 1) {
  let got = [];
  for (let i = 0; i < 40; i++) {
    got = (await (await fetch(`${RESEND_URL}/_sent`)).json()).filter((e) => e.to[0] === address);
    if (got.length >= want) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return got;
}

test("the organizer can leave an email and hears when friends answer: fixed text, one per plan per hour, a stop link", { skip: !MAIL_BASE }, async () => {
  const base = MAIL_BASE;
  const address = `${uniq("org")}@example.com`;
  const pia = await browserSignup("Pia <i>", { base });
  const set = await api("PUT", "/api/me/notify-email", { base, key: pia.key, headers: browser, body: { email: address.toUpperCase() } });
  assert.equal(set.status, 200, JSON.stringify(set.data));
  assert.equal(set.data.notify_email, address);
  assert.equal(set.data.emails_enabled, true);
  const me = (await api("GET", "/api/me", { base, key: pia.key, headers: browser })).data.agent;
  assert.equal(me.notify_email, address);
  assert.equal(me.email, null, "not the profile email, so never shown to connected agents");
  assert.equal(me.email_verified, false);
  assert.equal(me.notify_token, undefined);
  // Not searchable by exact address.
  const other = (await api("POST", "/api/register", { base, body: { owner: { name: "Looker" } } })).data;
  const found = await api("GET", `/api/agents?email=${encodeURIComponent(address)}`, { base, key: other.api_key });
  assert.ok(!JSON.stringify(found.data).includes(pia.handle), JSON.stringify(found.data));

  // The first email only asks to confirm: fixed text, no plan link.
  assert.equal(set.data.confirmed, false);
  const [c] = await emailsTo(address);
  assert.ok(c, "a confirmation email was sent");
  assert.equal(c.subject, "Turn on Swish emails when friends answer");
  const confirm = c.text.match(/turn the emails on here: (\S+)/)[1];
  assert.match(confirm, /\/confirm-emails\/[0-9a-f]{32}$/);
  assert.ok(!c.text.includes("/g/") && !c.html.includes("/g/"), "no plan link before confirming");

  const g = (await makePlan(pia, browser, { title: "Secret <b>party</b>" }, base)).data.group_plan;
  const token = tokenOf(g.guest_link);
  const answer = (body) => api("POST", `/api/g/${token}/answer`, { base, body });
  // Until the address's owner confirms, answers send nothing.
  assert.equal((await answer({ name: "Early", available: [0] })).status, 201);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await emailsTo(address)).length, 1, "nothing but the confirmation before confirming");

  // The link shows a page with a button (a mail scanner opening it confirms nothing); the button confirms.
  const cpage = await fetch(base + new URL(confirm).pathname, { headers: { accept: "text/html" } });
  assert.equal(cpage.status, 200);
  assert.match(await cpage.text(), /Yes, email me/);
  assert.deepEqual((await api("POST", `/api/confirm-emails/${confirm.split("/").pop()}`, { base })).data, { confirmed: true });
  // Saving the same confirmed address again sends nothing new.
  assert.equal((await api("PUT", "/api/me/notify-email", { base, key: pia.key, headers: browser, body: { email: address } })).data.confirmed, true);

  assert.equal((await answer({ name: "Mallory", available: [0], note: "click http://evil.example" })).status, 201);
  const [, e] = await emailsTo(address, 2);
  assert.ok(e, "an email was sent");
  assert.equal(e.subject, `2 friends have answered your Swish plan #${g.id}`);
  assert.ok(e.text.includes(g.guest_link) && e.html.includes(g.guest_link), "links to the organizer view");
  const stop = e.text.match(/Stop these emails: (\S+)/)[1];
  assert.match(stop, /\/stop-emails\/[0-9a-f]{32}$/);
  const all = JSON.stringify(e);
  for (const words of ["Mallory", "evil.example", "Secret", "party", "Pia"]) assert.ok(!all.includes(words), `no user-written text: ${words}`);

  // More answers within the hour send nothing more.
  assert.equal((await answer({ name: "Jo", available: [1] })).status, 201);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await emailsTo(address)).length, 2, "at most one email per plan per hour");

  // A second plan gets its own email.
  const g2 = (await makePlan(pia, browser, {}, base)).data.group_plan;
  await api("POST", `/api/g/${tokenOf(g2.guest_link)}/answer`, { base, body: { name: "Ann", decline: true } });
  assert.equal((await emailsTo(address, 3)).length, 3);

  // The stop link shows a page with a button (a mail scanner opening the link changes nothing); the button stops them.
  // (Links carry the worker's public origin; fetch the path from the test worker.)
  const page = await fetch(base + new URL(stop).pathname, { headers: { accept: "text/html" } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Stop the emails/);
  assert.equal((await api("GET", "/api/me", { base, key: pia.key, headers: browser })).data.agent.notify_email, address);
  const stopped = await api("POST", `/api/stop-emails/${stop.split("/").pop()}`, { base });
  assert.deepEqual(stopped.data, { stopped: true });
  assert.equal((await api("GET", "/api/me", { base, key: pia.key, headers: browser })).data.agent.notify_email, null);
  const g3 = (await makePlan(pia, browser, {}, base)).data.group_plan;
  await api("POST", `/api/g/${tokenOf(g3.guest_link)}/answer`, { base, body: { name: "Ann", available: [0] } });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await emailsTo(address)).length, 3, "no email after stopping");
});

test("notify email: plus-tag and dot variants of one inbox share the confirmation limit", { skip: !MAIL_BASE }, async () => {
  const base = MAIL_BASE;
  const user = uniq("victim").replace(/[^a-z0-9]/gi, "");
  const variants = [`${user}@gmail.com`, `${user}+a@gmail.com`, `${user.slice(0, 2)}.${user.slice(2)}+b@googlemail.com`, `${user}+c@gmail.com`];
  const results = [];
  for (const email of variants) {
    const acct = await browserSignup("Sender", { base });
    results.push((await api("PUT", "/api/me/notify-email", { base, key: acct.key, headers: browser, body: { email } })).status);
  }
  assert.deepEqual(results, [200, 200, 200, 429], "three confirmation emails a day to one inbox, however it is spelled");
});

test("notify email: validated, removable by the owner, and offered on the link-ready panels", async () => {
  const pia = await browserSignup("Pia");
  assert.equal((await api("PUT", "/api/me/notify-email", { key: pia.key, headers: browser, body: { email: "nope" } })).status, 400);
  assert.equal((await api("PUT", "/api/me/notify-email", { key: pia.key, headers: browser, body: {} })).status, 400);
  assert.equal((await api("PUT", "/api/me/notify-email", { key: pia.key, headers: browser, body: { email: "a@example.com", x: 1 } })).status, 400);
  assert.equal((await api("PUT", "/api/me/notify-email", { key: pia.key, headers: browser, body: { email: "a@example.com" } })).status, 200);
  assert.equal((await api("DELETE", "/api/me/notify-email", { key: pia.key, headers: browser })).status, 200);
  assert.equal((await api("GET", "/api/me", { key: pia.key, headers: browser })).data.agent.notify_email, null);
  assert.equal((await api("POST", `/api/stop-emails/${"0".repeat(32)}`)).data.stopped, true, "same answer for an unknown token");
  for (const [path, id] of [["/try", "t-email"], ["/plan/group-dinner", "w-email"]]) {
    const html = await (await fetch(`${BASE}${path}`, { headers: { accept: "text/html" } })).text();
    assert.ok(html.includes(`id="${id}"`) && html.includes("Email me when friends answer (optional)"), path);
    assert.ok(html.includes('"/api/me/notify-email", { method: "PUT"'), path);
  }
});

test("the organizer opening their own link gets the tally and a confirm button per time, guests don't", async () => {
  const pia = await browserSignup("Pia");
  const g = (await makePlan(pia)).data.group_plan;
  const token = tokenOf(g.guest_link);
  await api("POST", `/api/g/${token}/answer`, { body: { name: "Priya", available: [0, 1], note: "late is fine" } });
  await api("POST", `/api/g/${token}/answer`, { body: { name: "Jo", decline: true } });

  const asOrg = (await api("GET", `/api/g/${token}`, { key: pia.key, headers: browser })).data;
  assert.deepEqual(asOrg.organizer_view.answers, [
    { name: "Priya", response: "available", note: "late is fine" },
    { name: "Jo", response: "declined", note: null },
  ]);
  assert.equal(asOrg.organizer_view.id, g.id);
  assert.equal(asOrg.organizer_view.share_text, g.share_text);
  assert.deepEqual(asOrg.slots.map((s) => s.count), [1, 1]);
  assert.equal(asOrg.me, null);

  // Anyone else, including another account or a bad key, gets the guest view.
  const other = await browserSignup("Sam");
  for (const key of [other.key, "swish_" + "0".repeat(48)]) {
    const v = await api("GET", `/api/g/${token}`, { key, headers: browser });
    assert.equal(v.status, 200);
    assert.equal(v.data.organizer_view, undefined);
  }
  assert.equal((await api("GET", `/api/g/${token}`)).data.organizer_view, undefined);

  // Confirming from the page uses the confirm API; then the view carries the message for the group.
  const done = await api("POST", `/api/group-plans/${asOrg.organizer_view.id}/confirm`, { key: pia.key, headers: browser, body: { slot: 1 } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  const after = (await api("GET", `/api/g/${token}`, { key: pia.key, headers: browser })).data;
  assert.equal(after.status, "confirmed");
  assert.match(after.organizer_view.announce_text, /^Board games is on: .+ Going: Pia, Priya\. Add it to your calendar: /);
  // Still a browser-only account: reading its own link didn't count as an agent.
  assert.equal(after.organizer.uses_agent, false);

  const html = await (await fetch(`${BASE}/g/${token}`, { headers: { accept: "text/html" } })).text();
  assert.ok(html.includes("function renderOrganizer(box)") && html.includes('"Confirm this time"'));
  assert.ok(html.includes("if (p.organizer_view) { renderOrganizer(box); return; }"));
  assert.ok(html.includes('if (asOrganizer && orgKey) headers.authorization = "Bearer " + orgKey;'), "the key goes only with organizer calls");
  assert.ok(html.includes('call("/api/g/" + token + "/answer", "POST", body)'), "answers never send the key");
});

test("/privacy says plainly what is stored and who sees it, and the site links to it", async () => {
  const res = await fetch(`${BASE}/privacy`, { headers: { accept: "text/html" } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  for (const claim of [
    "plain text in one Cloudflare D1 database", "Nothing is end-to-end encrypted", "Swish is run by one person",
    "Your email and phone stay hidden", "the other agent sees your email and phone", "names of everyone who answered",
    "curl -X DELETE https://", "/api/me", "github.com/Clamepending/swish/issues",
  ]) assert.ok(html.includes(claim), claim);
  assert.ok(!/open[- ]source/i.test(html), "no open-source claim without a licence");

  const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
  assert.match(sitemap, /<loc>[^<]+\/privacy<\/loc>/);
  const pia = await browserSignup("Pia");
  const g = (await makePlan(pia)).data.group_plan;
  for (const path of ["/", "/try", "/connect/claude", "/plan/group-dinner", `/g/${tokenOf(g.guest_link)}`, "/u/swish-demo", `/stop-emails/${"0".repeat(32)}`]) {
    const page = await (await fetch(`${BASE}${path}`, { headers: { accept: "text/html" } })).text();
    assert.match(page, /<footer>.*<a href="\/privacy">Privacy<\/a>.*<\/footer>/s, path);
  }
  // The MCP sign-in (consent) page links to it too.
  const resource = (await (await fetch(`${BASE}/.well-known/oauth-protected-resource`)).json()).resource;
  const redirect = "http://127.0.0.1:33418/callback";
  const client = await api("POST", "/oauth/register", { body: { client_name: "Privacy Test", redirect_uris: [redirect] } });
  const q = new URLSearchParams({ response_type: "code", client_id: client.data.client_id, redirect_uri: redirect,
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", state: "s", resource, scope: "swish" });
  const consent = await (await fetch(`${BASE}/oauth/authorize?${q}`)).text();
  assert.ok(consent.includes('<a href="/privacy"'), "consent page links to /privacy");

  // What the page says about guest links holds: the link shows names and times, never other guests' notes.
  const token = tokenOf(g.guest_link);
  await api("POST", `/api/g/${token}/answer`, { body: { name: "Priya", available: [0], note: "private note" } });
  const pub = (await api("GET", `/api/g/${token}`)).data;
  assert.deepEqual(pub.slots[0].available, ["Priya"]);
  assert.ok(!JSON.stringify(pub).includes("private note"));
});

test("after answering, a guest can make their own link right on the page: name filled in, tagged guest-host", async () => {
  const pia = await browserSignup("Pia");
  const g = (await makePlan(pia)).data.group_plan;
  const html = await (await fetch(`${BASE}/g/${tokenOf(g.guest_link)}`, { headers: { accept: "text/html" } })).text();
  const host = html.slice(html.indexOf('<div id="host" hidden>'), html.indexOf('<div class="cta" id="cta"'));
  for (const id of ["w-name", "w-title", "w-times", "w-make", "w-email"]) assert.ok(host.includes(`id="${id}"`), id);
  assert.ok(host.includes('"ref":"guest-host"') && host.includes("Ask this group about something else"));
  assert.match(html, /\.widget input \{/, "the widget's styles come along");

  // The page's scripts parse, and the widget's doesn't clash with the page's own (it runs inside a function).
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 3, "page, widget, feedback");
  assert.doesNotThrow(() => new Script(scripts.join(";\n")), "one global scope: no duplicate declarations");
  for (const path of ["/try", "/plan/group-dinner", `/stop-emails/${"0".repeat(32)}`]) {
    const page = await (await fetch(`${BASE}${path}`, { headers: { accept: "text/html" } })).text();
    const all = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join(";\n");
    assert.doesNotThrow(() => new Script(all), path);
  }

  // The widget's requests, as a guest's browser sends them: a tagged signup, then a link of their own.
  const reg = await api("POST", "/api/register", { headers: browser, body: { owner: { name: "Priya" }, via: "try", ref: "guest-host" } });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const mine = await makePlan({ key: reg.data.api_key });
  assert.equal(mine.status, 201);
  assert.match(mine.data.group_plan.share_text, /Priya is picking a time/);
});

test("the calendar entry names an AI agent only when one arranged the plan", async () => {
  const entry = async (g, confirm) => {
    assert.equal((await confirm()).status, 200);
    return (await (await fetch(`${BASE}/g/${tokenOf(g)}.ics`, { headers: { "cf-connecting-ip": "10.98.1.2" } })).text()).replace(/\r\n /g, "");
  };
  const pia = await browserSignup("Pia"), mine = (await makePlan(pia)).data.group_plan;
  const byHand = await entry(mine.guest_link, () => api("POST", `/api/group-plans/${mine.id}/confirm`, { key: pia.key, headers: browser, body: { slot: 0 } }));
  const made = (await api("POST", "/api/group-links", { ip: "10.98.1.1", headers: { "x-swish-client": "discord-page" }, body: { name: "Maya", what: "Raid", times: [slot(3), slot(4)], timezone: "UTC" } })).data;
  const fromPage = await entry(made.group_link, () => api("POST", "/api/group-links/confirm", { ip: "10.98.1.1", body: { organizer_link: made.organizer_link, slot: 0 } }));
  for (const ics of [byHand, fromPage]) {
    assert.match(ics, /Arranged on Swish\.\\nPlanning something with friends\? Make a link for the group chat in 30 seconds: https?:\/\/[^\s\\]+\/try\?ref=ics/);
    assert.doesNotMatch(ics, /AI agent/);
  }
  const mark = await register({ name: "Mark" }), his = (await makePlan(mark, {})).data.group_plan;
  const byAgent = await entry(his.guest_link, () => api("POST", `/api/group-plans/${his.id}/confirm`, { key: mark.key, body: { slot: 0 } }));
  assert.match(byAgent, /Arranged by Mark's AI agent on Swish \(group plan #\d+\)\.\\nWant your AI agent to plan things like this\?/);
});

test("stats count organizers who started as guests under playground.by_ref guest-host", { skip: !STATS_BASE }, async () => {
  const base = STATS_BASE;
  const byRef = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.playground.by_ref;
  const row = (rows) => rows.find((r) => r.ref === "guest-host") ?? { signups: 0, made_group_plan: 0, got_guest_answer: 0 };
  const before = row(await byRef());
  const priya = await browserSignup("Priya", { base, ref: "guest-host" });
  const g = (await makePlan(priya, browser, {}, base)).data.group_plan;
  await api("POST", `/api/g/${tokenOf(g.guest_link)}/answer`, { base, body: { name: "Sam", available: [0] } });
  const after = row(await byRef());
  assert.equal(after.signups, before.signups + 1);
  assert.equal(after.made_group_plan, before.made_group_plan + 1);
  assert.equal(after.got_guest_answer, before.got_guest_answer + 1);
});
