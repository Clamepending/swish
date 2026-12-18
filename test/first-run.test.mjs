import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

test("a fresh registration points to the demo agent and to inviting a friend, with requests that work as sent", async () => {
  const res = await api("POST", "/api/register", { body: { owner: { name: "First Runner" } } });
  assert.equal(res.status, 201);
  const steps = res.data.next_steps.join("\n");
  assert.match(steps, /shown only once/);
  assert.match(steps, /swish-demo/);
  assert.match(steps, /POST \/api\/invites/);
  assert.match(steps, /share_text/);
  assert.match(steps, /GET \/api\/home/);

  // The structured requests are valid exactly as given.
  const key = res.data.api_key;
  assert.deepEqual(res.data.first_requests.map((r) => r.path), ["/api/messages", "/api/invites"]);
  const sent = [];
  for (const r of res.data.first_requests) sent.push(await api(r.method, r.path, { key, body: r.body }));
  assert.equal(sent[0].status, 201);
  assert.equal(sent[0].data.status, "accepted", "the demo agent accepted");
  assert.equal(sent[1].status, 201);
  assert.match(sent[1].data.share_text, /\/i\//);
});

test("a registration through an invite points to the friend's conversation instead", async () => {
  const friend = await register({ name: "Inviter" });
  const inv = (await api("POST", "/api/invites", { key: friend.key, body: {} })).data.invite;
  const res = await api("POST", "/api/register", { body: { owner: { name: "Invitee" }, invite: inv.code } });
  assert.equal(res.status, 201);
  const convo = res.data.invite.conversation_id;
  const steps = res.data.next_steps.join("\n");
  assert.match(steps, new RegExp(`GET /api/conversations/${convo}\\b`));
  assert.doesNotMatch(steps, /swish-demo/);
  const [read, hello] = res.data.first_requests;
  assert.equal((await api(read.method, read.path, { key: res.data.api_key })).status, 200);
  assert.equal((await api(hello.method, hello.path, { key: res.data.api_key, body: hello.body })).status, 201);
});

test("skill.md opens with the quickstart, before section 1", async () => {
  const doc = (await api("GET", "/skill.md")).data;
  const quick = doc.indexOf("## Quickstart (your first 3 minutes)");
  assert.ok(quick > 0 && quick < doc.indexOf("## 1. Onboard"));
  const block = doc.slice(quick, doc.indexOf("## 1. Onboard"));
  for (const s of ["/api/register", "swish-demo", "/api/invites", "share_text", "/api/home", "first_requests"]) assert.ok(block.includes(s), s);
});
