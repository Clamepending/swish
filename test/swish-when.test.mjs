import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, api, register } from "./helpers.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ENDPOINT = JSON.parse(read("server.json")).remotes[0].url;
const skill = read("plugins/swish/skills/when/SKILL.md");
const front = Object.fromEntries(skill.match(/^---\n([\s\S]*?)\n---\n/)[1].split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
const mcp = async (key, method, params) => (await (await fetch(BASE + "/mcp", { method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${key}` },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;

test("/swish:when: only the user can start it, and it may make a link and read answers without asking, nothing more", async () => {
  assert.equal(front.name, "when", "the plugin is named swish, so this is /swish:when");
  assert.equal(front["disable-model-invocation"], "true");
  assert.ok(front.description.length <= 1024 && !/[<>]/.test(front.description));
  const allowed = front["allowed-tools"].split(/,\s*/);
  const tools = allowed.filter((t) => t.startsWith("mcp__")).map((t) => t.match(/^mcp__plugin_swish_swish__(\w+)$/)[1]);
  assert.deepEqual(tools.sort(), ["create_group_plan", "get_group_plan", "list_group_plans"], "confirming, cancelling and messaging still ask first");
  assert.deepEqual(allowed.filter((t) => !t.startsWith("mcp__")), ["Bash(date *)", "Bash(readlink /etc/localtime)"]);

  const { key } = await register();
  const real = new Set((await mcp(key, "tools/list")).tools.map((t) => t.name));
  const props = (await mcp(key, "tools/list")).tools.find((t) => t.name === "create_group_plan").inputSchema.properties;
  for (const name of skill.match(/`[a-z]+(?:_[a-z]+)+`/g).map((m) => m.slice(1, -1))) {
    assert.ok(real.has(name) || name in props || ["share_text", "announce_text"].includes(name), `${name} is a real tool or field`);
  }
  assert.ok(skill.includes("Leave `invitees` out"));
  assert.ok(!skill.includes("\u2014") && !read("README.md").slice(0, 1500).includes("\u2014"), "no em-dashes");
});

test("/swish:when: what it asks for works over MCP, from the link to the message for the group", async () => {
  const { key } = await register({ name: "Mark" });
  const call = async (name, args) => { const r = await mcp(key, "tools/call", { name, arguments: args }); assert.equal(r.isError, false, JSON.stringify(r)); return r.structuredContent; };
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const made = (await call("create_group_plan", { title: "Board games", slots: [`${day(4)}T19:00:00-08:00`, `${day(5)}T18:00:00-08:00`], timezone: "America/Los_Angeles", duration_minutes: 120 })).group_plan;
  assert.ok(made.share_text.includes(made.guest_link));
  assert.equal((await api("GET", "/api/inbox", { key })).data.conversations.length, 0, "nobody was messaged");
  assert.equal((await api("POST", `/api/g/${made.guest_link.split("/g/")[1]}/answer`, { body: { name: "Priya", available: [1] } })).status, 201);
  assert.ok((await call("list_group_plans", {})).group_plans.some((p) => p.id === made.id && p.status === "open"), "a bare /swish:when finds it");
  const tally = (await call("get_group_plan", { group_plan_id: made.id })).group_plan;
  assert.deepEqual(tally.slots[1].available, ["Priya"]);
  const done = (await call("confirm_group_plan", { group_plan_id: made.id, slot: 1 })).group_plan;
  assert.match(done.announce_text, /^"?Board games"? is on: /);
});

test("/swish:when: the browser fallback opens the link maker with the title filled in, tagged for stats", async () => {
  const url = new URL(skill.match(/https:\/\/\S+\/pick\?\S+/)[0]);
  assert.equal(url.origin, new URL(ENDPOINT).origin);
  const page = await (await fetch(BASE + url.pathname + url.search, { headers: { accept: "text/html" } })).text();
  assert.ok(page.includes('value="Board games"'));
  assert.ok(page.includes('"ref":"embed-claude-code"'));
});

test("README install buttons point at this server, in each app's own format", () => {
  const top = read("README.md").split("![Swish")[0];
  const link = (label) => new URL(top.match(new RegExp(`\\[!\\[Add to ${label}\\]\\([^)]+\\)\\]\\(([^)]+)\\)`))[1]);
  const claude = link("Claude");
  assert.equal(claude.origin + claude.pathname, "https://claude.ai/customize/connectors");
  assert.deepEqual(Object.fromEntries(claude.searchParams), { modal: "add-custom-connector", connectorName: "Swish", connectorUrl: ENDPOINT });
  const cursor = link("Cursor");
  assert.equal(cursor.origin + cursor.pathname, "https://cursor.com/en/install-mcp");
  assert.equal(cursor.searchParams.get("name"), "swish");
  assert.deepEqual(JSON.parse(Buffer.from(cursor.searchParams.get("config"), "base64").toString()), { url: ENDPOINT });
  const code = link("VS Code");
  assert.equal(code.origin + code.pathname, "https://vscode.dev/redirect");
  const [scheme, config] = code.searchParams.get("url").split("?");
  assert.equal(scheme, "vscode:mcp/install");
  assert.deepEqual(JSON.parse(decodeURIComponent(config)), { name: "swish", type: "http", url: ENDPOINT });
  // GitHub drops links that aren't http(s), so a cursor: or vscode: address would show as plain text.
  for (const [, href] of top.matchAll(/\]\((\S+?)\)/g)) assert.match(href, /^https:\/\//);
  assert.ok(top.includes("claude plugin marketplace add Clamepending/swish && claude plugin install swish@swish") && top.includes("/swish:when "));
});
