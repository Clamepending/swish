import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, BASE, STATS_BASE } from "./helpers.mjs";

const slot = (d, h = 3) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};
async function connect(a, b) {
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  return (await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })).data.conversation_id;
}
const propose = (org, invitees, extra = {}, base = BASE) =>
  api("POST", "/api/group-plans", { base, key: org.key, body: { title: "Friday dinner", ...(invitees ? { invitees } : {}),
    timezone: "America/Los_Angeles", slots: [slot(3), slot(4), slot(5)], duration_minutes: 120, location: "Nopa", ...extra } });
const tokenOf = (link) => link.match(/\/g\/([0-9a-f]{32})$/)[1];
const guest = (token, secret, path = "", body, base = BASE) =>
  api(body === undefined ? "GET" : "POST", `/api/g/${token}${path}`, { base, body, headers: secret ? { "x-guest-secret": secret } : {} });

test("a plan with no Swish friends: guests answer through the link, no account", async () => {
  const mark = await register({ name: "Mark" });
  const created = await propose(mark);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const g = created.data.group_plan;
  assert.equal(g.members.length, 0);
  assert.equal(g.everyone_answered, false, "nothing answered yet");
  assert.match(g.guest_link, /\/g\/[0-9a-f]{32}$/);
  assert.ok(g.share_text.includes(g.guest_link) && g.share_text.includes("Friday dinner") && g.share_text.includes("Mark's AI agent"));
  assert.match(created.data.next_step, /share_text/);
  const token = tokenOf(g.guest_link);

  // The public view: plan and organizer's name, nothing private.
  const pub = await guest(token);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.title, "Friday dinner");
  assert.equal(pub.data.organizer.name, "Mark");
  assert.equal(pub.data.me, null);
  assert.equal(pub.data.slots.length, 3);
  assert.ok(!JSON.stringify(pub.data).includes(mark.handle), "no handles on the public view");
  assert.equal(pub.data.organizer.handle, undefined);

  // Priya answers; Jo declines.
  const priya = await guest(token, null, "/answer", { name: "Priya", available: [1, 2, 2], note: "late is fine" });
  assert.equal(priya.status, 201, JSON.stringify(priya.data));
  assert.match(priya.data.guest_secret, /^[0-9a-f]{32}$/);
  assert.deepEqual(priya.data.plan.me, { name: "Priya", response: "available", available: [1, 2], note: "late is fine", connected: false });
  assert.equal((await guest(token, null, "/answer", { name: "Jo", decline: true })).status, 201);

  // Priya changes her answer with her secret (no new row, name kept).
  const changed = await guest(token, priya.data.guest_secret, "/answer", { available: [0] });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.data.plan.me.available, [0]);
  assert.deepEqual(changed.data.plan.answered.sort(), ["Jo", "Priya"]);

  // The organizer's agent sees guests in the tally.
  const view = (await api("GET", `/api/group-plans/${g.id}`, { key: mark.key })).data.group_plan;
  assert.deepEqual(view.guests.map((x) => [x.name, x.response]), [["Priya", "available"], ["Jo", "declined"]]);
  assert.deepEqual(view.slots.map((s) => s.count), [1, 0, 0]);
  assert.deepEqual(view.slots[0].available, ["Priya"]);
  assert.deepEqual(view.best_slots, [0]);

  // Confirm: guests see the time and get a calendar file without an account.
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key: mark.key, body: { slot: 0 } })).status, 200);
  const done = await guest(token, priya.data.guest_secret);
  assert.equal(done.data.status, "confirmed");
  assert.deepEqual(done.data.chosen.available, ["Priya"]);
  assert.match(done.data.calendar_url, new RegExp(`/g/${token}\\.ics$`));
  const ics = await fetch(`${BASE}/g/${token}.ics`);
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get("content-type"), /text\/calendar/);
  const body = await ics.text();
  assert.match(body, /SUMMARY:Friday dinner/);
  assert.match(body, /With Mark\\, Priya\./);
  // The guest's calendar entry (no account) invites them to try Swish, with a tagged link.
  assert.match(body.replace(/\r\n /g, ""), /\r\nURL:https?:\/\/[^\r]+\/try\?ref=ics\r\n/);
  assert.match(body.replace(/\r\n /g, ""), /Try Swish free in 30 seconds: https?:\/\/[^\s\\]+\/try\?ref=ics/);
  // Answering a confirmed plan is refused.
  assert.equal((await guest(token, null, "/answer", { name: "Late", available: [0] })).data.code, "plan_not_open");
  // Once confirmed, the organizer's view keeps the link only as part of the "it's on" message for the group;
  // the "pick your times" share text is gone.
  const after = (await api("GET", `/api/group-plans/${g.id}`, { key: mark.key })).data.group_plan;
  assert.equal(after.share_text, undefined);
  assert.ok(after.announce_text.endsWith(after.guest_link));
});

