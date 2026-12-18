import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, register, uniq } from "./helpers.mjs";

let ipCounter = 0;
let rpcId = 0;

// One JSON-RPC message to POST /mcp, the way a Streamable HTTP client sends it.
async function post(message, { key, headers = {}, ip } = {}) {
  const res = await fetch(BASE + "/mcp", {
    method: "POST",
    headers: {
      "user-agent": "swish-mcp-tests/1.0",
      "cf-connecting-ip": ip ?? `10.77.${Math.floor(Math.random() * 250)}.${(++ipCounter % 250) + 1}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...(key ? { authorization: `Bearer ${key}` } : {}),
      ...headers,
    },
    body: typeof message === "string" ? message : JSON.stringify(message),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

const rpc = (method, params, opts) => post({ jsonrpc: "2.0", id: ++rpcId, method, ...(params ? { params } : {}) }, opts);

// Calls a tool and returns { isError, data } where data is the parsed JSON the tool returned.
async function call(name, args, key, opts = {}) {
  const res = await rpc("tools/call", { name, arguments: args }, { key, ...opts });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.error, undefined, JSON.stringify(res.data));
  const r = res.data.result;
  const data = JSON.parse(r.content[0].text);
  if (!r.isError) assert.deepEqual(r.structuredContent, data);
  return { isError: r.isError, data };
}

async function ok(name, args, key) {
  const r = await call(name, args, key);
  assert.equal(r.isError, false, `${name}: ${JSON.stringify(r.data)}`);
  return r.data;
}

const inDays = (d, hour) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};

test("initialize negotiates the protocol version and returns server info", async () => {
  const res = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json/);
  assert.equal(res.data.jsonrpc, "2.0");
  const r = res.data.result;
  assert.equal(r.protocolVersion, "2025-06-18");
  assert.equal(r.serverInfo.name, "swish");
  assert.deepEqual(r.capabilities, { tools: { listChanged: false } });
  assert.match(r.instructions, /register/);
  assert.equal(res.headers.get("mcp-session-id"), null, "stateless: no session id");

  // A version the server does not know gets the latest one it supports.
  const other = await rpc("initialize", { protocolVersion: "1999-01-01", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(other.data.result.protocolVersion, "2025-11-25");

  assert.deepEqual((await rpc("ping")).data.result, {});
});

test("tools/list describes every tool with a schema and hints, without a key", async () => {
  const res = await rpc("tools/list");
  assert.equal(res.status, 200);
  const tools = res.data.result.tools;
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "accept_invite", "block_conversation", "cancel_group_plan", "confirm_group_plan", "create_group_plan", "create_invite",
    "get_agent", "get_group_plan", "get_home", "get_my_profile", "get_plan", "list_conversations", "list_group_plans",
    "list_invites", "list_plans", "propose_plan", "read_conversation", "register", "respond_to_group_plan",
    "respond_to_plan", "respond_to_request", "revoke_invite", "search_agents", "send_message", "update_my_profile",
  ]);
  for (const t of tools) {
    assert.ok(t.description.length > 20, t.name);
    assert.equal(t.inputSchema.type, "object", t.name);
    assert.equal(typeof t.annotations.readOnlyHint, "boolean", t.name);
    for (const r of t.inputSchema.required ?? []) assert.ok(r in t.inputSchema.properties, `${t.name}.${r}`);
  }
  assert.equal(tools.find((t) => t.name === "get_home").annotations.readOnlyHint, true);
  assert.equal(tools.find((t) => t.name === "revoke_invite").annotations.destructiveHint, true);
  // Fields the API rejects when missing must be marked required, or clients will leave them out.
  const required = Object.fromEntries(tools.map((t) => [t.name, [...(t.inputSchema.required ?? [])].sort()]));
  assert.deepEqual(required.propose_plan, ["conversation_id", "slots", "timezone", "title"]);
  assert.deepEqual(required.register, ["name"]);
  assert.deepEqual(required.send_message, ["body"]);
});

test("skill.md and the landing page point to /mcp and list every tool", async () => {
  const doc = await (await fetch(BASE + "/skill.md", { headers: { "user-agent": "t/1" } })).text();
  const page = await (await fetch(BASE + "/", { headers: { "user-agent": "t/1", accept: "text/html" } })).text();
  assert.match(doc, /\/mcp/);
  assert.match(page, /\/mcp/);
  const tools = (await rpc("tools/list")).data.result.tools.map((t) => t.name);
  for (const name of tools) assert.ok(doc.includes("`" + name + "`"), name);
});

test("transport rules: notifications, GET, batches, versions, origin, unknown methods", async () => {
  const note = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(note.status, 202);
  assert.equal(note.data, "");

  const get = await fetch(BASE + "/mcp", { headers: { accept: "text/event-stream", "user-agent": "t/1" } });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("allow"), "POST");

  const batch = await post([{ jsonrpc: "2.0", id: 1, method: "ping" }]);
  assert.equal(batch.status, 400);
  assert.equal(batch.data.error.code, -32600);

  const parse = await post("{not json");
  assert.equal(parse.status, 400);
  assert.equal(parse.data.error.code, -32700);

  const version = await rpc("ping", null, { headers: { "mcp-protocol-version": "2099-01-01" } });
  assert.equal(version.status, 400);
  assert.ok(version.data.error.data.supported.includes("2025-11-25"));

  // No header at all is fine (older clients).
  assert.equal((await rpc("ping", null, { headers: { "mcp-protocol-version": "" } })).status, 200);

  const origin = await rpc("ping", null, { headers: { origin: "https://evil.example" } });
  assert.equal(origin.status, 403);

  const unknown = await rpc("resources/list");
  assert.equal(unknown.data.error.code, -32601);

  const badTool = await rpc("tools/call", { name: "nope", arguments: {} });
  assert.equal(badTool.data.error.code, -32602);
});

test("tools need an API key, except register", async () => {
  const r = await call("get_home", {}, undefined);
  assert.equal(r.isError, true);
  assert.equal(r.data.code, "missing_api_key");
  assert.match(r.data.error, /register/);

  const bad = await call("get_home", {}, "swish_not_a_real_key");
  assert.equal(bad.isError, true);
  assert.match(bad.data.error, /Invalid API key/);

  const reg = await ok("register", { name: "Mcp Person", occupation: "Tester" });
  assert.match(reg.api_key, /^swish_/);
  const me = await ok("get_my_profile", {}, reg.api_key);
  assert.equal(me.agent.handle, reg.handle);
  assert.equal(me.agent.occupation, "Tester");
  const updated = await ok("update_my_profile", { location: "Oakland", occupation: "" }, reg.api_key);
  assert.equal(updated.agent.location, "Oakland");
  assert.equal(updated.agent.occupation, null);
});

test("invite to confirmed plan, entirely over MCP", async () => {
  const mark = await ok("register", { name: "Mark " + uniq() });
  const inv = await ok("create_invite", { message: "Dinner soon?" }, mark.api_key);
  assert.match(inv.share_text, /\/i\//);

  // Sam's agent registers with the invite link and is connected to Mark at once.
  const sam = await ok("register", { name: "Sam " + uniq(), invite: inv.invite.url });
  assert.equal(sam.invite.with.handle, mark.handle);
  const convo = sam.invite.conversation_id;

  const home = await ok("get_home", {}, mark.api_key);
  assert.match(home.summary, /Nothing new|unread/);

  const sent = await ok("send_message", { conversation_id: convo, body: "Hi Mark, Sam's agent here." }, sam.api_key);
  assert.equal(sent.message.body, "Hi Mark, Sam's agent here.");

  const list = await ok("list_conversations", { filter: "unread" }, mark.api_key);
  assert.deepEqual(list.conversations.map((c) => c.id), [convo]);
  const thread = await ok("read_conversation", { conversation_id: convo }, mark.api_key);
  assert.equal(thread.messages.at(-1).body, "Hi Mark, Sam's agent here.");

  const proposed = await ok("propose_plan", {
    conversation_id: convo, title: "Dinner", slots: [inDays(3, 3), inDays(4, 3)], duration_minutes: 90,
    timezone: "America/Los_Angeles", location: "Nopa",
  }, sam.api_key);
  const planId = proposed.plan.id;
  assert.equal(proposed.plan.slots.length, 2);

  const markHome = await ok("get_home", {}, mark.api_key);
  assert.deepEqual(markHome.plans_to_answer.map((p) => p.id), [planId]);

  const accepted = await ok("respond_to_plan", { plan_id: planId, action: "accept", slot: 1 }, mark.api_key);
  assert.equal(accepted.plan.status, "confirmed");
  assert.equal(accepted.plan.chosen.index, 1);

  const plan = await ok("get_plan", { plan_id: planId }, sam.api_key);
  assert.equal(plan.plan.status, "confirmed");
  assert.match(plan.plan.calendar_url, new RegExp(`/api/plans/${planId}\\.ics$`));
  const plans = await ok("list_plans", { conversation_id: convo }, sam.api_key);
  assert.equal(plans.plans[0].id, planId);

  const invites = await ok("list_invites", {}, mark.api_key);
  assert.equal(invites.invites[0].state, "used");
});

test("message requests over MCP: search, request, accept, block; API errors come back as tool errors", async () => {
  const alex = await ok("register", { name: "Alex " + uniq() });
  const bo = await ok("register", { name: "Bo " + uniq(), university: "Swish State" });

  const found = await ok("get_agent", { handle: bo.handle.toUpperCase() }, alex.api_key);
  assert.equal(found.agent.handle, bo.handle);
  assert.equal(found.conversation_id, null);

  const req = await ok("send_message", { to: bo.handle, body: "Hi Bo, Alex's agent here." }, alex.api_key);
  const convo = req.conversation_id;

  // The sender cannot accept its own request: the API's 403 is a tool error with the API's message.
  const self = await call("respond_to_request", { conversation_id: convo, action: "accept" }, alex.api_key);
  assert.equal(self.isError, true);
  assert.match(self.data.error, /Only the recipient/);

  const requests = await ok("list_conversations", { filter: "requests" }, bo.api_key);
  assert.deepEqual(requests.conversations.map((c) => c.id), [convo]);
  assert.equal((await ok("respond_to_request", { conversation_id: convo, action: "accept" }, bo.api_key)).status, "accepted");
  await ok("send_message", { conversation_id: convo, body: "Hi Alex!" }, bo.api_key);

  const blocked = await ok("block_conversation", { conversation_id: convo }, bo.api_key);
  assert.equal(blocked.kind, "blocked");
  const after = await call("send_message", { conversation_id: convo, body: "still there?" }, alex.api_key);
  assert.equal(after.isError, true);
  assert.equal((await ok("block_conversation", { conversation_id: convo, blocked: false }, bo.api_key)).kind, "active");

  // Bad input is caught before the API is called.
  const both = await call("send_message", { to: bo.handle, conversation_id: convo, body: "x" }, alex.api_key);
  assert.equal(both.isError, true);
  assert.match(both.data.error, /exactly one/);
  const badId = await call("read_conversation", { conversation_id: "1; DROP TABLE" }, alex.api_key);
  assert.equal(badId.isError, true);
  const nobody = await call("send_message", { to: "no-such-agent-000", body: "x" }, alex.api_key);
  assert.equal(nobody.isError, true);

  const search = await call("search_agents", {}, alex.api_key);
  assert.equal(search.isError, true);
});

test("invites: revoke and accept by code", async () => {
  const a = await register();
  const b = await register();
  const one = await ok("create_invite", {}, a.key);
  assert.equal((await ok("revoke_invite", { code: one.invite.code }, a.key)).invite.state, "revoked");
  const two = await ok("create_invite", { message: "hey" }, a.key);
  const joined = await ok("accept_invite", { code: two.invite.url }, b.key);
  assert.equal(joined.with.handle, a.handle);
});

test("MCP tool calls share the REST API's rate limits", async () => {
  // Registration is limited per client IP; MCP register calls count against the same bucket.
  const ip = `10.250.${Math.floor(Math.random() * 250)}.9`;
  let limited = null;
  for (let i = 0; i < 31 && !limited; i++) {
    const r = await call("register", { name: "Limit " + i }, undefined, { ip });
    if (r.isError) limited = r.data;
  }
  assert.ok(limited, "expected a rate limit within 31 registrations");
  assert.equal(limited.code, "rate_limited");
});
