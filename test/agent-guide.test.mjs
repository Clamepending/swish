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
