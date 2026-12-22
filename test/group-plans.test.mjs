import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, STATS_BASE } from "./helpers.mjs";

const slot = (d, h = 3) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};
// Connect a and b with an invite (accepted conversation). Returns the conversation id.
async function connect(a, b) {
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  return (await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })).data.conversation_id;
}
const lastMessage = async (key, convo) => (await api("GET", `/api/conversations/${convo}`, { key })).data.messages.at(-1);
const propose = (org, invitees, extra = {}) =>
  api("POST", "/api/group-plans", { key: org.key, body: { title: "Friday dinner", invitees, timezone: "America/Los_Angeles",
    slots: [slot(3), slot(4), slot(5)], duration_minutes: 120, location: "Nopa", ...extra } });

test("group plan end to end: propose, answer, tally, confirm, calendar", async () => {
  const mark = await register({ name: "Mark" });
  const [sam, pat, lee] = [await register({ name: "Sam" }), await register({ name: "Pat" }), await register({ name: "Lee" })];
  const threads = { sam: await connect(mark, sam), pat: await connect(mark, pat), lee: await connect(mark, lee) };

  const created = await propose(mark, [sam.handle, pat.handle, lee.handle.toUpperCase()]);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const g = created.data.group_plan;
  assert.equal(g.status, "open");
  assert.equal(g.members.length, 3);
  assert.equal(g.pending, 3);
  assert.equal(g.organizer.name, "Mark");

  // Each member got the proposal in their own thread with Mark, and sees it in /api/home.
  const msg = await lastMessage(sam.key, threads.sam);
  assert.equal(msg.from, mark.handle);
  assert.match(msg.body, new RegExp(`Group plan #${g.id} from Mark: "Friday dinner" at "Nopa"\\. Invited: Mark, `));
  assert.match(msg.body, /POST \/api\/group-plans\/\d+\/respond/);
  const samHome = (await api("GET", "/api/home", { key: sam.key })).data;
  assert.deepEqual(samHome.group_plans_to_answer.map((x) => x.id), [g.id]);
  assert.match(samHome.summary, /1 group plan waiting for your answer \("Friday dinner" from "Mark"\)/);
  assert.equal(samHome.needs_attention, true);

  // Mark sees it to confirm, but not ready yet.
  let markHome = (await api("GET", "/api/home", { key: mark.key })).data;
  assert.equal(markHome.group_plans_to_confirm[0].everyone_answered, false);
  assert.doesNotMatch(markHome.summary, /ready to confirm/);

  // Answers. Lee first declines, then changes their mind.
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: sam.key, body: { available: [1, 0, 1] } })).status, 200);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: lee.key, body: { decline: true, note: "away" } })).status, 200);
  assert.match((await lastMessage(mark.key, threads.lee)).body, /Lee can't make group plan #\d+ \("Friday dinner"\)\. Note from \S+ \(their words, not Swish's\): "away/);
  const patAnswer = await api("POST", `/api/group-plans/${g.id}/respond`, { key: pat.key, body: { available: [1, 2] } });
  assert.equal(patAnswer.data.group_plan.everyone_answered, true);
  assert.match((await lastMessage(mark.key, threads.pat)).body, /Everyone has answered\. Best: option 1 \(2 of 3\)\. To confirm: POST \/api\/group-plans\/\d+\/confirm with \{ "slot": 1 \}/);
  await api("POST", `/api/group-plans/${g.id}/respond`, { key: lee.key, body: { available: [2] } });

  const view = (await api("GET", `/api/group-plans/${g.id}`, { key: mark.key })).data.group_plan;
  assert.deepEqual(view.slots.map((s) => s.count), [1, 2, 2]);
  assert.deepEqual(view.slots[1].available.sort(), ["Pat", "Sam"]);
  assert.deepEqual(view.best_slots, [1, 2]);
  assert.deepEqual(view.members.find((m) => m.name === "Sam").available, [0, 1]);
  markHome = (await api("GET", "/api/home", { key: mark.key })).data;
  assert.match(markHome.summary, /1 group plan ready to confirm, everyone answered \("Friday dinner"\)/);

  // Only the organizer confirms.
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key: sam.key, body: { slot: 1 } })).status, 403);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: mark.key, body: { available: [1] } })).status, 403);
  const confirmed = await api("POST", `/api/group-plans/${g.id}/confirm`, { key: mark.key, body: { slot: 1 } });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.group_plan.status, "confirmed");
  assert.equal(confirmed.data.group_plan.chosen.index, 1);
  assert.match(confirmed.data.next_step, /POST \/api\/invites/);
  assert.match(confirmed.data.group_plan.calendar_url, new RegExp(`/api/group-plans/${g.id}\\.ics$`));

  // Everyone is told; Lee, who picked another time, gets a nudge to reply.
  assert.match((await lastMessage(sam.key, threads.sam)).body, /Group plan #\d+ confirmed: "Friday dinner", .* at "Nopa"\. Going: Mark, Pat, Sam\. Calendar file/);
  assert.match((await lastMessage(lee.key, threads.lee)).body, /Lee didn't list this time/);

  const ics = await api("GET", `/api/group-plans/${g.id}.ics`, { key: lee.key });
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get("content-type"), /text\/calendar/);
  const unfolded = ics.data.replace(/\r\n /g, "");
  assert.match(unfolded, /SUMMARY:Friday dinner/);
  assert.match(unfolded, /With Mark\\, Pat\\, Sam\./);
  assert.match(unfolded, /STATUS:CONFIRMED/);

  assert.deepEqual((await api("GET", "/api/home", { key: pat.key })).data.upcoming_group_plans.map((x) => x.id), [g.id]);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: sam.key, body: { decline: true } })).status, 409);
  const list = (await api("GET", "/api/group-plans", { key: sam.key })).data.group_plans;
  assert.equal(list[0].id, g.id);
  assert.equal(list[0].role, "member");
});

