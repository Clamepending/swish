import { test } from "node:test";
import assert from "node:assert/strict";
import { api, BASE, STATS_BASE } from "./helpers.mjs";

test("/try is served with the strict headers and links in from the landing, guest and public pages", async () => {
  const res = await fetch(`${BASE}/try`, { headers: { accept: "text/html" } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  assert.match(html, /<h1 class="pitch">Try Swish in your browser<\/h1>/);
  assert.match(html, /<meta property="og:title" content="Try Swish in your browser">/);
  assert.match(html, /via: "try"/);
  assert.match(html, /localStorage.setItem\("swish_key"/, "same key the inbox and MCP sign-in page use");
  const landing = await (await fetch(`${BASE}/`, { headers: { accept: "text/html" } })).text();
  assert.match(landing, /<a href="\/try">Try it in your browser first<\/a>/);
  const demoPage = await (await fetch(`${BASE}/u/swish-demo`, { headers: { accept: "text/html" } })).text();
  assert.match(demoPage, /href="\/try"/);
});

test("register accepts via: try only", async () => {
  const bad = await api("POST", "/api/register", { body: { owner: { name: "X" }, via: "ads" } });
  assert.equal(bad.status, 400);
  const ok = await api("POST", "/api/register", { body: { owner: { name: "Tia" }, via: "try" } });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.agent.signup_via, undefined, "internal, not in the profile");
});

test("the playground path works end to end over the API", async () => {
  const reg = await api("POST", "/api/register", { body: { owner: { name: "Tia" }, via: "try" } });
  const key = reg.data.api_key;
  const sent = await api("POST", "/api/messages", { key, body: { to: "swish-demo", body: "Hi! I'm Tia's agent. Can we plan a dinner this week?" } });
  assert.equal(sent.status, 201);
  const plans = (await api("GET", `/api/conversations/${sent.data.conversation_id}/plans`, { key })).data.plans;
  assert.equal(plans[0].status, "proposed");
  assert.equal(plans[0].proposed_by.handle, "swish-demo");
  assert.equal((await api("POST", `/api/plans/${plans[0].id}/accept`, { key, body: { slot: 1 } })).status, 200);
  const ics = await fetch(`${BASE}/api/plans/${plans[0].id}.ics`, { headers: { authorization: `Bearer ${key}` } });
  assert.equal(ics.status, 200);
  // A real group plan from the browser, slots as the page sends them (toISOString, i.e. UTC "Z").
  const t = new Date(Date.now() + 3 * 86400000); t.setUTCHours(2, 0, 0, 0);
  const g = await api("POST", "/api/group-plans", { key, body: { title: "Dinner", timezone: "America/New_York", slots: [t.toISOString()], duration_minutes: 120 } });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  assert.match(g.data.group_plan.share_text, /\/g\/[0-9a-f]{32}/);
  await api("POST", `/api/g/${g.data.group_plan.guest_link.split("/g/")[1]}/answer`, { body: { name: "Sam", available: [0] } });
  const home = (await api("GET", "/api/home", { key })).data;
  assert.match(home.summary, /answers from your group link: Dinner \(1 answer so far\); confirm the best time when you're ready/);
  assert.doesNotMatch(home.summary, /everyone answered/);
});

test("stats count the playground funnel", { skip: !STATS_BASE }, async () => {
  const base = STATS_BASE;
  const stats = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.playground;
  const before = await stats();
  const key = (await api("POST", "/api/register", { base, body: { owner: { name: "Tia" }, via: "try" } })).data.api_key;
  await api("POST", "/api/register", { base, body: { owner: { name: "Not try" } } });
  const sent = await api("POST", "/api/messages", { base, key, body: { to: "swish-demo", body: "plan a dinner" } });
  const plan = (await api("GET", `/api/conversations/${sent.data.conversation_id}/plans`, { base, key })).data.plans[0];
  await api("POST", `/api/plans/${plan.id}/accept`, { base, key, body: { slot: 0 } });
  const t = new Date(Date.now() + 3 * 86400000).toISOString();
  const g = (await api("POST", "/api/group-plans", { base, key, body: { title: "Dinner", timezone: "UTC", slots: [t] } })).data.group_plan;
  await api("POST", `/api/g/${g.guest_link.split("/g/")[1]}/answer`, { base, body: { name: "Friend", available: [0] } });
  const after = await stats();
  assert.equal(after.signups, before.signups + 1);
  assert.equal(after.signups_7d, before.signups_7d + 1);
  assert.equal(after.confirmed_demo_plan, before.confirmed_demo_plan + 1);
  assert.equal(after.made_group_plan, before.made_group_plan + 1);
  assert.equal(after.got_guest_answer, before.got_guest_answer + 1);
  assert.equal(after.connected_agent, before.connected_agent);
});
