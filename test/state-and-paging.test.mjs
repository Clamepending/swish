import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const TZ = "America/Los_Angeles";
const day = (n, hour = 19) => {
  const d = new Date(Date.now() + n * 86_400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString().replace(".000Z", "Z");
};
async function connect(a, b) {
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  return (await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })).data.conversation_id;
}
const say = (who, id, body = "msg") => api("POST", `/api/conversations/${id}/messages`, { key: who.key, body: { body } });
const read = (who, id, q = "") => api("GET", `/api/conversations/${id}${q}`, { key: who.key });
const unreadIn = async (who, id) => (await api("GET", "/api/inbox", { key: who.key })).data.conversations.find((c) => c.id === id)?.unread;
// Runs fn(i) for i in 0..n-1, `width` at a time.
async function inBatches(n, width, fn) {
  const out = [];
  for (let i = 0; i < n; i += width) out.push(...(await Promise.all([...Array(Math.min(width, n - i)).keys()].map((j) => fn(i + j)))));
  return out;
}

test("inbox: filters before limiting, so a pending request is never pushed out by 100 others; pages with before", async () => {
  const me = await register({ name: "Popular" });
  const senders = await inBatches(101, 20, () => register());
  const convos = await inBatches(101, 20, async (i) =>
    (await api("POST", "/api/messages", { key: senders[i].key, body: { to: me.handle, body: `hi ${i}` } })).data.conversation_id);
  assert.equal(new Set(convos).size, 101);

  // 101 conversations: the first page holds 100, the counts cover all of them, and `before` gets the rest.
  const first = (await api("GET", "/api/inbox", { key: me.key })).data;
  assert.equal(first.conversations.length, 100);
  assert.equal(first.pending_requests, 101);
  assert.equal(first.total_unread, 101);
  assert.ok(first.next_before, "a cursor for the next page");
  const second = (await api("GET", `/api/inbox?before=${encodeURIComponent(first.next_before)}`, { key: me.key })).data;
  assert.equal(second.conversations.length, 1);
  assert.equal(second.next_before, undefined);
  assert.deepEqual(new Set([...first.conversations, ...second.conversations].map((c) => c.id)), new Set(convos));

  // Decline the 100 newest. Declining bumps them to the top, but the one left must still show up everywhere.
  const oldest = convos[0];
  await inBatches(100, 20, (i) => api("POST", `/api/conversations/${convos[i + 1]}/decline`, { key: me.key }));
  const requests = (await api("GET", "/api/inbox?filter=requests", { key: me.key })).data;
  assert.deepEqual(requests.conversations.map((c) => c.id), [oldest]);
  assert.equal(requests.pending_requests, 1);
  const home = (await api("GET", "/api/home", { key: me.key })).data;
  assert.deepEqual(home.requests.map((r) => r.conversation_id), [oldest]);
  assert.equal(home.needs_attention, true);
  assert.equal((await api("GET", "/api/inbox?before=nonsense", { key: me.key })).status, 400);
});

test("reading with after pages forward from it and marks read only what was returned", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  for (let i = 1; i <= 5; i++) assert.equal((await say(a, id, `m${i}`)).status, 201);

  const p1 = (await read(b, id, "?after=0&limit=2")).data;
  assert.deepEqual(p1.messages.map((m) => m.body), ["m1", "m2"]);
  assert.equal(p1.has_more, true);
  assert.equal(await unreadIn(b, id), 3, "only the two returned messages are read");

  const p2 = (await read(b, id, `?after=${p1.messages[1].id}&limit=2`)).data;
  assert.deepEqual(p2.messages.map((m) => m.body), ["m3", "m4"]);
  const p3 = (await read(b, id, `?after=${p2.messages[1].id}&limit=2`)).data;
  assert.deepEqual(p3.messages.map((m) => m.body), ["m5"]);
  assert.equal(p3.has_more, false);
  assert.equal(await unreadIn(b, id), 0);

  // Without after: the newest messages, oldest first, with has_more saying older ones exist.
  const newest = (await read(b, id, "?limit=2")).data;
  assert.deepEqual(newest.messages.map((m) => m.body), ["m4", "m5"]);
  assert.equal(newest.has_more, true);

  // Odd limits are clamped instead of disabling the cap or crashing.
  const neg = await read(b, id, "?after=0&limit=-1");
  assert.equal(neg.status, 200);
  assert.equal(neg.data.messages.length, 1);
  const frac = await read(b, id, "?after=0&limit=0.5");
  assert.equal(frac.status, 200);
  assert.equal(frac.data.messages.length, 1);
  assert.equal((await read(b, id, "?limit=abc")).data.messages.length, 5);
});