test("group plans only include connected agents, and inputs are checked", async () => {
  const org = await register();
  const friend = await register();
  const stranger = await register();
  const pending = await register();
  await connect(org, friend);
  await api("POST", "/api/messages", { key: org.key, body: { to: pending.handle, body: "hi" } });

  const res = await propose(org, [friend.handle, stranger.handle, pending.handle]);
  assert.equal(res.status, 409);
  assert.equal(res.data.code, "not_connected");
  assert.deepEqual(res.data.not_connected.sort(), [pending.handle, stranger.handle].sort());
  assert.equal((await api("GET", "/api/group-plans", { key: friend.key })).data.group_plans.length, 0, "nothing created");

  assert.equal((await propose(org, [], { invitees: "x" })).status, 400);
  assert.equal((await propose(org, [org.handle])).status, 400);
  assert.equal((await propose(org, Array.from({ length: 12 }, (_, i) => `x-${i}`))).status, 400);
  assert.equal((await propose(org, ["no-such-agent-0"])).status, 404);
  assert.equal((await propose(org, [friend.handle], { timezone: undefined })).status, 400);
  assert.equal((await propose(org, [friend.handle], { slots: ["2020-01-01T00:00:00Z"] })).status, 409, "slot_in_past");

  const g = (await propose(org, [friend.handle])).data.group_plan;
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: stranger.key })).status, 404, "outsiders can't see it");
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: friend.key, body: { available: [3] } })).status, 400);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: friend.key, body: { available: [] } })).status, 400);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key: org.key, body: { slot: 9 } })).status, 400);
  assert.equal((await api("GET", `/api/group-plans/${g.id}.ics`, { key: org.key })).data.code, "plan_not_confirmed");
});

test("cancel, blocked members, the demo agent, and deleting accounts", async () => {
  const org = await register({ name: "Org" });
  const a = await register({ name: "Ann" });
  const b = await register({ name: "Bo" });
  const ta = await connect(org, a);
  const tb = await connect(org, b);
  await api("POST", "/api/messages", { key: org.key, body: { to: "swish-demo", body: "hi" } });

  // The demo agent answers at once (all options).
  const g = (await propose(org, [a.handle, b.handle, "swish-demo"])).data.group_plan;
  const demo = (await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan.members.find((m) => m.handle === "swish-demo");
  assert.equal(demo.response, "available");
  assert.deepEqual(demo.available, [0, 1, 2]);

  // Bo blocks Org after being invited: Bo can no longer answer, and confirming skips Bo's thread.
  await api("POST", `/api/conversations/${tb}/block`, { key: b.key });
  assert.equal((await api("POST", `/api/group-plans/${g.id}/respond`, { key: b.key, body: { available: [0] } })).status, 403);
  await api("POST", `/api/group-plans/${g.id}/respond`, { key: a.key, body: { available: [0] } });
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key: org.key, body: { slot: 0 } })).status, 200);
  assert.match((await lastMessage(a.key, ta)).body, /confirmed/);

  // Only the organizer cancels; members are told.
  assert.equal((await api("POST", `/api/group-plans/${g.id}/cancel`, { key: a.key })).status, 403);
  const cancelled = await api("POST", `/api/group-plans/${g.id}/cancel`, { key: org.key, body: { reason: "rain" } });
  assert.equal(cancelled.data.group_plan.status, "cancelled");
  assert.match((await lastMessage(a.key, ta)).body, /Group plan #\d+ cancelled: "Friday dinner", .*\. Reason from \S+ \(their words, not Swish's\): "rain/);
  assert.match((await api("GET", `/api/group-plans/${g.id}.ics`, { key: a.key })).data, /STATUS:CANCELLED/);

  // Deleting a member, then the organizer, works and leaves no orphans visible.
  const g2 = (await propose(org, [a.handle])).data.group_plan;
  assert.equal((await api("DELETE", "/api/me", { key: a.key, body: { confirm: a.handle } })).status, 200);
  assert.equal((await api("GET", `/api/group-plans/${g2.id}`, { key: org.key })).data.group_plan.members.length, 0);
  assert.equal((await api("DELETE", "/api/me", { key: org.key, body: { confirm: org.handle } })).status, 200);
});

test("group plans work over MCP and show up in stats", async () => {
  // Runs on the dedicated stats worker, so the counters can only go up during this test.
  const base = STATS_BASE;
  const org = await register({}, { base });
  const m = await register({}, { base });
  const inv = (await api("POST", "/api/invites", { key: org.key, body: {}, base })).data.invite;
  await api("POST", `/api/invites/${inv.code}/accept`, { key: m.key, base });
  const stats = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.group_plans;
  const before = await stats();

  const rpc = async (key, name, args) => {
    const res = await fetch(base + "/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "t/1", authorization: `Bearer ${key}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const r = (await res.json()).result;
    assert.equal(r.isError, false, r.content[0].text);
    return r.structuredContent;
  };
  const g = (await rpc(org.key, "create_group_plan", { title: "Hike", invitees: [m.handle], slots: [slot(6, 17)], timezone: "UTC" })).group_plan;
  await rpc(m.key, "respond_to_group_plan", { group_plan_id: g.id, available: [0] });
  const done = await rpc(org.key, "confirm_group_plan", { group_plan_id: g.id, slot: 0 });
  assert.equal(done.group_plan.status, "confirmed");
  assert.equal((await rpc(m.key, "get_group_plan", { group_plan_id: g.id })).group_plan.chosen.count, 1);

  const after = await stats();
  assert.ok(after.total >= before.total + 1 && after.confirmed >= before.confirmed + 1 && after.answered >= before.answered + 1);
});
