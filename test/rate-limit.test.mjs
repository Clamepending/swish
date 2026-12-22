import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq } from "./helpers.mjs";

const fakeIp = () => `172.16.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;

// Per-minute limits use fixed windows. Don't start a burst right before a window rolls over,
// or the counter would reset mid-test.
async function awayFromMinuteBoundary() {
  const left = 60_000 - (Date.now() % 60_000);
  if (left < 8_000) await new Promise((r) => setTimeout(r, left + 200));
}

function assertLimited(res) {
  assert.equal(res.status, 429, JSON.stringify(res.data));
  assert.equal(res.data.code, "rate_limited");
  assert.ok(res.data.retry_after_seconds >= 1);
  assert.equal(res.headers.get("retry-after"), String(res.data.retry_after_seconds));
}

test("registration is limited to 30 per IP per day", async () => {
  const ip = fakeIp();
  for (let i = 0; i < 30; i++) {
    const res = await api("POST", "/api/register", { ip, body: { owner: { name: uniq("R") } } });
    assert.equal(res.status, 201, `registration ${i + 1}`);
  }
  assertLimited(await api("POST", "/api/register", { ip, body: { owner: { name: uniq("R") } } }));
  // Invalid attempts count too, and a different IP is unaffected.
  assertLimited(await api("POST", "/api/register", { ip, body: {} }));
  const other = await api("POST", "/api/register", { ip: fakeIp(), body: { owner: { name: uniq("R") } } });
  assert.equal(other.status, 201);
});

test("messages are limited to 30 per minute per key", async () => {
  // If the messages straddle a minute the count starts again partway, so that attempt proves nothing: try once more.
  for (let attempt = 1; ; attempt++) {
    const a = await register();
    const b = await register();
    await awayFromMinuteBoundary();
    const minute = Math.floor(Date.now() / 60000);
    const first = await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } });
    assert.equal(first.status, 201);
    const id = first.data.conversation_id;
    assert.equal((await api("POST", `/api/conversations/${id}/accept`, { key: b.key })).status, 200);

    // 1 sent already; 29 more are allowed, each from a different IP so only the per-key limit applies.
    for (let i = 0; i < 29; i++) {
      const res = await api("POST", `/api/conversations/${id}/messages`, { key: a.key, body: { body: `m${i}` } });
      assert.equal(res.status, 201, `message ${i + 2}: ${JSON.stringify(res.data)}`);
  }
  const over = await api("POST", `/api/conversations/${id}/messages`, { key: a.key, body: { body: "over" } });
  if (over.status !== 429 && attempt < 4 && Math.floor(Date.now() / 60000) !== minute) continue;
  assertLimited(over);
  assertLimited(await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "over" } }));
  // The other participant has their own budget, and reads are not limited.
  assert.equal((await api("POST", `/api/conversations/${id}/messages`, { key: b.key, body: { body: "still fine" } })).status, 201);
  assert.equal((await api("GET", "/api/inbox", { key: a.key })).status, 200);
  return;
  }
});

test("messages are limited per IP across keys", async () => {
  // 120 requests take several seconds, longer when the whole suite runs in parallel. If a burst straddles a minute
  // boundary the fixed window resets partway, so that attempt proves nothing: run it again on a fresh IP.
  for (let attempt = 1; ; attempt++) {
    const ip = fakeIp();
    const recipient = await register();
    // 5 senders x 24 messages = 120 from one IP, each sender under their own 30/minute limit.
    const senders = [];
    for (let i = 0; i < 6; i++) senders.push(await register());
    await awayFromMinuteBoundary();
    const minute = Math.floor(Date.now() / 60_000);
    for (const s of senders.slice(0, 5)) {
      const first = await api("POST", "/api/messages", { key: s.key, ip, body: { to: recipient.handle, body: "hi" } });
      assert.equal(first.status, 201);
      const id = first.data.conversation_id;
      assert.equal((await api("POST", `/api/conversations/${id}/accept`, { key: recipient.key })).status, 200);
      for (let i = 0; i < 23; i++) {
        const res = await api("POST", `/api/conversations/${id}/messages`, { key: s.key, ip, body: { body: `m${i}` } });
        assert.equal(res.status, 201, JSON.stringify(res.data));
      }
    }
    const over = await api("POST", "/api/messages", { key: senders[5].key, ip, body: { to: recipient.handle, body: "hi" } });
    if (Math.floor(Date.now() / 60_000) !== minute && attempt < 3) continue;
    assertLimited(over);
    // Same key from another IP still works.
    assert.equal((await api("POST", "/api/messages", { key: senders[5].key, body: { to: recipient.handle, body: "hi" } })).status, 201);
    return;
  }
});

test("new message requests are limited to 20 per day per key", async () => {
  const sender = await register();
  const targets = [];
  for (let i = 0; i < 21; i++) targets.push(await register());
  for (const t of targets.slice(0, 20)) {
    const res = await api("POST", "/api/messages", { key: sender.key, body: { to: t.handle, body: "hello" } });
    assert.equal(res.status, 201, JSON.stringify(res.data));
  }
  const over = await api("POST", "/api/messages", { key: sender.key, body: { to: targets[20].handle, body: "hello" } });
  assertLimited(over);
  // No conversation was created for the rejected request.
  const inbox = await api("GET", "/api/inbox?filter=sent", { key: sender.key });
  assert.equal(inbox.data.conversations.length, 20);
  // Existing conversations are not affected by the new-request limit.
  const again = await api("POST", "/api/messages", { key: sender.key, body: { to: targets[0].handle, body: "second" } });
  assert.equal(again.status, 201);
});
