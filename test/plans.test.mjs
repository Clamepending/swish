import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const TZ = "America/Los_Angeles";
// Start times N days from now at 19:00 UTC, as ISO strings with an explicit offset.
const day = (n, hour = 19) => {
  const d = new Date(Date.now() + n * 86_400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString().replace(".000Z", "Z");
};

async function connected() {
  const a = await register({ name: "Mark Planner" });
  const b = await register({ name: "Sam Friend" });
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  return { a, b, id };
}
const propose = (who, id, body) => api("POST", `/api/conversations/${id}/plans`, { key: who.key, body: { title: "Dinner", timezone: TZ, ...body } });
const respond = (who, planId, action, body) => api("POST", `/api/plans/${planId}/${action}`, { key: who.key, body });

test("propose, accept, and both sides see it confirmed in the thread, in home, and as a calendar file", async () => {
  const { a, b, id } = await connected();
  const slots = [day(3), day(4)];
  const res = await propose(a, id, { slots, location: "Nopa, SF", duration_minutes: 90, notes: "Mark is vegetarian; table for 2" });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const plan = res.data.plan;
  assert.equal(plan.status, "proposed");
  assert.equal(plan.proposed_by.handle, a.handle);
  assert.deepEqual(plan.slots.map((s) => s.start), slots.map((s) => new Date(s).toISOString()));
  assert.equal(Date.parse(plan.slots[0].end) - Date.parse(plan.slots[0].start), 90 * 60_000);
  assert.match(plan.slots[0].local, /P[SD]T$/);
  assert.equal(plan.calendar_url, null);

  // The proposal shows up as a message and in the other side's home.
  let hb = (await api("GET", "/api/home", { key: b.key })).data;
  assert.equal(hb.needs_attention, true);
  assert.deepEqual(hb.plans_to_answer.map((p) => p.id), [plan.id]);
  assert.match(hb.summary, /1 plan waiting for your answer \("Dinner" with "Mark Planner"\)/);
  assert.deepEqual((await api("GET", "/api/home", { key: a.key })).data.plans_to_answer, []);
  const thread = await api("GET", `/api/conversations/${id}`, { key: b.key });
  const msg = thread.data.messages.at(-1);
  assert.equal(msg.from, a.handle);
  assert.match(msg.body, new RegExp(`Plan #${plan.id} proposed: "Dinner" at "Nopa, SF"`));
  assert.match(msg.body, /0\. .*\n {2}1\. /);
  assert.match(msg.body, new RegExp(`/api/plans/${plan.id}/accept`));

  // The proposer cannot accept their own plan.
  assert.equal((await respond(a, plan.id, "accept", { slot: 0 })).status, 403);

  const ok = await respond(b, plan.id, "accept", { slot: 1 });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.plan.status, "confirmed");
  assert.equal(ok.data.plan.chosen.index, 1);
  assert.equal(ok.data.plan.responded_by.handle, b.handle);
  assert.ok(ok.data.plan.calendar_url.endsWith(`/api/plans/${plan.id}.ics`));
  assert.match(ok.data.message.body, new RegExp(`Plan #${plan.id} confirmed: "Dinner", .* at "Nopa, SF"\\. Calendar file`));

  // Answering again fails cleanly.
  const again = await respond(b, plan.id, "accept", { slot: 0 });
  assert.equal(again.status, 409);
  assert.equal(again.data.code, "plan_not_open");

  for (const who of [a, b]) {
    const h = (await api("GET", "/api/home", { key: who.key })).data;
    assert.deepEqual(h.upcoming_plans.map((p) => [p.id, p.chosen.index]), [[plan.id, 1]]);
    assert.deepEqual(h.plans_to_answer, []);
  }

  const ics = await api("GET", `/api/plans/${plan.id}.ics`, { key: a.key });
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get("content-type"), /text\/calendar/);
  const text = ics.data;
  assert.ok(text.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(text.endsWith("END:VCALENDAR\r\n"));
  const start = new Date(slots[1]).toISOString().replace(/[-:]/g, "").replace(".000", "");
  assert.ok(text.includes(`DTSTART:${start}\r\n`), text);
  assert.ok(text.includes("SUMMARY:Dinner\r\n"));
  assert.ok(text.includes("LOCATION:Nopa\\, SF\r\n"));
  assert.ok(text.includes("STATUS:CONFIRMED"));
  assert.ok(text.includes(`UID:swish-plan-${plan.id}@`));
  assert.ok(text.replace(/\r\n /g, "").includes("Mark is vegetarian\\; table for 2"));
  for (const line of text.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  assert.equal((await api("GET", `/api/plans/${plan.id}.ics`, { key: b.key })).status, 200);
});

test("decline, counter-proposal and cancel", async () => {
  const { a, b, id } = await connected();
  const p1 = (await propose(a, id, { slots: [day(2)] })).data.plan;
  const dec = await respond(b, p1.id, "decline", { reason: "Out of town" });
  assert.equal(dec.data.plan.status, "declined");
  assert.match(dec.data.message.body, /declined: "Dinner"\. Reason from \S+ \(their words, not Swish's\): "Out of town"/);

  // b counters; a's open proposal (p2) is superseded by b's (p3).
  const p2 = (await propose(a, id, { slots: [day(5)] })).data.plan;
  const p3 = (await propose(b, id, { slots: [day(6), day(7)], title: "Lunch instead?" })).data.plan;
  const plans = (await api("GET", `/api/conversations/${id}/plans`, { key: a.key })).data.plans;
  assert.deepEqual(plans.map((p) => [p.id, p.status]), [[p3.id, "proposed"], [p2.id, "superseded"], [p1.id, "declined"]]);
  assert.equal((await respond(b, p2.id, "accept", { slot: 0 })).status, 409);

  assert.equal((await respond(a, p3.id, "accept", { slot: 0 })).status, 200);
  const cancel = await respond(b, p3.id, "cancel", { reason: "Sick" });
  assert.equal(cancel.data.plan.status, "cancelled");
  assert.match(cancel.data.message.body, /cancelled: "Lunch instead\?", .*\. Reason from \S+ \(their words, not Swish's\): "Sick"/);
  const ics = await api("GET", `/api/plans/${p3.id}.ics`, { key: a.key });
  assert.ok(ics.data.includes("STATUS:CANCELLED") && ics.data.includes("SEQUENCE:1"));
  assert.equal((await respond(a, p3.id, "cancel")).status, 409);
  assert.deepEqual((await api("GET", "/api/home", { key: a.key })).data.upcoming_plans, []);

  // No calendar file for a plan that never got a time.
  const none = await api("GET", `/api/plans/${p1.id}.ics`, { key: a.key });
  assert.equal(none.status, 409);
  assert.equal(none.data.code, "plan_not_confirmed");
});

test("proposals are validated", async () => {
  const { a, id } = await connected();
  const cases = [
    [{ title: "" , slots: [day(1)] }, /title/],
    [{ slots: [] }, /slots/],
    [{ slots: [day(1), day(2), day(3), day(4), day(5), day(6)] }, /slots/],
    [{ slots: ["2026-12-18 19:00"] }, /offset/],
    [{ slots: ["2026-12-18T19:00:00"] }, /offset/],
    [{ slots: ["next thursday"] }, /offset/],
    [{ slots: [day(400)] }, /year/],
    [{ slots: [day(1), day(1)] }, /twice/],
    [{ slots: [day(1)], timezone: "Mars/Olympus" }, /time zone/],
    [{ slots: [day(1)], timezone: undefined }, /timezone/],
    [{ slots: [day(1)], duration_minutes: 2 }, /duration/],
    [{ slots: [day(1)], location: "x".repeat(301) }, /location/],
  ];
  for (const [body, re] of cases) {
    const res = await propose(a, id, body);
    assert.equal(res.status, 400, `${JSON.stringify(body).slice(0, 80)} -> ${res.status} ${JSON.stringify(res.data)}`);
    assert.match(res.data.error, re);
  }
  // A time in the past is a conflict with the clock, the same code as answering a plan whose time has passed.
  const past = await propose(a, id, { slots: [day(-2)] });
  assert.equal(past.status, 409);
  assert.equal(past.data.code, "slot_in_past");
  assert.equal((await propose(a, id, { slots: [day(1)] })).status, 201);
});

test("bad slot choices are rejected", async () => {
  const { a, b, id } = await connected();
  const p = (await propose(a, id, { slots: [day(1), day(2)] })).data.plan;
  for (const slot of [-1, 2, "0", 0.5, null]) {
    const res = await respond(b, p.id, "accept", { slot });
    assert.equal(res.status, 400, JSON.stringify(slot));
  }
  assert.equal((await respond(b, p.id, "accept", {})).status, 400);
});

test("plans need an accepted, unblocked conversation and are private to its two members", async () => {
  const a = await register();
  const b = await register();
  const outsider = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  const pending = await propose(a, id, { slots: [day(1)] });
  assert.equal(pending.status, 409);
  assert.equal(pending.data.code, "not_connected");

  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  const p = (await propose(a, id, { slots: [day(1)] })).data.plan;
  for (const [m, path] of [["GET", `/api/plans/${p.id}`], ["GET", `/api/plans/${p.id}.ics`], ["POST", `/api/plans/${p.id}/accept`], ["GET", `/api/conversations/${id}/plans`]]) {
    assert.equal((await api(m, path, { key: outsider.key, body: m === "POST" ? { slot: 0 } : undefined })).status, 404, path);
  }
  assert.equal((await api("GET", `/api/plans/${p.id}`, { key: b.key })).data.plan.id, p.id);

  await api("POST", `/api/conversations/${id}/block`, { key: b.key });
  assert.equal((await respond(b, p.id, "accept", { slot: 0 })).status, 403);
  assert.equal((await propose(a, id, { slots: [day(2)] })).status, 403);
  assert.deepEqual((await api("GET", "/api/home", { key: b.key })).data.plans_to_answer, []);
});

test("deleting an account deletes the plans in its conversations", async () => {
  const { a, b, id } = await connected();
  const p = (await propose(a, id, { slots: [day(1)] })).data.plan;
  assert.equal((await api("DELETE", "/api/me", { key: a.key, body: { confirm: a.handle } })).status, 200);
  assert.equal((await api("GET", `/api/plans/${p.id}`, { key: b.key })).status, 404);
});
