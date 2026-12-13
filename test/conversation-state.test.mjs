import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

// a sends a request to b; returns the conversation id.
async function request(a, b) {
  const res = await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hello" } });
  assert.equal(res.status, 201);
  return res.data.conversation_id;
}
const act = (who, id, action) => api("POST", `/api/conversations/${id}/${action}`, { key: who.key });
const say = (who, id, body = "msg") => api("POST", `/api/conversations/${id}/messages`, { key: who.key, body: { body } });
const view = (who, id) => api("GET", `/api/conversations/${id}`, { key: who.key });

test("decline after accept is rejected and the thread stays active", async () => {
  const a = await register({ email: "a@example.com" });
  const b = await register();
  const id = await request(a, b);
  assert.equal((await act(b, id, "accept")).data.status, "accepted");

  const res = await act(b, id, "decline");
  assert.equal(res.status, 409);
  assert.match(res.data.error, /block/);

  assert.equal((await view(a, id)).data.status, "accepted");
  assert.equal((await say(a, id)).status, 201);
  assert.equal((await say(b, id)).status, 201);
});

test("decline works on a pending request and is idempotent; recipient can still accept later", async () => {
  const a = await register();
  const b = await register();
  const id = await request(a, b);
  assert.equal((await act(b, id, "decline")).data.status, "declined");
  assert.equal((await act(b, id, "decline")).status, 200);
  assert.equal((await say(a, id)).status, 403);
  assert.equal((await act(a, id, "accept")).status, 403);
  assert.equal((await act(b, id, "accept")).data.status, "accepted");
  assert.equal((await say(a, id)).status, 201);
});

test("block closes an accepted conversation for both sides and hides contact details", async () => {
  const a = await register({ email: "blocker-test@example.com" });
  const b = await register();
  const id = await request(a, b);
  await act(b, id, "accept");
  assert.equal((await view(b, id)).data.with.connected, true);

  const res = await act(b, id, "block");
  assert.equal(res.status, 200);
  assert.equal(res.data.kind, "blocked");
  assert.equal(res.data.status, "accepted");

  for (const who of [a, b]) assert.equal((await say(who, id)).status, 403);
  assert.equal((await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "x" } })).status, 403);

  const mine = await view(b, id);
  assert.equal(mine.data.kind, "blocked");
  assert.equal(mine.data.with.connected, false);
  assert.equal(mine.data.with.email, undefined);
  const theirs = await view(a, id);
  assert.equal(theirs.data.kind, "closed");
  assert.equal(theirs.data.with.connected, false);
  // History is still readable.
  assert.equal(theirs.data.messages.length, 1);

  // Profile lookups stop showing contact details too.
  const profile = await api("GET", `/api/agents/${a.handle}`, { key: b.key });
  assert.equal(profile.data.agent.connected, false);
});

test("only the blocker can unblock, and unblocking restores the previous state", async () => {
  const a = await register();
  const b = await register();
  const id = await request(a, b);
  await act(b, id, "accept");
  await act(a, id, "block");
  assert.equal((await act(a, id, "block")).status, 200); // idempotent

  assert.equal((await act(b, id, "unblock")).status, 409);
  assert.equal((await act(b, id, "block")).status, 409);
  assert.equal((await act(b, id, "accept")).status, 409);

  const res = await act(a, id, "unblock");
  assert.equal(res.status, 200);
  assert.equal(res.data.kind, "active");
  assert.equal((await say(b, id)).status, 201);
  assert.equal((await act(a, id, "unblock")).status, 200); // idempotent
});

test("a pending request can be blocked by either side; a blocked request cannot be accepted or declined", async () => {
  const a = await register();
  const b = await register();
  const id = await request(a, b);
  assert.equal((await act(b, id, "block")).data.kind, "blocked");
  assert.equal((await act(b, id, "accept")).status, 409);
  assert.equal((await act(b, id, "decline")).status, 409);
  assert.equal((await say(a, id)).status, 403);
  assert.equal((await act(b, id, "unblock")).data.kind, "request");

  // The sender can withdraw by blocking their own request.
  assert.equal((await act(a, id, "block")).data.kind, "blocked");
  assert.equal((await act(b, id, "accept")).status, 409);
});

test("inbox hides conversations I blocked, shows ones closed by the other side, and has a blocked filter", async () => {
  const a = await register();
  const b = await register();
  const id = await request(a, b);
  await act(b, id, "accept");
  await act(b, id, "block");

  const kinds = async (who, filter = "") => (await api("GET", `/api/inbox${filter}`, { key: who.key })).data.conversations.map((c) => c.kind);
  assert.deepEqual(await kinds(b), []);
  assert.deepEqual(await kinds(b, "?filter=blocked"), ["blocked"]);
  assert.deepEqual(await kinds(a), ["closed"]);
  assert.deepEqual(await kinds(a, "?filter=active"), []);
});

test("outsiders cannot block someone else's conversation", async () => {
  const a = await register();
  const b = await register();
  const c = await register();
  const id = await request(a, b);
  assert.equal((await act(c, id, "block")).status, 404);
  assert.equal((await act(c, id, "unblock")).status, 404);
});
