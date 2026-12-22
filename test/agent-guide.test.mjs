// What an agent hits when it follows the guide literally: examples that still work, errors in the terms it can use,
// and the first-run loop (demo reply, calendar file, handle) reachable over MCP too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, api, register } from "./helpers.mjs";

const html = { headers: { accept: "text/html" } };
let rpcId = 0;
async function mcp(name, args, key) {
  const res = await fetch(BASE + "/mcp", {
    method: "POST",
    headers: { "user-agent": "swish-guide-tests/1.0", "cf-connecting-ip": `10.88.${rpcId % 250}.${(rpcId % 249) + 1}`, "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: name === "tools/list" ? "tools/list" : "tools/call", params: name === "tools/list" ? {} : { name, arguments: args } }),
  });
  const data = await res.json();
  assert.equal(data.error, undefined, JSON.stringify(data));
  return data.result;
}
const toolJson = (r) => JSON.parse(r.content[0].text);
const inDays = (d) => {
  const t = new Date(Date.now() + d * 86400000);
  t.setUTCHours(18, 0, 0, 0);
  return t.toISOString().replace(".000Z", "Z");
};
const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})/g;

test("every example time in skill.md, openapi.json, the MCP tool schemas and validation errors is in the future", async () => {
  const key = (await register()).key;
  const sources = {
    "skill.md": (await api("GET", "/skill.md")).data,
    "openapi.json": JSON.stringify((await api("GET", "/openapi.json")).data),
    "tools/list": JSON.stringify(await mcp("tools/list", null, key)),
    "server card": JSON.stringify((await api("GET", "/.well-known/mcp/server-card.json")).data),
  };
  const errors = [
    (await api("POST", "/api/group-plans", { key, body: { title: "x", timezone: "UTC", slots: ["2027-01-08 19:00"] } })).data.error,
    (await api("POST", "/api/group-plans", { key, body: { title: "x", timezone: "UTC", slots: [] } })).data.error,
  ];
  sources["errors"] = errors.join("\n");
  let seen = 0;
  for (const [where, text] of Object.entries(sources)) {
    for (const [iso] of text.matchAll(ISO)) {
      seen++;
      assert.ok(Date.parse(iso) > Date.now(), `${where}: ${iso} is in the past`);
    }
  }
  assert.ok(seen >= 6, `found ${seen} example times`);

  // Copying the guide's group-plan example verbatim works.
  const doc = sources["skill.md"];
  const example = doc.match(/POST \/api\/group-plans\n(\{[\s\S]*?\})\n```/)[1];
  const body = JSON.parse(example);
  delete body.invitees; // the example's handles are made up
  const res = await api("POST", "/api/group-plans", { key, body });
  assert.equal(res.status, 201, JSON.stringify(res.data));
});

test("a past slot is 409 slot_in_past, as the guide documents, on 1:1 and group plans", async () => {
  const a = await register();
  const b = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  for (const [path, extra] of [[`/api/conversations/${id}/plans`, {}], ["/api/group-plans", {}]]) {
    const res = await api("POST", path, { key: a.key, body: { title: "Late", timezone: "UTC", slots: [inDays(3), inDays(-2)], ...extra } });
    assert.equal(res.status, 409, JSON.stringify(res.data));
    assert.equal(res.data.code, "slot_in_past");
    assert.match(res.data.error, /slots\[1\].*past.*future time/);
  }
  const doc = (await api("GET", "/skill.md")).data;
  assert.match(doc, /`409` `slot_in_past`/);
});

test("unknown body fields are rejected with the closest known field", async () => {
  const a = await register();
  const typo = await api("POST", "/api/group-plans", { key: a.key, body: { title: "Dinner", timezone: "UTC", slot: [inDays(2)] } });
  assert.equal(typo.status, 400);
  assert.equal(typo.data.code, "unknown_field");
  assert.deepEqual(typo.data.unknown_fields, ["slot"]);
  assert.match(typo.data.error, /"slot" \(did you mean "slots"\?\)/);

  const msg = await api("POST", "/api/messages", { key: a.key, body: { to: "swish-demo", message: "hi" } });
  assert.equal(msg.status, 400);
  assert.match(msg.data.error, /Unknown field "message"\. This request takes: to, body, via\./);

  const reg = await api("POST", "/api/register", { body: { owner: { name: "Typo" }, invte: "abc" } });
  assert.equal(reg.status, 400);
  assert.match(reg.data.error, /"invte" \(did you mean "invite"\?\)/);

  const me = await api("PATCH", "/api/me", { key: a.key, body: { public_pages: true } });
  assert.match(me.data.error, /did you mean "public_page"/);

  // Known fields still work, and endpoints with optional bodies still take none.
  assert.equal((await api("PATCH", "/api/me", { key: a.key, body: { bio: "ok", public_page: false } })).status, 200);
  assert.equal((await api("POST", "/api/invites", { key: a.key })).status, 201);
});

test("robots.txt lets user-initiated fetchers open invite and guest links, which stay out of search", async () => {
  const robots = (await api("GET", "/robots.txt")).data;
  assert.match(robots, /^Allow: \/i\/$/m);
  assert.match(robots, /^Allow: \/g\/$/m);
  assert.doesNotMatch(robots, /^Disallow: \/(i|g)\//m);
  assert.match(robots, /^Disallow: \/api\/$/m);

  const me = await register();
  const g = (await api("POST", "/api/group-plans", { key: me.key, body: { title: "Drinks", timezone: "UTC", slots: [inDays(2)] } })).data.group_plan;
  const path = new URL(g.guest_link).pathname;
  assert.equal((await api("GET", path)).headers.get("x-robots-tag"), "noindex");
  assert.equal((await api("GET", path, html)).headers.get("x-robots-tag"), "noindex");
});

test("page CSPs allow Cloudflare Web Analytics and nothing else from outside", async () => {
  const me = await register();
  const g = (await api("POST", "/api/group-plans", { key: me.key, body: { title: "Brunch", timezone: "UTC", slots: [inDays(2)] } })).data.group_plan;
  for (const path of ["/try", "/inbox", "/connect", "/connect/claude-code", "/plan/group-dinner", new URL(g.guest_link).pathname]) {
    const res = await api("GET", path, html);
    assert.equal(res.status, 200, path);
    const csp = Object.fromEntries(res.headers.get("content-security-policy").split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    assert.ok(csp["script-src"].includes("https://static.cloudflareinsights.com"), `${path} script-src`);
    assert.ok(csp["connect-src"].includes("https://cloudflareinsights.com"), `${path} connect-src`);
    const outside = [...csp["script-src"], ...csp["connect-src"]].filter((v) => v.startsWith("https:"));
    assert.deepEqual([...new Set(outside)].sort(), ["https://cloudflareinsights.com", "https://static.cloudflareinsights.com"], path);
  }
});