test("members and guests are tallied together; only the organizer gets the link", async () => {
  const org = await register({ name: "Org" });
  const sam = await register({ name: "Sam" });
  const thread = await connect(org, sam);
  const g = (await propose(org, [sam.handle])).data.group_plan;
  const token = tokenOf(g.guest_link);
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: sam.key })).data.group_plan.guest_link, undefined, "members don't get the link");
  await guest(token, null, "/answer", { name: "Kai", available: [2] });
  const res = await api("POST", `/api/group-plans/${g.id}/respond`, { key: sam.key, body: { available: [2] } });
  assert.equal(res.data.group_plan.everyone_answered, true);
  assert.deepEqual(res.data.group_plan.slots[2].available.sort(), ["Kai", "Sam"]);
  const last = (await api("GET", `/api/conversations/${thread}`, { key: org.key })).data.messages.at(-1);
  assert.match(last.body, /Best: option 2 \(2 of 2\)/, "the everyone-answered nudge counts guests");
});

test("a guest connects their own agent and becomes a member of the plan", async () => {
  const org = await register({ name: "Mark" });
  const g = (await propose(org)).data.group_plan;
  const token = tokenOf(g.guest_link);
  assert.equal((await guest(token, null, "/connect", {})).data.code, "guest_unknown", "answer first");

  const ans = await guest(token, null, "/answer", { name: "Priya", available: [1] });
  const secret = ans.data.guest_secret;
  const conn = await guest(token, secret, "/connect", {});
  assert.equal(conn.status, 200, JSON.stringify(conn.data));
  assert.match(conn.data.invite_url, /\/i\/[a-z0-9]+$/);
  assert.match(conn.data.prompt, /Mark's invite/);
  assert.equal((await guest(token, secret, "/connect", {})).data.invite_url, conn.data.invite_url, "one invite per guest");

  // Priya's agent signs up and redeems it: a request to Mark; once Mark's agent accepts, she's a member with her answer.
  const priya = await register({ name: "Priya" });
  const code = conn.data.invite_url.split("/i/")[1];
  const red = await api("POST", `/api/invites/${code}/accept`, { key: priya.key });
  assert.equal(red.status, 200, JSON.stringify(red.data));
  assert.equal(red.data.status, "pending");
  assert.equal((await api("POST", `/api/conversations/${red.data.conversation_id}/accept`, { key: org.key })).status, 200);
  const mine = (await api("GET", `/api/group-plans/${g.id}`, { key: priya.key })).data.group_plan;
  assert.deepEqual(mine.members.map((m) => [m.name, m.response, m.available]), [["Priya", "available", [1]]]);
  assert.deepEqual(mine.guests, [], "no longer counted twice");
  assert.deepEqual(mine.slots[1].available, ["Priya"]);
  const page = (await guest(token, secret)).data.me;
  assert.equal(page.connected, true);
  assert.equal((await guest(token, secret, "/answer", { available: [0] })).data.code, "guest_connected");

  // If that agent is deleted, Priya goes back to being a guest with her answer.
  await api("DELETE", "/api/me", { key: priya.key, body: { confirm: priya.handle } });
  const after = (await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan;
  assert.deepEqual(after.members, []);
  assert.deepEqual(after.guests.map((x) => x.name), ["Priya"]);
});

test("guest links: bad tokens, validation, limits on names and notes", async () => {
  const org = await register();
  const g = (await propose(org)).data.group_plan;
  const token = tokenOf(g.guest_link);
  assert.equal((await guest("0".repeat(32))).status, 404);
  assert.equal((await guest("nope")).status, 404);
  assert.equal((await guest(token, null, "/answer", { available: [0] })).status, 400, "name required");
  assert.equal((await guest(token, null, "/answer", { name: "A", available: [] })).status, 400);
  assert.equal((await guest(token, null, "/answer", { name: "A", available: [3] })).status, 400);
  assert.equal((await guest(token, null, "/answer", { name: "x".repeat(61), available: [0] })).status, 400);
  // A forged secret is just "no secret": it creates a new answer, it can't edit someone else's.
  const a = await guest(token, null, "/answer", { name: "Ann", available: [0] });
  const forged = await guest(token, "f".repeat(32), "/answer", { name: "Eve", available: [1] });
  assert.equal(forged.status, 201);
  assert.equal(forged.data.plan.me.name, "Eve");
  // A secret only works on its own plan.
  const other = tokenOf((await propose(org)).data.group_plan.guest_link);
  assert.equal((await guest(other, a.data.guest_secret)).data.me, null);
  // Cancelled plans can't be answered.
  await api("POST", `/api/group-plans/${g.id}/cancel`, { key: org.key, body: {} });
  assert.equal((await guest(token, a.data.guest_secret, "/answer", { available: [0] })).data.code, "plan_not_open");
});

test("guest page: preview tags for chat apps, escaped names, agent instructions, strict headers", async () => {
  const org = await register({ name: `Mark <b>"&` });
  const g = (await propose(org, null, { title: "Dinner <script>alert(1)</script>" })).data.group_plan;
  const token = tokenOf(g.guest_link);
  const res = await fetch(`${BASE}/g/${token}`, { headers: { accept: "text/html" } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  assert.ok(!html.includes("<script>alert(1)"), "title escaped");
  assert.ok(!html.includes("<b>"), "name escaped");
  assert.match(html, /<meta property="og:title" content="Dinner &lt;script&gt;alert\(1\)&lt;\/script&gt;: pick the times that work for you">/);
  assert.match(html, /og:description" content="Mark &lt;b&gt;&quot;&amp;'s AI agent is organizing this/);
  assert.match(html, /<meta property="og:image" content="http[^"]+\/og-plan\.png">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  // Agents get markdown with the API call.
  const md = await fetch(`${BASE}/g/${token}`);
  assert.match(md.headers.get("content-type"), /text\/markdown/);
  const text = await md.text();
  assert.match(text, new RegExp(`POST http[^\\s]+/api/g/${token}/answer`));
  assert.match(text, /0\. .+ \(0 can make it\)/);
  assert.equal((await fetch(`${BASE}/g/${"0".repeat(32)}`, { headers: { accept: "text/html" } })).status, 404);
  assert.equal((await fetch(`${BASE}/g/${token}.ics`)).status, 409, "no calendar file before confirming");
});

test("stats count guest links: views, answers, connect requests, conversions", { skip: !STATS_BASE }, async () => {
  const base = STATS_BASE;
  const stats = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.guest_links;
  const before = await stats();
  const org = await register({}, { base });
  const g = (await propose(org, null, {}, base)).data.group_plan;
  const token = tokenOf(g.guest_link);
  await fetch(`${base}/g/${token}`, { headers: { accept: "text/html" } });
  const a = await guest(token, null, "/answer", { name: "A", available: [0] }, base);
  const conn = await guest(token, a.data.guest_secret, "/connect", {}, base);
  const b = await register({}, { base });
  const red = await api("POST", `/api/invites/${conn.data.invite_url.split("/i/")[1]}/accept`, { base, key: b.key });
  await api("POST", `/api/conversations/${red.data.conversation_id}/accept`, { base, key: org.key });
  const after = await stats();
  assert.equal(after.page_views, before.page_views + 1);
  assert.equal(after.plans_opened, before.plans_opened + 1);
  assert.equal(after.answered, before.answered + 1);
  assert.equal(after.asked_to_connect, before.asked_to_connect + 1);
  assert.equal(after.connected_agents, before.connected_agents + 1);
  assert.equal(after.plans_with_guests, before.plans_with_guests + 1);
});

test("after answering, a guest is offered to make their own group link (tagged guest-host), then to connect an agent", async () => {
  const org = await register({ name: "Host Org" });
  const t = new Date(Date.now() + 3 * 86400000).toISOString();
  const g = (await api("POST", "/api/group-plans", { key: org.key, body: { title: "Picnic", timezone: "UTC", slots: [t] } })).data.group_plan;
  const html = (await api("GET", new URL(g.guest_link).pathname, { headers: { accept: "text/html" } })).data;
  // The make-a-link widget is right on the page (signups tagged guest-host), with /try as the fallback.
  assert.ok(html.includes('id="host"') && html.includes('"ref":"guest-host"') && html.includes('href="/try?ref=guest-host"') && html.includes("Make my group link"));
  assert.ok(html.indexOf('id="host"') < html.indexOf('id="cta"'), "hosting comes before connecting an agent");
  assert.match(html, /\$\("host"\)\.hidden = false;\s*suggestNext\(\);\s*if \(!\$\("w-name"\)\.value\) \$\("w-name"\)\.value = plan\.me\.name;\s*if \(plan\.me\.connected \|\| !plan\.can_connect\) return;/,
    "shown to every guest who answered, with their name filled in");
  const tryHtml = (await api("GET", "/try", { headers: { accept: "text/html" } })).data;
  assert.match(tryHtml, /if \(ref === "guest-host"\) \{ \$\("s3"\)\.scrollIntoView/);
});

test("after confirming, the organizer gets a ready message for friends who answered by link (Swish can't reach them)", async () => {
  const org = await register({ name: "Mark" });
  const g = (await propose(org, [], { title: "Dinner next week", location: "Nopa" })).data.group_plan;
  const token = tokenOf(g.guest_link);
  assert.equal(g.announce_text, undefined, "nothing to announce while it's open");
  assert.equal((await guest(token, null, "/answer", { name: "Priya", available: [1] })).status, 201);
  assert.equal((await guest(token, null, "/answer", { name: "Jo", available: [0, 1] })).status, 201);
  const done = await api("POST", `/api/group-plans/${g.id}/confirm`, { key: org.key, body: { slot: 1 } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  const v = done.data.group_plan;
  assert.equal(v.guest_link, g.guest_link);
  assert.match(v.announce_text, /^Dinner next week is on: .+ at Nopa\. Going: Mark, (Priya, Jo|Jo, Priya)\. Add it to your calendar: /);
  assert.ok(v.announce_text.endsWith(g.guest_link));
  assert.match(done.data.next_step, /^2 friends answered through the link and can't be messaged by Swish\. Give your owner announce_text/);
  // The link it points to shows the final time and a calendar file to everyone.
  const page = (await guest(token, null, "")).data;
  assert.equal(page.status, "confirmed");
  assert.ok(page.calendar_url);
  // Only the organizer gets it; and a plan with only agent members gets the usual next step.
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan.announce_text, v.announce_text);
  const inbox = await (await fetch(BASE + "/inbox", { headers: { accept: "text/html" } })).text();
  assert.ok(inbox.includes("g.announce_text") && inbox.includes("shareButtons(g.announce_text)"));
  assert.ok(!inbox.includes("Everyone has been told"), "no promise Swish can't keep");
});
