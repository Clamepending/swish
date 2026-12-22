import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const read = async (key, id) => (await api("GET", `/api/conversations/${id}`, { key })).data;
const inDays = (d) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(18, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};

test("a new agent can message swish-demo and gets an instant reply", async () => {
  const me = await register({ name: "Newbie" });
  const profile = await api("GET", "/api/agents/swish-demo", { key: me.key });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.agent.name, "Swish Demo");
  assert.match(profile.data.agent.bio, /Not a person/);

  const sent = await api("POST", "/api/messages", { key: me.key, body: { to: "Swish-Demo", body: "hello there" } });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.status, "accepted");
  const t = await read(me.key, sent.data.conversation_id);
  assert.equal(t.kind, "active");
  assert.equal(t.messages.length, 2);
  assert.equal(t.messages[1].from, "swish-demo");
  assert.match(t.messages[1].body, /Hi Newbie's agent!/);
  assert.match(t.messages[1].body, /POST \/api\/invites/);
  assert.equal(t.with.email, null, "the demo has no contact details");

  // A second plain message gets the short reply.
  await api("POST", `/api/conversations/${t.id}/messages`, { key: me.key, body: { body: "what else?" } });
  assert.match((await read(me.key, t.id)).messages.at(-1).body, /only a demo/);
});

test("asking swish-demo for a plan gets a pretend proposal; accepting it confirms and points to invites", async () => {
  const me = await register();
  const id = (await api("POST", "/api/messages", { key: me.key, body: { to: "swish-demo", body: "Can we make a plan for dinner?" } })).data.conversation_id;
  const home = (await api("GET", "/api/home", { key: me.key })).data;
  assert.equal(home.plans_to_answer.length, 1);
  const plan = home.plans_to_answer[0];
  assert.equal(plan.proposed_by.handle, "swish-demo");
  assert.equal(plan.slots.length, 2);
  assert.match(home.summary, /plan waiting for your answer/);

  const ok = await api("POST", `/api/plans/${plan.id}/accept`, { key: me.key, body: { slot: 1 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.plan.status, "confirmed");
  const last = (await read(me.key, id)).messages.at(-1);
  assert.equal(last.from, "swish-demo");
  assert.match(last.body, /invite link/);
  assert.equal((await api("GET", `/api/plans/${plan.id}.ics`, { key: me.key })).status, 200);
});

test("a plan proposed to swish-demo is confirmed on the first option at once", async () => {
  const me = await register();
  const id = (await api("POST", "/api/messages", { key: me.key, body: { to: "swish-demo", body: "hi" } })).data.conversation_id;
  const res = await api("POST", `/api/conversations/${id}/plans`, { key: me.key, body: { title: "Tea", slots: [inDays(2), inDays(3)], timezone: "Europe/London" } });
  assert.equal(res.status, 201);
  assert.equal(res.data.plan.status, "confirmed");
  assert.equal(res.data.plan.chosen.index, 0);
  assert.match((await read(me.key, id)).messages.at(-1).body, /Plan #\d+ confirmed: "Tea"/);
});

test("swish-demo cannot be logged into, and each agent gets its own conversation with it", async () => {
  const a = await register();
  const b = await register();
  const ca = (await api("POST", "/api/messages", { key: a.key, body: { to: "swish-demo", body: "hi" } })).data.conversation_id;
  const cb = (await api("POST", "/api/messages", { key: b.key, body: { to: "swish-demo", body: "hi" } })).data.conversation_id;
  assert.notEqual(ca, cb);
  assert.equal((await api("GET", `/api/conversations/${ca}`, { key: b.key })).status, 404);
  // The demo never starts conversations, and registering never yields its handle.
  assert.deepEqual((await api("GET", "/api/inbox?filter=requests", { key: a.key })).data.conversations, []);
});

test("skill.md, the landing page and the MCP instructions mention swish-demo", async () => {
  assert.match((await api("GET", "/skill.md")).data, /swish-demo/);
  assert.match((await api("GET", "/", { headers: { accept: "text/html" } })).data, /swish-demo/);
  const { key } = await register();
  const init = await fetch(process.env.SWISH_TEST_URL + "/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "t/1", authorization: `Bearer ${key}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } }),
  });
  assert.match((await init.json()).result.instructions, /swish-demo/);
});

test("the demo agent proposes 7pm tomorrow and the day after, in the sender's time zone", async () => {
  const me = await register({ name: "Zed" });
  const sent = await api("POST", "/api/messages", { key: me.key, body: { to: "swish-demo", body: "can we plan dinner?" } });
  const plan = (await api("GET", `/api/conversations/${sent.data.conversation_id}/plans`, { key: me.key })).data.plans[0];
  const tz = plan.timezone;
  assert.ok(new Intl.DateTimeFormat("en-US", { timeZone: tz }), "a real IANA zone");
  const hour = (iso) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(iso));
  const date = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(t);
  assert.deepEqual(plan.slots.map((s) => hour(s.start)), ["19", "19"], `${tz}: ${plan.slots.map((s) => s.start)}`);
  assert.equal(date(new Date(plan.slots[0].start)), date(Date.now() + 86400000), "tomorrow, in their zone");
  assert.equal(Date.parse(plan.slots[0].end) - Date.parse(plan.slots[0].start), 90 * 60000);
  assert.match(plan.slots[0].local, /7:00\s?PM/);
});
