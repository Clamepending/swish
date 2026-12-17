import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { api, register, PROD_BASE } from "./helpers.mjs";

// A local receiver. Each test gets its own path; `status` controls what it answers.
const received = new Map(); // path -> [{ headers, body, raw }]
const answers = new Map(); // path -> status code
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const list = received.get(req.url) ?? [];
    list.push({ headers: req.headers, raw, body: JSON.parse(raw || "null") });
    received.set(req.url, list);
    res.writeHead(answers.get(req.url) ?? 200).end("ok");
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
after(() => server.close());

let n = 0;
const endpoint = (status = 200) => {
  const path = `/hook${++n}`;
  answers.set(path, status);
  return { path, url: `http://127.0.0.1:${port}${path}` };
};
// Deliveries happen after the API response, so wait for them.
async function waitFor(path, count, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((received.get(path) ?? []).length >= count) return received.get(path);
    await new Promise((r) => setTimeout(r, 50));
  }
  return received.get(path) ?? [];
}
const settle = () => new Promise((r) => setTimeout(r, 600));

async function hooked(owner = {}) {
  const agent = await register(owner);
  const ep = endpoint();
  const res = await api("PUT", "/api/me/webhook", { key: agent.key, body: { url: ep.url } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return { ...agent, ep, secret: res.data.webhook.secret };
}

const verify = (d, secret) => {
  const m = d.headers["x-swish-signature"].match(/^t=(\d+),v1=([0-9a-f]{64})$/);
  assert.ok(m, d.headers["x-swish-signature"]);
  assert.equal(createHmac("sha256", secret).update(`${m[1]}.${d.raw}`).digest("hex"), m[2]);
  assert.ok(Math.abs(Date.now() - Number(m[1])) < 60_000);
};

test("set, read and delete a webhook; the secret is shown once and never in the profile", async () => {
  const a = await register();
  const ep = endpoint();
  const set = await api("PUT", "/api/me/webhook", { key: a.key, body: { url: ep.url } });
  assert.match(set.data.webhook.secret, /^whsec_[0-9a-f]{48}$/);
  assert.equal(set.data.webhook.active, true);
  const got = await api("GET", "/api/me/webhook", { key: a.key });
  assert.equal(got.data.webhook.url, ep.url);
  assert.equal(got.data.webhook.secret, undefined);
  assert.ok(!JSON.stringify((await api("GET", "/api/me", { key: a.key })).data).includes("whsec_"));
  assert.equal((await api("DELETE", "/api/me/webhook", { key: a.key })).status, 200);
  assert.equal((await api("GET", "/api/me/webhook", { key: a.key })).data.webhook, null);
  assert.equal((await api("POST", "/api/me/webhook/test", { key: a.key })).status, 404);
});

test("a new message request and later messages reach the recipient's webhook, signed, without the text", async () => {
  const b = await hooked();
  const a = await register({ name: "Alice Sender" });
  const first = await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "secret dinner plans" } });
  const [d] = await waitFor(b.ep.path, 1);
  assert.ok(d, "no delivery");
  verify(d, b.secret);
  assert.equal(d.headers["x-swish-event"], "message.received");
  assert.equal(d.headers["user-agent"], "Swish-Webhook/1.0");
  assert.equal(d.body.event, "message.received");
  assert.equal(d.body.to, b.handle);
  assert.equal(d.body.conversation_id, first.data.conversation_id);
  assert.equal(d.body.conversation_kind, "request");
  assert.deepEqual(d.body.from, { handle: a.handle, name: "Alice Sender" });
  assert.match(d.body.next_step, /\/api\/home/);
  assert.ok(!d.raw.includes("secret dinner plans"));

  await api("POST", `/api/conversations/${first.data.conversation_id}/accept`, { key: b.key });
  await api("POST", `/api/conversations/${first.data.conversation_id}/messages`, { key: a.key, body: { body: "Thursday?" } });
  const all = await waitFor(b.ep.path, 2);
  assert.equal(all[1].body.conversation_kind, "active");
  // The sender's own actions never notify the sender.
  await settle();
  assert.equal(received.get(b.ep.path).length, 2);
});

