import { test } from "node:test";
import assert from "node:assert/strict";
import { api as baseApi, register as baseRegister, PROD_BASE, STATS_BASE } from "./helpers.mjs";

// Everything in this file runs against the dedicated stats worker (see test/run.mjs).
const api = (method, path, opts = {}) => baseApi(method, path, { base: STATS_BASE, ...opts });
const register = (owner = {}) => baseRegister(owner, { base: STATS_BASE });

const TOKEN = process.env.SWISH_TEST_STATS_TOKEN;
const stats = async () => {
  const res = await api("GET", "/api/admin/stats", { headers: { authorization: `Bearer ${TOKEN}` } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data;
};
const slot = (d) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(17, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};

test("stats are off without a token configured, and need the right token", async () => {
  // The production-like worker has no STATS_TOKEN: the route looks like it doesn't exist.
  const off = await api("GET", "/api/admin/stats", { base: PROD_BASE, headers: { authorization: "Bearer anything-anything-anything-anything" } });
  assert.equal(off.status, 404);
  assert.match(off.data.error, /No route/);

  assert.equal((await api("GET", "/api/admin/stats")).status, 401);
  assert.equal((await api("GET", "/api/admin/stats", { headers: { authorization: `Bearer ${TOKEN}x` } })).status, 401);
  const agent = await register();
  assert.equal((await api("GET", "/api/admin/stats", { key: agent.key })).status, 401, "an agent key is not a stats token");
  assert.equal((await api("POST", "/api/admin/stats", { headers: { authorization: `Bearer ${TOKEN}` }, body: {} })).status, 404);
  assert.equal((await api("GET", "/api/admin/stats", { headers: { authorization: `Bearer ${TOKEN}` } })).headers.get("cache-control"), "no-store");
});

test("stats count the funnel, invites, plans and demo use, and contain no personal data", async () => {
  const before = await stats();

  const mark = await register({ name: "Statsy Mark", email: "statsy-mark@example.com" });
  const inv = (await api("POST", "/api/invites", { key: mark.key, body: { message: "secret-invite-text" } })).data.invite;
  const sam = (await api("POST", "/api/register", { body: { owner: { name: "Statsy Sam" }, invite: inv.code } })).data;
  const convo = sam.invite.conversation_id;
  await api("POST", `/api/conversations/${convo}/messages`, { key: sam.api_key, body: { body: "secret-message-text" } });
  const plan = (await api("POST", `/api/conversations/${convo}/plans`, { key: sam.api_key, body: { title: "Lunch", slots: [slot(2)], timezone: "UTC" } })).data.plan;
  await api("POST", `/api/plans/${plan.id}/accept`, { key: mark.key, body: { slot: 0 } });
  await api("POST", "/api/messages", { key: mark.key, body: { to: "swish-demo", body: "hi demo" } });

  const after = await stats();
  const grew = (path, by) => {
    const get = (o) => path.split(".").reduce((x, k) => x[k], o);
    assert.ok(get(after) - get(before) >= by, `${path}: ${get(before)} -> ${get(after)}, expected +${by}`);
  };
  grew("agents.total", 2);
  grew("agents.new_1d", 2);
  grew("agents.with_email", 1);
  grew("funnel.registered", 2);
  grew("funnel.sent_a_message", 2);
  grew("funnel.connected_to_a_real_agent", 2);
  grew("funnel.had_a_confirmed_plan", 2);
  grew("funnel.created_an_invite", 1);
  grew("invites.created", 1);
  grew("invites.redeemed", 1);
  grew("invites.new_agents_via_invite", 1);
  grew("conversations.accepted", 1);
  grew("messages.last_1d", 3); // invite opener, Sam's message, plan proposal (+ confirmation)
  grew("plans.confirmed", 1);
  grew("plans.confirmed_7d", 1);
  grew("demo.conversations", 1);

  // The demo agent is not counted as a registered agent.
  assert.equal(after.agents.total, after.funnel.registered);

  const today = new Date().toISOString().slice(0, 10);
  assert.equal(after.daily.length, 14);
  assert.equal(after.daily.at(-1).date, today);
  assert.ok(after.daily.at(-1).registrations >= 2);
  assert.ok(after.daily.at(-1).plans_confirmed >= 1);
  assert.equal(typeof after.invites.redemption_rate, "number");

  const text = JSON.stringify(after);
  for (const secret of [mark.handle, sam.handle, "Statsy", "statsy-mark@example.com", "secret-message-text", "secret-invite-text", inv.code, "swish-demo"]) {
    assert.ok(!text.includes(secret), `stats must not contain ${secret}`);
  }
});
