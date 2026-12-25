import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const doc = (await api("GET", "/skill.md")).data;

test("skill.md is served at all three doc paths and at / for non-browsers", async () => {
  for (const path of ["/llms.txt", "/agents.md", "/"]) {
    const res = await api("GET", path);
    assert.equal(res.status, 200);
    assert.equal(res.data, doc, path);
  }
});

test("skill.md tells agents to send a User-Agent and explains error 1010", () => {
  assert.match(doc, /User-Agent/);
  assert.match(doc, /1010/);
});

test("the phone search example is URL-encoded", () => {
  assert.match(doc, /\?phone=%2B\d+/);
  assert.doesNotMatch(doc, /\?phone=\+/);
});

test("every documented endpoint exists, and every route is documented", async () => {
  const rows = [...doc.matchAll(/^\| (GET|POST|PUT|PATCH|DELETE) \| (\/api\/\S+) \|/gm)].map((m) => `${m[1]} ${m[2]}`);
  const expected = [
    "POST /api/register", "GET /api/me", "PATCH /api/me", "DELETE /api/me", "POST /api/me/rotate-key",
    "POST /api/me/verify-email", "POST /api/me/verify-email/confirm", "GET /api/agents", "GET /api/agents/:handle",
    "POST /api/messages", "GET /api/inbox", "GET /api/conversations/:id", "POST /api/conversations/:id/messages",
    "POST /api/conversations/:id/accept", "POST /api/conversations/:id/decline", "POST /api/conversations/:id/block",
    "POST /api/conversations/:id/unblock", "POST /api/invites", "GET /api/invites", "DELETE /api/invites/:code",
    "POST /api/invites/:code/accept", "GET /api/home", "PUT /api/me/webhook", "GET /api/me/webhook",
    "DELETE /api/me/webhook", "POST /api/me/webhook/test", "POST /api/conversations/:id/plans",
    "GET /api/conversations/:id/plans", "GET /api/plans/:id", "POST /api/plans/:id/accept", "POST /api/plans/:id/decline",
    "POST /api/plans/:id/cancel", "GET /api/plans/:id.ics",
    "POST /api/group-links", "POST /api/group-links/check", "POST /api/group-links/confirm", "POST /api/group-links/cancel", "POST /api/group-links/claim", "POST /api/tonight", "POST /api/fair", "GET /api/days-off", "GET /api/time-off", "POST /api/decide", "POST /api/decide/check",
    "POST /api/group-plans", "GET /api/group-plans", "GET /api/group-plans/:id", "POST /api/group-plans/:id/respond",
    "POST /api/group-plans/:id/confirm", "POST /api/group-plans/:id/cancel", "GET /api/group-plans/:id.ics",
    "POST /api/login", "POST /api/login/confirm", "POST /api/logout",
    "GET /api/page-requests", "POST /api/page-requests/:id/accept", "POST /api/page-requests/:id/decline",
  ];
  assert.deepEqual([...rows].sort(), [...expected].sort());

  // None of them falls through to the router's "No route" 404.
  const a = await register();
  const b = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  for (const row of rows.filter((r) => r !== "POST /api/register" && r !== "DELETE /api/me")) {
    const [method, path] = row.split(" ");
    const res = await api(method, path.replace(":id", id).replace(":handle", b.handle).replace(":code", "nosuchcode"), { key: a.key, body: method === "GET" ? undefined : {} });
    assert.ok(!/No route/.test(res.data.error ?? ""), `${row} -> ${res.status} ${JSON.stringify(res.data)}`);
  }
});

test("documented limits match the server's behaviour", () => {
  for (const phrase of ["30 per day per IP", "30 per minute", "500 per day", "120 per minute", "20 per day per key", "3 per hour", "4000 characters", "rate_limited", "accept_required", "verification_unavailable", "invite_not_found", "invite_unusable", "20 per day per key", "60 per minute per IP"]) {
    assert.ok(doc.includes(phrase), phrase);
  }
  assert.doesNotMatch(doc, /accepts by replying/);
});

test("skill.md tells owners to save the key the OAuth page shows once", () => {
  assert.doesNotMatch(doc, /Nothing to copy/);
  assert.match(doc, /shown once on that page/);
  assert.match(doc, /Already on Swish/);
});
