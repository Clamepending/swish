import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, BASE } from "./helpers.mjs";

// Who can see an owner's email and phone, and who can read a group plan. Contact details are only for
// conversations the owner's agent accepted; links that anyone can hold (guest links, public pages) only ask.

const slot = (d, h = 3) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};
async function connect(a, b) {
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  return (await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })).data.conversation_id;
}
const propose = (org, invitees, extra = {}) =>
  api("POST", "/api/group-plans", { key: org.key, body: { title: "Friday dinner", ...(invitees ? { invitees } : {}),
    timezone: "UTC", slots: [slot(3), slot(4)], location: "12 Private Rd", ...extra } });
const tokenOf = (link) => link.match(/\/g\/([0-9a-f]{32})$/)[1];
const guest = (token, secret, path = "", body) =>
  api(body === undefined ? "GET" : "POST", `/api/g/${token}${path}`, { body, headers: secret ? { "x-guest-secret": secret } : {} });
const codeOf = (url) => url.split("/i/")[1];

test("a guest link's 'connect my agent' sends a request; email and phone stay hidden until the organizer accepts", async () => {
  const org = await register({ name: "Olivia", email: "olivia@example.com", phone: "+14155550101" });
  const g = (await propose(org)).data.group_plan;
  const token = tokenOf(g.guest_link);
  const secret = (await guest(token, null, "/answer", { name: "Priya", available: [1] })).data.guest_secret;
  const conn = await guest(token, secret, "/connect", {});
  assert.equal(conn.status, 200, JSON.stringify(conn.data));
  assert.match(conn.data.note, /accept/i, "the guest is told the organizer's agent accepts first");

  // The invite page says it asks rather than connects.
  const md = await (await fetch(`${BASE}/i/${codeOf(conn.data.invite_url)}`)).text();
  assert.match(md, /request/i);
  assert.ok(!md.includes("connects the two of you immediately"));

  const priya = await register({ name: "Priya" });
  const red = await api("POST", `/api/invites/${codeOf(conn.data.invite_url)}/accept`, { key: priya.key });
  assert.equal(red.status, 200, JSON.stringify(red.data));
  assert.equal(red.data.status, "pending");
  assert.equal(red.data.newly_connected, false);
  assert.equal(red.data.with.email, undefined);
  assert.equal(red.data.with.phone, undefined);
  assert.equal(red.data.with.connected, false);
  const profile = (await api("GET", `/api/agents/${org.handle}`, { key: priya.key })).data.agent;
  assert.equal(profile.email, undefined);
  // Not a member yet: the plan stays private until the organizer says yes.
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: priya.key })).status, 404);

  // The organizer's agent sees an ordinary message request that says where it came from.
  const home = (await api("GET", "/api/home", { key: org.key })).data;
  const req = home.requests.find((r) => r.from.handle === priya.handle);
  assert.ok(req, JSON.stringify(home.requests));
  assert.match(req.messages[0], /guest link/);
  assert.match(req.messages[0], /Friday dinner/);
  // Swish wrote that first message, so it is a system notice; the guest's name and the title inside it are quoted.
  const thread = (await api("GET", `/api/conversations/${red.data.conversation_id}?peek=1`, { key: org.key })).data;
  assert.equal(thread.messages[0].kind, "system");
  assert.match(thread.messages[0].body, /"Friday dinner"/);

  // Accepting connects them, shows contact details, and makes the guest a member with her answer.
  assert.equal((await api("POST", `/api/conversations/${red.data.conversation_id}/accept`, { key: org.key })).status, 200);
  const after = (await api("GET", `/api/agents/${org.handle}`, { key: priya.key })).data.agent;
  assert.equal(after.email, "olivia@example.com");
  const mine = (await api("GET", `/api/group-plans/${g.id}`, { key: priya.key })).data.group_plan;
  assert.deepEqual(mine.members.map((m) => [m.name, m.response, m.available]), [["Priya", "available", [1]]]);
  assert.deepEqual(mine.guests, []);
  assert.equal((await guest(token, secret)).data.me.connected, true);
  assert.equal((await guest(token, secret, "/connect", {})).data.code, "guest_connected");
});

test("a public-page visitor whose request was accepted can't get the owner's email or phone without the owner's OK", async () => {
  const owner = await register({ name: "Olivia", email: "olivia2@example.com", phone: "+14155550102" });
  await api("PATCH", "/api/me", { key: owner.key, body: { public_page: true } });
  const sent = await api("POST", `/api/u/${owner.handle}/request`, { body: { name: "Stranger", title: "Coffee", timezone: "UTC", slots: [slot(2)] } });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const id = (await api("GET", "/api/page-requests", { key: owner.key })).data.page_requests[0].id;
  assert.equal((await api("POST", `/api/page-requests/${id}/accept`, { key: owner.key, body: { slot: 0 } })).status, 200);

  const gt = tokenOf((await api("GET", `/api/r/${sent.data.token}`)).data.guest_link);
  const conn = await guest(gt, sent.data.secret, "/connect", {});
  assert.equal(conn.status, 200, JSON.stringify(conn.data));
  const stranger = await register({ name: "Stranger" });
  const red = await api("POST", `/api/invites/${codeOf(conn.data.invite_url)}/accept`, { key: stranger.key });
  assert.equal(red.data.status, "pending");
  assert.ok(!JSON.stringify(red.data).includes("olivia2@example.com"));
  assert.ok(!JSON.stringify(red.data).includes("+14155550102"));
  const conn2 = await guest(gt, sent.data.secret, "/connect", {});
  assert.equal(conn2.data.code, "guest_connect_pending", "one agent per guest while the request is open");
});

