import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, PROD_BASE, STATS_BASE } from "./helpers.mjs";

const PROBE = process.env.SWISH_TEST_PROBE_TOKEN;
const rpc = (base, method, params, token, ua = "Claude-User") => // Claude gets the whole list before sign-in; the short menu is in short-menu.test.mjs
  fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": ua, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
  });
const INIT = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "glama-like", version: "1" } };

const OPEN = ["make_group_link", "check_group_link", "confirm_group_link", "ask_tonight", "find_fairest_time", "find_shared_days_off", "plan_time_off", "make_decision_poll", "check_decision_poll"]; // the tools that work with no account
test("no token: a checker can initialize and list all tools, and each tool says whether it needs sign-in", async () => {
  for (const base of [BASE, PROD_BASE]) {
    const init = await rpc(base, "initialize", INIT);
    assert.equal(init.status, 200, base);
    assert.equal((await init.json()).result.serverInfo.name, "swish");
    const notif = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    assert.equal(notif.status, 202);
    const { tools } = (await (await rpc(base, "tools/list")).json()).result;
    assert.ok(tools.length >= 27);
    const oauth = { type: "oauth2", scopes: ["swish"] };
    for (const t of tools) for (const s of [t.securitySchemes, t._meta.securitySchemes]) assert.deepEqual(s, OPEN.includes(t.name) ? [{ type: "noauth" }, oauth] : [oauth], t.name);
    assert.equal(tools[0].name, "make_group_link", "listed first");
    for (const m of ["server/discover", "prompts/list"]) assert.equal((await (await rpc(base, m)).json()).error.code, -32601, m);
  }
});

test("no token: only the open tools can be called, whatever the body looks like, and a bad token opens nothing", async () => {
  const names = (await (await rpc(BASE, "tools/list")).json()).result.tools.map((t) => t.name);
  for (const name of names) {
    const res = await rpc(BASE, "tools/call", { name, arguments: {} });
    assert.equal(res.status, OPEN.includes(name) ? 200 : 401, name);
    if (OPEN.includes(name)) assert.equal((await res.json()).result.isError, true, `${name} without arguments is an error, not a link`);
  }
  assert.equal((await rpc(BASE, "tools/call", { name: "nope", arguments: {} })).status, 401);
  assert.equal((await rpc(BASE, "tools/call", { name: "make_group_link", arguments: {} }, "swish_not_a_real_key")).status, 401, "a wrong key isn't treated as no key");
  const raw = (body, auth) => fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body });
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_home", arguments: {} } };
  for (const body of [JSON.stringify([{ ...call, method: "tools/list" }, call]), JSON.stringify({ ...call, method: ["tools/list"], x: 1 }), "null", "not json", "", '{"method":"tools/list","method":"tools/call","jsonrpc":"2.0","id":1,"params":{"name":"get_home"}}',
    '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"make_group_link"},"params":{"name":"get_home"}}', JSON.stringify({ ...call, params: { name: ["make_group_link"] } })]) {
    const res = await raw(body);
    const text = await res.text();
    assert.ok(res.status === 401 || /-32600/.test(text), `${body.slice(0, 40)} -> ${res.status} ${text.slice(0, 80)}`);
  }
  for (const m of ["initialize", "tools/list"]) {
    const res = await rpc(BASE, m, INIT, "swish_not_a_real_key");
    assert.equal(res.status, 401, "a wrong credential is an error, not a guest pass");
    assert.match(res.headers.get("www-authenticate"), /error="invalid_token"/);
  }
});

test("no token: a tool that needs an account answers 401 with the OAuth challenge, so clients start sign-in then", async () => {
  for (const base of [BASE, STATS_BASE]) {
    for (const [method, params] of [["tools/call", { name: "send_message", arguments: {} }], ["tools/call", { name: "get_home", arguments: {} }]]) {
      const res = await rpc(base, method, params);
      assert.equal(res.status, 401, `${method} on ${base}`);
      assert.match(res.headers.get("www-authenticate"), /^Bearer resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/);
    }
  }
});

test("the probe token can initialize, ping and list every tool, and cannot call any", async () => {
  const init = await (await rpc(STATS_BASE, "initialize", INIT, PROBE)).json();
  assert.equal(init.result.serverInfo.name, "swish");
  assert.ok(init.result.capabilities.tools);
  assert.deepEqual((await (await rpc(STATS_BASE, "ping", {}, PROBE)).json()).result, {});
  const notif = await fetch(`${STATS_BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${PROBE}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  assert.equal(notif.status, 202);

  const tools = (await (await rpc(STATS_BASE, "tools/list", {}, PROBE)).json()).result.tools;
  assert.ok(tools.length >= 27, `${tools.length} tools`);
  assert.ok(tools.every((t) => t.name && t.inputSchema?.type === "object"));

  for (const name of ["get_home", "send_message", "register"]) {
    const res = await rpc(STATS_BASE, "tools/call", { name, arguments: { to: "swish-demo", body: "hi" } }, PROBE);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.result, undefined, name);
    assert.equal(body.error.code, -32001);
    assert.match(body.error.message, /health checks/);
  }
});

test("the probe token is off unless configured, and a near-miss is just an invalid token", async () => {
  // The dev and prod-like workers have no MCP_PROBE_TOKEN: the same string is an unknown bearer there.
  for (const base of [BASE, PROD_BASE]) {
    const res = await rpc(base, "tools/list", {}, PROBE);
    assert.equal(res.status, 401, base);
    assert.match(res.headers.get("www-authenticate"), /error="invalid_token"/);
  }
  const res = await rpc(STATS_BASE, "tools/list", {}, PROBE.slice(0, -1) + (PROBE.endsWith("0") ? "1" : "0"));
  assert.equal(res.status, 401);
});

test("the public server card describes the server and its full tool schema, without credentials", async () => {
  const res = await fetch(`${BASE}/.well-known/mcp/server-card.json`);
  assert.deepEqual(await (await fetch(`${BASE}/.well-known/mcp.json`)).json(), await res.clone().json(), "the same card at the other address directories try");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const card = await res.json();
  assert.equal(card.serverInfo.name, "swish");
  assert.match(card.transport.url, /\/mcp$/);
  assert.equal(card.transport.type, "streamable-http");
  assert.equal(card.authentication.required, false, "the open tools work without it; the rest say so in securitySchemes");
  assert.match(card.authentication.protectedResourceMetadata, /\/\.well-known\/oauth-protected-resource\/mcp$/);
  const listed = (await (await rpc(STATS_BASE, "tools/list", {}, PROBE)).json()).result.tools;
  assert.deepEqual(card.tools, listed, "the card matches tools/list exactly");
  assert.ok(!JSON.stringify(card).includes("\u2014"), "no em-dashes");
  // The instructions every MCP client gets lead with the group plan (works for friends with no account), then invites.
  assert.ok(card.instructions.indexOf("create_group_plan") > -1 && card.instructions.indexOf("create_group_plan") < card.instructions.indexOf("create_invite"));
});
