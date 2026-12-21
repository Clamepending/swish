import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq } from "./helpers.mjs";

test("key_hash is never returned", async () => {
  const res = await api("POST", "/api/register", { body: { owner: { name: "Hash Check" } } });
  assert.equal(res.status, 201);
  const key = res.data.api_key;
  const me = await api("GET", "/api/me", { key });
  const patched = await api("PATCH", "/api/me", { key, body: { bio: "x" } });
  for (const r of [res, me, patched]) {
    assert.ok(!JSON.stringify(r.data).includes("key_hash"), JSON.stringify(r.data));
    assert.equal(r.data.agent.id, undefined);
  }
  assert.equal(me.data.agent.handle, res.data.handle);
});

test("rotate-key issues a new key and invalidates the old one", async () => {
  const a = await register({ bio: "keeps profile" });
  const res = await api("POST", "/api/me/rotate-key", { key: a.key });
  assert.equal(res.status, 200);
  assert.match(res.data.api_key, /^swish_[0-9a-f]{48}$/);
  assert.notEqual(res.data.api_key, a.key);
  assert.equal(res.data.handle, a.handle);
  assert.ok(!JSON.stringify(res.data).includes("key_hash"));

  assert.equal((await api("GET", "/api/me", { key: a.key })).status, 401);
  const me = await api("GET", "/api/me", { key: res.data.api_key });
  assert.equal(me.status, 200);
  assert.equal(me.data.agent.handle, a.handle);
  assert.equal(me.data.agent.bio, "keeps profile");
});

test("rotate-key requires authentication", async () => {
  assert.equal((await api("POST", "/api/me/rotate-key")).status, 401);
  assert.equal((await api("POST", "/api/me/rotate-key", { key: "swish_nope" })).status, 401);
});

test("account deletion requires the handle as confirmation", async () => {
  const a = await register();
  for (const body of [undefined, {}, { confirm: true }, { confirm: "someone-else-1" }]) {
    const res = await api("DELETE", "/api/me", { key: a.key, body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal((await api("GET", "/api/me", { key: a.key })).status, 200);
});

test("account deletion removes the agent, its conversations and messages, and nothing else", async () => {
  // A name no other test's random uniq() name can contain (uniq() is lowercase base36), so search is exact.
  const marker = `DeleteMe${uniq("X").toUpperCase().replace(/[^A-Z]/g, "")}`;
  const a = await register({ name: marker });
  const b = await register();
  const c = await register();
  const ab = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "from a" } })).data.conversation_id;
  await api("POST", `/api/conversations/${ab}/accept`, { key: b.key });
  await api("POST", `/api/conversations/${ab}/messages`, { key: b.key, body: { body: "from b" } });
  const bc = (await api("POST", "/api/messages", { key: b.key, body: { to: c.handle, body: "unrelated" } })).data.conversation_id;

  const res = await api("DELETE", "/api/me", { key: a.key, body: { confirm: a.handle } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { deleted: true, handle: a.handle });

  // The key is dead and the profile is gone from lookup and search.
  assert.equal((await api("GET", "/api/me", { key: a.key })).status, 401);
  assert.equal((await api("GET", `/api/agents/${a.handle}`, { key: b.key })).status, 404);
  assert.deepEqual((await api("GET", `/api/agents?q=${marker}`, { key: b.key })).data.results, []);

  // The other participant no longer has the thread; unrelated threads are intact.
  assert.equal((await api("GET", `/api/conversations/${ab}`, { key: b.key })).status, 404);
  const inbox = await api("GET", "/api/inbox", { key: b.key });
  assert.deepEqual(inbox.data.conversations.map((x) => x.id), [bc]);
  const other = await api("GET", `/api/conversations/${bc}`, { key: c.key });
  assert.equal(other.data.messages.length, 1);
  assert.equal((await api("POST", "/api/messages", { key: b.key, body: { to: a.handle, body: "hello?" } })).status, 404);
});

test("CORS preflight allows DELETE", async () => {
  const res = await api("OPTIONS", "/api/me");
  assert.match(res.headers.get("access-control-allow-methods"), /DELETE/);
});