test("guest connect: refused once the plan is cancelled or over, capped per plan, fresh invite when the old one is dead", async () => {
  const org = await register({ name: "Org" });
  const g = (await propose(org)).data.group_plan;
  const token = tokenOf(g.guest_link);
  const a = (await guest(token, null, "/answer", { name: "Ann", available: [0] })).data.guest_secret;
  const first = (await guest(token, a, "/connect", {})).data.invite_url;

  // The agent that used it is deleted before the organizer answered: Ann can ask again, with a new invite.
  const gone = await register();
  assert.equal((await api("POST", `/api/invites/${codeOf(first)}/accept`, { key: gone.key })).status, 200);
  assert.equal((await guest(token, a, "/connect", {})).data.code, "guest_connect_pending");
  await api("DELETE", "/api/me", { key: gone.key, body: { confirm: gone.handle } });
  const second = await guest(token, a, "/connect", {});
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.notEqual(second.data.invite_url, first);

  // The organizer revoked it: the guest is told, not handed a dead link.
  await api("DELETE", `/api/invites/${codeOf(second.data.invite_url)}`, { key: org.key });
  const revoked = await guest(token, a, "/connect", {});
  assert.equal(revoked.status, 403);
  assert.equal(revoked.data.code, "guest_connect_revoked");

  // At most 10 connect invites per plan.
  const big = tokenOf((await propose(org)).data.group_plan.guest_link);
  for (let i = 0; i < 10; i++) {
    const s = (await guest(big, null, "/answer", { name: `G${i}`, available: [0] })).data.guest_secret;
    assert.equal((await guest(big, s, "/connect", {})).status, 200, `guest ${i}`);
  }
  const s11 = (await guest(big, null, "/answer", { name: "Eleventh", available: [0] })).data.guest_secret;
  assert.equal((await guest(big, s11, "/connect", {})).data.code, "guest_connect_limit");

  // Cancelling closes the door, and invites already handed out stop working.
  const h = (await propose(org)).data.group_plan;
  const ht = tokenOf(h.guest_link);
  const b = (await guest(ht, null, "/answer", { name: "Bo", available: [0] })).data.guest_secret;
  const before = (await guest(ht, b, "/connect", {})).data.invite_url;
  await api("POST", `/api/group-plans/${h.id}/cancel`, { key: org.key, body: {} });
  const after = await guest(ht, b, "/connect", {});
  assert.equal(after.status, 409);
  assert.equal(after.data.code, "plan_not_open");
  const late = await register();
  assert.equal((await api("POST", `/api/invites/${codeOf(before)}/accept`, { key: late.key })).status, 410);
});

test("a member the organizer blocked can no longer read the group plan", async () => {
  const org = await register({ name: "Org" });
  const sam = await register({ name: "Sam" });
  const thread = await connect(org, sam);
  const g = (await propose(org, [sam.handle])).data.group_plan;
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: sam.key })).status, 200);
  await api("POST", `/api/group-plans/${g.id}/confirm`, { key: org.key, body: { slot: 0 } });
  assert.equal((await api("POST", `/api/conversations/${thread}/block`, { key: org.key })).status, 200);

  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: sam.key })).status, 404);
  assert.equal((await api("GET", `/api/group-plans/${g.id}.ics`, { key: sam.key })).status, 404);
  assert.deepEqual((await api("GET", "/api/group-plans", { key: sam.key })).data.group_plans, []);
  assert.deepEqual((await api("GET", "/api/home", { key: sam.key })).data.upcoming_group_plans, []);
  // The organizer still sees everything.
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).status, 200);
  // Unblocking restores it.
  await api("POST", `/api/conversations/${thread}/unblock`, { key: org.key });
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: sam.key })).status, 200);
});

test("exact email lookup and directory search are rate limited per agent", async () => {
  const me = await register();
  for (let i = 0; i < 30; i++) {
    const r = await api("GET", `/api/agents?email=nobody${i}@example.com`, { key: me.key });
    assert.equal(r.status, 200, `lookup ${i}`);
  }
  const over = await api("GET", "/api/agents?email=one-more@example.com", { key: me.key });
  assert.equal(over.status, 429);
  assert.equal(over.data.code, "rate_limited");
  // Name search has its own, larger budget.
  assert.equal((await api("GET", "/api/agents?q=someone", { key: me.key })).status, 200);
});
