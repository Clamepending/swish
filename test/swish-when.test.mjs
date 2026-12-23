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
  assert.deepEqual(tools.sort(), ["check_group_link", "make_group_link"], "confirming still asks first");
  assert.deepEqual(allowed.filter((t) => !t.startsWith("mcp__")), ["Bash(date *)", "Bash(readlink /etc/localtime)"]);

  const { key } = await register();
  const real = new Set((await mcp(key, "tools/list")).tools.map((t) => t.name));
  const props = (await mcp(key, "tools/list")).tools.find((t) => t.name === "make_group_link").inputSchema.properties;
  for (const name of skill.match(/`[a-z]+(?:_[a-z]+)+`/g).map((m) => m.slice(1, -1))) {
    assert.ok(real.has(name) || name in props || ["share_text", "announce_text", "organizer_link"].includes(name), `${name} is a real tool or field`);
  }
  assert.ok(!skill.includes("\u2014") && !read("README.md").slice(0, 1500).includes("\u2014"), "no em-dashes");
});

test("/swish:when: with an account, the same call puts the plan in the owner's inbox", async () => {
  const { key } = await register({ name: "Mark" });
  const call = async (name, args) => { const r = await mcp(key, "tools/call", { name, arguments: args }); assert.equal(r.isError, false, JSON.stringify(r)); return r.structuredContent; };
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const made = await call("make_group_link", { name: "Someone Else", what: "Board games", times: [`${day(4)}T19:00`, `${day(5)}T18:00`], timezone: "America/Los_Angeles" });
  assert.equal(made.organizer, "Mark", "the account's name, not the one passed in");
  assert.equal(made.expires_at, null, "plans in an account aren't deleted");
  assert.equal((await api("GET", "/api/inbox", { key })).data.conversations.length, 0, "nobody was messaged");
  assert.equal((await api("POST", `/api/g/${made.group_link.split("/g/")[1]}/answer`, { body: { name: "Priya", available: [1] } })).status, 201);
  assert.ok((await api("GET", "/api/group-plans", { key })).data.group_plans.some((p) => p.guest_link === made.group_link && p.slots[1].count === 1));
  assert.deepEqual((await call("check_group_link", { organizer_link: made.organizer_link })).times[1].can_make_it, ["Priya"]);
  assert.match((await call("confirm_group_link", { organizer_link: made.organizer_link, slot: 1 })).announce_text, /^"?Board games"? is on: /);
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
