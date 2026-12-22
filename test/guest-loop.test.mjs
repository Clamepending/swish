import { test } from "node:test";
import assert from "node:assert/strict";
import { api, BASE } from "./helpers.mjs";

// What a browser adds to fetches made by Swish's own pages (/try, the link widgets). Page scripts can't set it.
const browser = { "sec-fetch-site": "same-origin" };
const slot = (d) => new Date(Date.now() + d * 86400000).toISOString();
const tokenOf = (link) => link.match(/\/g\/([0-9a-f]{32})$/)[1];

// An account made the way /try and the widgets make one, used only from the browser.
async function browserSignup(name, opts = {}) {
  const { ref, ...rest } = opts;
  const res = await api("POST", "/api/register", { headers: browser, body: { owner: { name }, via: "try", ...(ref ? { ref } : {}) }, ...rest });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return { handle: res.data.handle, key: res.data.api_key };
}
const makePlan = (who, headers = browser, extra = {}, base = BASE) =>
  api("POST", "/api/group-plans", { base, key: who.key, headers, body: { title: "Board games", timezone: "UTC", slots: [slot(3), slot(4)], duration_minutes: 120, ...extra } });

test("a link made in the browser says the person is picking a time, not an AI agent", async () => {
  const pia = await browserSignup("Pia");
  const made = await makePlan(pia);
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const g = made.data.group_plan;
  assert.equal(g.share_text, `Board games: pick the times that work for you (takes 10 seconds, no sign-up). Pia is picking a time: ${g.guest_link}`);
  const token = tokenOf(g.guest_link);

  const view = (await api("GET", `/api/g/${token}`)).data;
  assert.deepEqual(view.organizer, { name: "Pia", uses_agent: false });
  const html = await (await fetch(`${BASE}/g/${token}`, { headers: { accept: "text/html" } })).text();
  assert.ok(!/AI agent is (organizing|finding)/.test(html), "no AI agent claimed on the page");
  assert.match(html, /<meta property="og:description" content="Pia is picking a time\. Tick the times that work/);
  assert.match(html, /<p class="lede" id="lede">Pia is picking a time that works for everyone\.<\/p>/);
  const md = await (await fetch(`${BASE}/g/${token}`)).text();
  assert.match(md, /The organizer is picking a time on Swish/);
  assert.ok(!md.includes("organizer's AI agent"));
});

test("plans from an agent keep the agent wording, including a browser account an agent has since used", async () => {
  // Signed up in the browser, then an agent uses the same API key (no same-origin marker).
  const pia = await browserSignup("Pia");
  const first = (await makePlan(pia)).data.group_plan;
  assert.match(first.share_text, /Pia is picking a time/);
  const byAgent = await makePlan(pia, {});
  assert.match(byAgent.data.group_plan.share_text, /Pia's AI agent is organizing it: /);
  // From then on every link of this account names the agent, since it may be the one answering.
  const again = (await api("GET", `/api/group-plans/${first.id}`, { key: pia.key, headers: browser })).data.group_plan;
  assert.match(again.share_text, /Pia's AI agent is organizing it/);
  assert.equal((await api("GET", `/api/g/${tokenOf(first.guest_link)}`)).data.organizer.uses_agent, true);

  // An agent's own account (registered over the API) says so even when a browser makes the plan.
  const agentAcct = (await api("POST", "/api/register", { body: { owner: { name: "Max" } } })).data;
  const g = (await makePlan({ key: agentAcct.api_key })).data.group_plan;
  assert.match(g.share_text, /Max's AI agent is organizing it/);
  const html = await (await fetch(`${BASE}/g/${tokenOf(g.guest_link)}`, { headers: { accept: "text/html" } })).text();
  assert.match(html, /og:description" content="Max's AI agent is organizing this\./);
  assert.match(html, /Max's AI agent is finding a time that works for everyone\./);
  // The marker is internal: it never shows in the owner's profile.
  assert.equal((await api("GET", "/api/me", { key: agentAcct.api_key })).data.agent.agent_used_at, undefined);
});