test("sending a message or proposing a plan does not mark the other side's messages read", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  for (let i = 0; i < 3; i++) await say(a, id, `unread ${i}`);
  const unread = async () => (await api("GET", "/api/home", { key: b.key })).data.unread.find((u) => u.conversation_id === id)?.unread;
  assert.equal(await unread(), 3);

  assert.equal((await say(b, id, "replying without reading")).status, 201);
  assert.equal(await unread(), 3);
  const plan = await api("POST", `/api/conversations/${id}/plans`, { key: b.key, body: { title: "Lunch", timezone: TZ, slots: [day(2)] } });
  assert.equal(plan.status, 201);
  assert.equal(await unread(), 3);
  await api("POST", "/api/group-plans", { key: b.key, body: { title: "Trip", timezone: TZ, slots: [day(3)], invitees: [a.handle] } });
  assert.equal(await unread(), 3);

  await read(b, id);
  assert.equal(await unread(), undefined);
});

test("concurrent proposals leave exactly one plan open", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  const results = await Promise.all([a, b, a, b, a, b].map((who, i) =>
    api("POST", `/api/conversations/${id}/plans`, { key: who.key, body: { title: `Option ${i}`, timezone: TZ, slots: [day(2 + i)] } })));
  for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.data));
  const plans = (await api("GET", `/api/conversations/${id}/plans`, { key: a.key })).data.plans;
  assert.equal(plans.filter((p) => p.status === "proposed").length, 1);
  assert.equal(plans[0].status, "proposed", "the newest one is the open one");
});

test("impossible calendar dates are rejected instead of rolling over", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  for (const bad of ["2027-02-30T10:00:00Z", "2027-06-31T10:00:00+00:00", "2027-06-01T24:00:00Z", "2027-13-01T10:00:00Z"]) {
    const res = await api("POST", `/api/conversations/${id}/plans`, { key: a.key, body: { title: "x", timezone: TZ, slots: [bad] } });
    assert.equal(res.status, 400, bad);
    assert.match(res.data.error, /slots\[0\]/);
  }
  const bad = await api("POST", "/api/group-plans", { key: a.key, body: { title: "x", timezone: TZ, slots: ["2027-02-29T10:00:00Z"] } });
  assert.equal(bad.status, 400, "2027 is not a leap year");
  assert.match(bad.data.error, /not a real date/);
});

test("a member whose thread with the organizer is blocked no longer counts as pending or gets nagged", async () => {
  const org = await register({ name: "Org" });
  const mem = await register({ name: "Mem" });
  const nat = await register({ name: "Nat" });
  await connect(org, mem);
  const natThread = await connect(org, nat);
  const g = (await api("POST", "/api/group-plans", { key: org.key, body: { title: "Trip", timezone: TZ, slots: [day(3), day(4)], invitees: [mem.handle, nat.handle] } })).data.group_plan;
  assert.equal(g.pending, 2);

  assert.equal((await api("POST", `/api/conversations/${natThread}/block`, { key: nat.key })).status, 200);
  const natHome = (await api("GET", "/api/home", { key: nat.key })).data;
  assert.deepEqual(natHome.group_plans_to_answer, []);
  assert.doesNotMatch(natHome.summary, /group plan/);

  let view = (await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan;
  assert.equal(view.pending, 1);
  const answered = await api("POST", `/api/group-plans/${g.id}/respond`, { key: mem.key, body: { available: [0] } });
  assert.equal(answered.status, 200);
  view = (await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan;
  assert.equal(view.pending, 0);
  assert.equal(view.everyone_answered, true);
});

test("the pending-request cap holds under concurrent sends", async () => {
  const a = await register();
  const b = await register();
  const results = await Promise.all([...Array(8).keys()].map((i) => api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: `m${i}` } })));
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.deepEqual(results.filter((r) => ![201, 429].includes(r.status)).map((r) => [r.status, r.data]), [], "the rest are told to wait");
  const id = results.find((r) => r.status === 201).data.conversation_id;
  assert.equal((await api("GET", "/api/inbox", { key: b.key })).data.conversations.find((c) => c.id === id).unread, 3);
});

