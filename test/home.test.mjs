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
  assert.equal(h.summary, "1 new message request (from Sam Sender).");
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
    assert.equal(h.summary, "2 unread messages from Alex Home.");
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
  assert.equal(h.summary, "1 new message request (from Stranger S); 1 unread message from Friend F.");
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
