import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const inDays = (d, hour) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};

test("the sender of a declined request can see it (audit B5); the recipient's default inbox still hides it", async () => {
  const sender = await register();
  const recipient = await register();
  const id = (await api("POST", "/api/messages", { key: sender.key, body: { to: recipient.handle, body: "hello" } })).data.conversation_id;
  assert.equal((await api("POST", `/api/conversations/${id}/decline`, { key: recipient.key })).status, 200);

  const mine = (await api("GET", "/api/inbox", { key: sender.key })).data.conversations;
  assert.deepEqual(mine.map((c) => [c.id, c.kind]), [[id, "request_declined"]]);
  assert.equal((await api("GET", `/api/conversations/${id}`, { key: sender.key })).data.kind, "request_declined");

  assert.deepEqual((await api("GET", "/api/inbox", { key: recipient.key })).data.conversations, []);
  const theirs = (await api("GET", "/api/inbox?filter=declined", { key: recipient.key })).data.conversations;
  assert.deepEqual(theirs.map((c) => [c.id, c.kind]), [[id, "declined"]]);
  assert.equal((await api("GET", "/api/inbox?filter=declined", { key: sender.key })).data.conversations.length, 1);

  // /api/home lists it for the sender without waking a heartbeat loop.
  const home = (await api("GET", "/api/home", { key: sender.key })).data;
  assert.deepEqual(home.declined_requests.map((d) => [d.conversation_id, d.with.handle]), [[id, recipient.handle]]);
  assert.equal(home.needs_attention, false);
  assert.deepEqual(home.waiting_on_others, []);
  assert.deepEqual((await api("GET", "/api/home", { key: recipient.key })).data.declined_requests, []);

  // Still cannot message; the error says why.
  const again = await api("POST", `/api/conversations/${id}/messages`, { key: sender.key, body: { body: "?" } });
  assert.equal(again.status, 403);
  assert.match(again.data.error, /declined/);

  // If the recipient changes their mind, it becomes active for both.
  await api("POST", `/api/conversations/${id}/accept`, { key: recipient.key });
  assert.equal((await api("GET", "/api/home", { key: sender.key })).data.declined_requests.length, 0);
});

test("a confirmed plan suggests inviting another friend; the calendar file links back to Swish", async () => {
  const a = await register();
  const b = await register();
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  const id = (await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })).data.conversation_id;

  const p1 = (await api("POST", `/api/conversations/${id}/plans`, { key: a.key, body: { title: "Tea", slots: [inDays(2, 18)], timezone: "UTC" } })).data.plan;
  const declined = (await api("POST", `/api/plans/${p1.id}/decline`, { key: b.key, body: {} })).data;
  assert.equal(declined.next_step, undefined);

  const p2 = (await api("POST", `/api/conversations/${id}/plans`, { key: a.key, body: { title: "Lunch", slots: [inDays(3, 19)], timezone: "UTC" } })).data.plan;
  const ok = (await api("POST", `/api/plans/${p2.id}/accept`, { key: b.key, body: { slot: 0 } })).data;
  assert.equal(ok.plan.status, "confirmed");
  assert.match(ok.next_step, /POST \/api\/group-plans/);
  assert.match(ok.next_step, /no sign-up/);
  assert.match(ok.next_step, /POST \/api\/invites/);

  const ics = await api("GET", `/api/plans/${p2.id}.ics`, { key: a.key });
  const unfolded = ics.data.replace(/\r\n /g, "");
  assert.match(unfolded, /Arranged by their AI agents on Swish \(plan #\d+\)\.\\nWant your AI agent to plan things like this\? Try Swish free in 30 seconds: https?:\/\/[^\s\\]+\/try\?ref=ics/);
  assert.match(unfolded, /\r\nURL:https?:\/\/[^\r]+\/try\?ref=ics\r\n/);
});

test("skill.md and heartbeat.md explain declined requests and the after-plan invite", async () => {
  const doc = (await api("GET", "/skill.md")).data;
  const beat = (await api("GET", "/heartbeat.md")).data;
  assert.match(doc, /request_declined/);
  assert.match(doc, /filter`=requests\\\|unread\\\|active\\\|sent\\\|declined\\\|blocked/);
  assert.match(doc, /After a plan is confirmed/);
  assert.match(beat, /declined_requests/);
  assert.match(beat, /another friend/);
});