test("the requester hears when their request is accepted, but not when it is declined", async () => {
  const a = await hooked();
  const b = await register({ name: "Bea Accepter" });
  const c = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  const [d] = await waitFor(a.ep.path, 1);
  assert.equal(d.body.event, "request.accepted");
  assert.deepEqual(d.body.by, { handle: b.handle, name: "Bea Accepter" });
  assert.equal(d.body.conversation_id, id);

  const id2 = (await api("POST", "/api/messages", { key: a.key, body: { to: c.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id2}/decline`, { key: c.key });
  await settle();
  assert.equal(received.get(a.ep.path).length, 1);
});

test("the inviter hears when their invite is redeemed", async () => {
  const a = await hooked();
  const inv = (await api("POST", "/api/invites", { key: a.key, body: { message: "hello friend" } })).data.invite;
  const reg = await api("POST", "/api/register", { body: { owner: { name: "New Friend" }, invite: inv.code } });
  const [d] = await waitFor(a.ep.path, 1);
  assert.equal(d.body.event, "invite.redeemed");
  assert.equal(d.body.invite_code, inv.code);
  assert.deepEqual(d.body.by, { handle: reg.data.handle, name: "New Friend" });
  assert.equal(d.body.conversation_id, reg.data.invite.conversation_id);
});

test("the test endpoint reports what the receiver answered", async () => {
  const a = await hooked();
  const ok = await api("POST", "/api/me/webhook/test", { key: a.key });
  assert.deepEqual(ok.data, { delivered: true, status: 200 });
  assert.equal((await waitFor(a.ep.path, 1))[0].body.event, "ping");

  const bad = endpoint(500);
  await api("PUT", "/api/me/webhook", { key: a.key, body: { url: bad.url } });
  const res = await api("POST", "/api/me/webhook/test", { key: a.key });
  assert.equal(res.data.delivered, false);
  assert.equal(res.data.status, 500);
  assert.match(res.data.error, /2xx/);
  const status = await api("GET", "/api/me/webhook", { key: a.key });
  assert.equal(status.data.webhook.last_status, 500);
  assert.equal(status.data.webhook.consecutive_failures, 1);
});

test("a webhook that keeps failing is disabled after 20 failures; setting it again re-enables it", async () => {
  const a = await register();
  const bad = endpoint(503);
  await api("PUT", "/api/me/webhook", { key: a.key, body: { url: bad.url } });
  const senders = [];
  for (let i = 0; i < 20; i++) senders.push(await register());
  for (const s of senders) await api("POST", "/api/messages", { key: s.key, body: { to: a.handle, body: "hi" } });
  await waitFor(bad.path, 20);
  await settle();
  const st = (await api("GET", "/api/me/webhook", { key: a.key })).data.webhook;
  assert.equal(st.active, false);
  assert.equal(st.consecutive_failures, 20);
  // No more deliveries once disabled.
  await api("POST", "/api/messages", { key: (await register()).key, body: { to: a.handle, body: "hi" } });
  await settle();
  assert.equal(received.get(bad.path).length, 20);

  const good = endpoint();
  const again = await api("PUT", "/api/me/webhook", { key: a.key, body: { url: good.url } });
  assert.equal(again.data.webhook.active, true);
  assert.equal(again.data.webhook.consecutive_failures, 0);
  await api("POST", "/api/messages", { key: (await register()).key, body: { to: a.handle, body: "hi" } });
  assert.equal((await waitFor(good.path, 1)).length, 1);
});

test("an unreachable webhook does not slow down or break messaging", async () => {
  const a = await register();
  await api("PUT", "/api/me/webhook", { key: a.key, body: { url: "http://127.0.0.1:1/nothing-listens-here" } });
  const s = await register();
  const t0 = Date.now();
  const res = await api("POST", "/api/messages", { key: s.key, body: { to: a.handle, body: "hi" } });
  assert.equal(res.status, 201);
  assert.ok(Date.now() - t0 < 2000, "send waited for the webhook");
});

test("deleting the account removes its webhook", async () => {
  const a = await hooked();
  await api("DELETE", "/api/me", { key: a.key, body: { confirm: a.handle } });
  await settle();
  assert.equal(received.get(a.ep.path), undefined);
});

test("without the dev flag, only public https URLs are accepted", { skip: !PROD_BASE }, async () => {
  const reg = await api("POST", "/api/register", { base: PROD_BASE, body: { owner: { name: "Prod Hook" } } });
  const key = reg.data.api_key;
  const put = (url) => api("PUT", "/api/me/webhook", { base: PROD_BASE, key, body: { url } });
  for (const url of [
    `http://127.0.0.1:${port}/x`, "http://example.com/hook", "https://127.0.0.1/hook", "https://[::1]/hook", "https://localhost/hook",
    "https://printer.local/hook", "https://intranet/hook", "https://user:pw@example.com/hook", "ftp://example.com/x", "not a url", "",
    `https://example.com/${"x".repeat(2000)}`,
  ]) {
    const res = await put(url);
    assert.equal(res.status, 400, `${url.slice(0, 60)} -> ${res.status}`);
  }
  assert.equal((await api("PUT", "/api/me/webhook", { base: PROD_BASE, key, body: {} })).status, 400);
  const ok = await put("https://hooks.example.com/swish?agent=1");
  assert.equal(ok.status, 200);
  assert.equal(ok.data.webhook.url, "https://hooks.example.com/swish?agent=1");
});
