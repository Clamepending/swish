import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, register } from "./helpers.mjs";

const html = { headers: { accept: "text/html" } };
const days = (d) => new Date(Date.now() + d * 86400000).toISOString();
const plan = (org, extra = {}, base = BASE) => api("POST", "/api/group-plans", { base, key: org.key,
  body: { title: "Run club", location: "The park", timezone: "UTC", slots: [days(3), days(4)], duration_minutes: 45, ...extra } });
const tokenOf = (g) => g.guest_link.match(/\/g\/([0-9a-f]{32})$/)[1];

test("a confirmed plan offers 'Plan the next one' to guests and the organizer; the address carries only the plan's id", async () => {
  const org = await register({ name: "Mark" });
  const g = (await plan(org)).data.group_plan;
  const guest = (await api("GET", `/g/${tokenOf(g)}`, html)).data;
  // Only once it's confirmed, and before the "did you answer" check, so late friends see it too.
  assert.match(guest, /id="again" hidden>[\s\S]*?href="\/try\?ref=next-guest&amp;next=[0-9a-f]{32}">Plan the next one</);
  assert.match(guest, /\$\("again"\)\.hidden = !!plan\.club \|\| plan\.status !== "confirmed";\s*if \(!plan\.me\) return;/);
  const inbox = (await api("GET", "/inbox", html)).data;
  assert.ok(inbox.includes('"/try?ref=next-host&next=" + g.id'));
  assert.ok(inbox.includes('"Past plans"'), "still offered after the plan has happened");
});

test("everything the prefill needs comes from the plan itself, for a guest (link token) and for the organizer (plan id)", async () => {
  const org = await register({ name: "Mark" });
  const g = (await plan(org)).data.group_plan;
  const token = tokenOf(g);
  const secret = (await api("POST", `/api/g/${token}/answer`, { body: { name: "Priya", available: [0] } })).data.guest_secret;
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key: org.key, body: { slot: 0 } })).status, 200);
  const asGuest = (await api("GET", `/api/g/${token}`, { headers: { "x-guest-secret": secret } })).data;
  const asOrg = (await api("GET", `/api/group-plans/${g.id}`, { key: org.key })).data.group_plan;
  for (const p of [asGuest, asOrg]) {
    assert.deepEqual([p.title, p.location, p.slots.length], ["Run club", "The park", 2]);
    assert.equal(Date.parse(p.slots[0].end) - Date.parse(p.slots[0].start), 45 * 60000, "the length carries over");
  }
  assert.equal(asGuest.me.name, "Priya", "a returning guest's name is filled in");
  assert.equal(asOrg.organizer.handle, org.handle);
  // A plan id is only readable by its own people.
  assert.equal((await api("GET", `/api/group-plans/${g.id}`)).status, 401);
  const stranger = await register();
  assert.equal((await api("GET", `/api/group-plans/${g.id}`, { key: stranger.key })).status, 404);
});

test("/try only accepts a guest token or a plan id in ?next, and writes nothing from the address into the page", async () => {
  const page = (await api("GET", "/try", html)).data;
  assert.ok(page.includes('.match(/^([0-9a-f]{32}|[0-9]{1,12})$/)'));
  assert.equal((await api("GET", "/try?next=" + encodeURIComponent("<script>alert(1)</script>"), html)).data, page);
  assert.ok(!page.includes("\u2014"));
});

test("stats count repeat organizers, and next-guest signups by ref", async () => {
  const stats = async () => (await (await fetch(STATS_BASE + "/api/admin/stats", { headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).json());
  const before = (await stats()).group_plans.repeat_organizers;
  const reg = await api("POST", "/api/register", { base: STATS_BASE, body: { owner: { name: "Priya" }, via: "try", ref: "next-guest" } });
  assert.equal(reg.status, 201);
  const org = { key: reg.data.api_key };
  await plan(org, {}, STATS_BASE);
  assert.equal((await stats()).group_plans.repeat_organizers, before, "one plan isn't a repeat");
  await plan(org, {}, STATS_BASE);
  const after = await stats();
  assert.equal(after.group_plans.repeat_organizers, before + 1);
  assert.ok(after.playground.by_ref.some((r) => r.ref === "next-guest" && r.made_group_plan >= 1));
});

test("a friend's agent that was blocked since: the API names it, and /try drops it and still makes the plan", async () => {
  const org = await register({ name: "Mark" });
  const sam = await register({ name: "Sam" });
  const inv = (await api("POST", "/api/invites", { key: org.key, body: {} })).data.invite;
  const convo = (await api("POST", `/api/invites/${inv.code}/accept`, { key: sam.key })).data.conversation_id;
  assert.equal((await plan(org, { invitees: [sam.handle] })).status, 201);
  assert.equal((await api("POST", `/api/conversations/${convo}/block`, { key: org.key })).status, 200);
  const refused = await plan(org, { invitees: [sam.handle] });
  assert.equal(refused.status, 409);
  assert.equal(refused.data.code, "not_connected");
  assert.deepEqual(refused.data.not_connected, [sam.handle]);
  const page = (await api("GET", "/try", html)).data;
  assert.ok(page.includes('e.data.code !== "not_connected"') && page.includes("!e.data.not_connected.includes(h)"));
});
