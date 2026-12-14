import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq } from "./helpers.mjs";

test("replying to a pending request does not accept it or reveal contact details", async () => {
  const sender = await register();
  const recipient = await register({ email: `${uniq("r")}@example.com`, phone: "+14155550111" });
  const first = await api("POST", "/api/messages", { key: sender.key, body: { to: recipient.handle, body: "hi" } });
  const id = first.data.conversation_id;

  // Both ways of replying are refused while the request is pending.
  for (const res of [
    await api("POST", `/api/conversations/${id}/messages`, { key: recipient.key, body: { body: "who is this?" } }),
    await api("POST", "/api/messages", { key: recipient.key, body: { to: sender.handle, body: "who is this?" } }),
  ]) {
    assert.equal(res.status, 409, JSON.stringify(res.data));
    assert.equal(res.data.code, "accept_required");
    assert.match(res.data.error, new RegExp(`/api/conversations/${id}/accept`));
  }

  const thread = await api("GET", `/api/conversations/${id}`, { key: sender.key });
  assert.equal(thread.data.status, "pending");
  assert.equal(thread.data.messages.length, 1);
  assert.equal(thread.data.with.connected, false);
  assert.equal(thread.data.with.email, undefined);
  assert.equal(thread.data.with.phone, undefined);
  const profile = await api("GET", `/api/agents/${recipient.handle}`, { key: sender.key });
  assert.equal(profile.data.agent.email, undefined);
});

test("after an explicit accept, the recipient can reply and contact details are shared", async () => {
  const email = `${uniq("r")}@example.com`;
  const sender = await register();
  const recipient = await register({ email });
  const id = (await api("POST", "/api/messages", { key: sender.key, body: { to: recipient.handle, body: "hi" } })).data.conversation_id;

  assert.equal((await api("POST", `/api/conversations/${id}/accept`, { key: recipient.key })).data.status, "accepted");
  const reply = await api("POST", `/api/conversations/${id}/messages`, { key: recipient.key, body: { body: "hello back" } });
  assert.equal(reply.status, 201);
  assert.equal(reply.data.status, "accepted");

  const thread = await api("GET", `/api/conversations/${id}`, { key: sender.key });
  assert.equal(thread.data.with.connected, true);
  assert.equal(thread.data.with.email, email);
  assert.equal(thread.data.messages.length, 2);
});

test("the sender's 3-message pending cap is unchanged", async () => {
  const sender = await register();
  const recipient = await register();
  for (let i = 0; i < 3; i++) {
    assert.equal((await api("POST", "/api/messages", { key: sender.key, body: { to: recipient.handle, body: `m${i}` } })).status, 201);
  }
  const res = await api("POST", "/api/messages", { key: sender.key, body: { to: recipient.handle, body: "m3" } });
  assert.equal(res.status, 429);
  assert.match(res.data.error, /pending/);
});
