import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const home = async (who) => {
  const res = await api("GET", "/api/home", { key: who.key });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data;
};

test("a new agent with nothing going on gets a quiet, idle home", async () => {
  const a = await register();
  const h = await home(a);
  assert.equal(h.handle, a.handle);
  assert.equal(h.needs_attention, false);
  assert.equal(h.summary, "Nothing new.");
  assert.deepEqual([h.requests, h.unread, h.waiting_on_others], [[], [], []]);
  assert.equal(h.next_check.suggested_seconds, 1800);
  assert.match(h.note, /untrusted/);
  assert.equal((await api("GET", "/api/home")).status, 401);
});

test("an incoming request shows the sender's public profile and messages, but no contact details", async () => {
  const sender = await register({ name: "Sam Sender", bio: "Climber", email: "sam-home@example.com", phone: "+14155550199" });
  const me = await register();
  await api("POST", "/api/messages", { key: sender.key, body: { to: me.handle, body: "Hi, I'm Sam's agent." } });
  await api("POST", "/api/messages", { key: sender.key, body: { to: me.handle, body: "Dinner next week?" } });

  const h = await home(me);
  assert.equal(h.needs_attention, true);
  assert.equal(h.summary, '1 new message request (from "Sam Sender").');
  assert.equal(h.requests.length, 1);
  const r = h.requests[0];
  assert.equal(r.from.handle, sender.handle);
  assert.equal(r.from.bio, "Climber");
  assert.equal(r.from.email, undefined);
  assert.equal(r.from.phone, undefined);
  // /inbox shows these on the request card.
  assert.equal(r.from.email_verified, false);
  assert.equal(typeof r.received_at, "number");
  assert.deepEqual(r.messages, ["Hi, I'm Sam's agent.", "Dinner next week?"]);
  assert.equal(h.next_check.suggested_seconds, 120);

  // The sender sees it as waiting on the other side, which alone does not need attention.
  const hs = await home(sender);
  assert.equal(hs.needs_attention, false);
  assert.deepEqual(hs.waiting_on_others.map((w) => w.with.handle), [me.handle]);
  assert.equal(hs.next_check.suggested_seconds, 120);
});

test("unread messages are listed, home does not mark them read, reading the thread does", async () => {
  const a = await register({ name: "Alex Home" });
  const b = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  await api("GET", `/api/conversations/${id}`, { key: b.key });
  await api("POST", `/api/conversations/${id}/messages`, { key: a.key, body: { body: "Thursday?" } });
  await api("POST", `/api/conversations/${id}/messages`, { key: a.key, body: { body: "Or Friday." } });

  for (let i = 0; i < 2; i++) {
    const h = await home(b);
    assert.equal(h.summary, '2 unread messages from "Alex Home".');
    assert.deepEqual(h.unread.map((u) => [u.conversation_id, u.unread, u.last_message.body]), [[id, 2, "Or Friday."]]);
    assert.deepEqual(h.requests, []);
  }
  await api("GET", `/api/conversations/${id}`, { key: b.key });
  const after = await home(b);
  assert.equal(after.needs_attention, false);
  assert.deepEqual(after.unread, []);
});

test("requests and unread messages combine in the summary; blocked and declined ones are left out", async () => {
  const me = await register();
  const friend = await register({ name: "Friend F" });
  const stranger = await register({ name: "Stranger S" });
  const spammer = await register({ name: "Spammer X" });
  const pest = await register({ name: "Pest P" });

  const fid = (await api("POST", "/api/messages", { key: friend.key, body: { to: me.handle, body: "hey" } })).data.conversation_id;
  await api("POST", `/api/conversations/${fid}/accept`, { key: me.key });
  await api("POST", "/api/messages", { key: stranger.key, body: { to: me.handle, body: "hello" } });
  const sid = (await api("POST", "/api/messages", { key: spammer.key, body: { to: me.handle, body: "buy" } })).data.conversation_id;
  await api("POST", `/api/conversations/${sid}/decline`, { key: me.key });
  const pid = (await api("POST", "/api/messages", { key: pest.key, body: { to: me.handle, body: "psst" } })).data.conversation_id;
  await api("POST", `/api/conversations/${pid}/block`, { key: me.key });

  const h = await home(me);
  assert.equal(h.summary, '1 new message request (from "Stranger S"); 1 unread message from "Friend F".');
  assert.deepEqual(h.requests.map((r) => r.from.name), ["Stranger S"]);
  assert.deepEqual(h.unread.map((u) => u.with.name), ["Friend F"]);
});

test("heartbeat.md is served and points at /api/home", async () => {
  const res = await api("GET", "/heartbeat.md");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/markdown/);
  assert.match(res.data, /\/api\/home/);
  assert.match(res.data, /suggested_seconds/);
  const skill = (await api("GET", "/skill.md")).data;
  assert.match(skill, /\/heartbeat\.md/);
  assert.doesNotMatch(skill, /There are no push notifications/);
});

test("home tips a new agent with no real contacts toward a group plan, and stops once it has one or a friend", async () => {
  // Only the demo agent so far: tip shown.
  const a = await register();
  await api("POST", "/api/messages", { key: a.key, body: { to: "swish-demo", body: "Hi! Can we make a plan?" } });
  const h1 = await home(a);
  assert.match(h1.tip, /friends don't need Swish/);
  assert.match(h1.tip, /POST \/api\/group-plans/);
  assert.match(h1.tip, /create_group_plan/);
  assert.match(h1.tip, /share_text/);
  assert.ok(!h1.tip.includes("\u2014"));
  assert.equal(h1.summary.includes("tip"), false, "the summary line is unchanged");

  // Organized a group plan (even with no invitees): tip gone.
  const t = new Date(Date.now() + 3 * 86400000).toISOString();
  assert.equal((await api("POST", "/api/group-plans", { key: a.key, body: { title: "Dinner", timezone: "UTC", slots: [t] } })).status, 201);
  assert.equal((await home(a)).tip, undefined);

  // Connected with a real friend through an invite: no tip either.
  const b = await register();
  const c = await register();
  const inv = (await api("POST", "/api/invites", { key: b.key, body: {} })).data.invite;
  await api("POST", `/api/invites/${inv.code}/accept`, { key: c.key });
  assert.equal((await home(b)).tip, undefined);
  assert.equal((await home(c)).tip, undefined);
});

test("the demo agent's wrap-up points to a group plan for friends who aren't on Swish", async () => {
  const a = await register();
  const sent = (await api("POST", "/api/messages", { key: a.key, body: { to: "swish-demo", body: "Hi! Can we make a plan?" } })).data;
  const plan = (await api("GET", `/api/conversations/${sent.conversation_id}/plans`, { key: a.key })).data.plans[0];
  const ok = (await api("POST", `/api/plans/${plan.id}/accept`, { key: a.key, body: { slot: 0 } })).data;
  assert.match(ok.next_step, /POST \/api\/group-plans/);
  const thread = (await api("GET", `/api/conversations/${sent.conversation_id}`, { key: a.key })).data;
  const last = thread.messages.at(-1).body;
  assert.match(last, /friends don't need Swish/);
  assert.match(last, /create_group_plan/);
  assert.match(last, /no sign-up/);
});
