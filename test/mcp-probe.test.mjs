import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, PROD_BASE, STATS_BASE } from "./helpers.mjs";

const PROBE = process.env.SWISH_TEST_PROBE_TOKEN;
const rpc = (base, method, params, token) =>
  fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
  });
const INIT = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "glama-like", version: "1" } };

test("no token: initialize and tools/list still answer 401 with the OAuth challenge, so clients start sign-in", async () => {
  for (const base of [BASE, STATS_BASE]) {
    for (const [method, params] of [["initialize", INIT], ["tools/list"], ["tools/call", { name: "get_home", arguments: {} }]]) {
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
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  const card = await res.json();
  assert.equal(card.serverInfo.name, "swish");
  assert.match(card.transport.url, /\/mcp$/);
  assert.equal(card.transport.type, "streamable-http");
  assert.equal(card.authentication.required, true);
  assert.match(card.authentication.protectedResourceMetadata, /\/\.well-known\/oauth-protected-resource\/mcp$/);
  const listed = (await (await rpc(STATS_BASE, "tools/list", {}, PROBE)).json()).result.tools;
  assert.deepEqual(card.tools, listed, "the card matches tools/list exactly");
  assert.ok(!JSON.stringify(card).includes("\u2014"), "no em-dashes");
  // The instructions every MCP client gets lead with the group plan (works for friends with no account), then invites.
  assert.ok(card.instructions.indexOf("create_group_plan") > -1 && card.instructions.indexOf("create_group_plan") < card.instructions.indexOf("create_invite"));
});