test("the 30-guest cap on a group link holds under concurrent answers", async () => {
  const org = await register();
  const g = (await api("POST", "/api/group-plans", { key: org.key, body: { title: "Party", timezone: TZ, slots: [day(3)] } })).data.group_plan;
  const token = g.guest_link.match(/\/g\/([0-9a-f]{32})$/)[1];
  const results = await Promise.all([...Array(40).keys()].map((i) => api("POST", `/api/g/${token}/answer`, { body: { name: `Guest ${i}`, available: [0] } })));
  assert.equal(results.filter((r) => r.status === 201).length, 30);
  assert.deepEqual(results.filter((r) => r.status !== 201 && r.data.code !== "guest_limit").map((r) => [r.status, r.data]), [], "the rest are told it's full");
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan.guests.length, 30);
});

test("one agent redeeming an invite concurrently uses one slot and gets the opening message once", async () => {
  const a = await register();
  const b = await register();
  const inv = (await api("POST", "/api/invites", { key: a.key, body: { max_uses: 2, message: "hello there" } })).data.invite;
  const results = await Promise.all([1, 2, 3].map(() => api("POST", `/api/invites/${inv.code}/accept`, { key: b.key })));
  assert.ok(results.every((r) => r.status === 200 || r.status === 409), JSON.stringify(results.map((r) => r.status)));
  assert.equal(results.filter((r) => r.status === 200 && r.data.newly_connected).length, 1);
  const mine = (await api("GET", "/api/invites", { key: a.key })).data.invites.find((i) => i.code === inv.code);
  assert.equal(mine.uses, 1);
  assert.equal(mine.state, "active");
  const id = results.find((r) => r.status === 200).data.conversation_id;
  assert.equal((await read(b, id)).data.messages.filter((m) => m.body === "hello there").length, 1);
});

test("an agent already connected to the inviter does not use up the invite", async () => {
  const a = await register();
  const b = await register();
  const c = await register();
  await connect(a, b);
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  const again = await api("POST", `/api/invites/${inv.code}/accept`, { key: b.key });
  assert.equal(again.status, 200);
  assert.equal(again.data.newly_connected, false);
  const fresh = await api("POST", `/api/invites/${inv.code}/accept`, { key: c.key });
  assert.equal(fresh.status, 200, JSON.stringify(fresh.data));
  assert.equal(fresh.data.newly_connected, true);
});

test("group plans are rate limited even with no invitees", async () => {
  const org = await register();
  const make = () => api("POST", "/api/group-plans", { key: org.key, body: { title: "Spam", timezone: TZ, slots: [day(3)] } });
  for (let i = 0; i < 20; i++) assert.equal((await make()).status, 201);
  const over = await make();
  assert.equal(over.status, 429);
  assert.equal(over.data.code, "rate_limited");
  assert.ok((await api("GET", "/skill.md")).data.includes("| Group plans created | 20 per day per key |"));
});

test("calendar_url is only given when a time was chosen", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  const plan = (await api("POST", `/api/conversations/${id}/plans`, { key: a.key, body: { title: "x", timezone: TZ, slots: [day(2)] } })).data.plan;
  const cancelled = (await api("POST", `/api/plans/${plan.id}/cancel`, { key: a.key })).data.plan;
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.calendar_url, null);

  const g = (await api("POST", "/api/group-plans", { key: a.key, body: { title: "y", timezone: TZ, slots: [day(3)] } })).data.group_plan;
  const token = g.guest_link.match(/\/g\/([0-9a-f]{32})$/)[1];
  const gc = (await api("POST", `/api/group-plans/${g.id}/cancel`, { key: a.key })).data.group_plan;
  assert.equal(gc.status, "cancelled");
  assert.equal(gc.calendar_url, null);
  assert.equal((await api("GET", `/api/g/${token}`)).data.calendar_url, null);
});

// The next whole hour, at least a day ahead, that is one hour before New York changes its UTC offset.
function beforeNextDstChange() {
  const offset = (t) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" }).formatToParts(t).find((p) => p.type === "timeZoneName").value;
  const start = Math.ceil((Date.now() + 86_400_000) / 3_600_000) * 3_600_000;
  for (let t = start; t < start + 360 * 86_400_000; t += 3_600_000) {
    if (offset(t) !== offset(t + 2 * 3_600_000)) return new Date(t).toISOString().replace(".000Z", "Z");
  }
  throw new Error("no DST change in the next year");
}

test("a slot that crosses a DST change names both zone abbreviations", async () => {
  const a = await register();
  const b = await register();
  const id = await connect(a, b);
  const res = await api("POST", `/api/conversations/${id}/plans`, { key: a.key, body: { title: "Late", timezone: "America/New_York", duration_minutes: 120, slots: [beforeNextDstChange()] } });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const label = res.data.plan.slots[0].local;
  assert.match(label, /E[SD]T.*E[SD]T$/);
  assert.ok(label.includes("EST") && label.includes("EDT"), label);
});
