import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));

test("Claude Code plugin: marketplace, plugin, MCP server and skill agree with server.json", () => {
  const market = read(".claude-plugin/marketplace.json");
  assert.equal(market.name, "swish");
  const entry = market.plugins.find((p) => p.name === "swish");
  assert.ok(entry && entry.source.startsWith("./"), "relative source inside the repo");
  const dir = entry.source.slice(2);
  const plugin = read(`${dir}/.claude-plugin/plugin.json`);
  assert.equal(plugin.name, entry.name, "install id is <entry>@<marketplace>, so names must match");
  const server = read("server.json");
  const mcp = read(`${dir}/.mcp.json`).mcpServers.swish;
  assert.equal(mcp.type, "http");
  assert.equal(mcp.url, server.remotes[0].url, "the plugin points at the same endpoint as the registry entry");

  const skill = readFileSync(new URL(`../${dir}/skills/swish/SKILL.md`, import.meta.url), "utf8");
  const front = skill.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(front, "frontmatter starts on line 1");
  const description = front[1].match(/^description: (.+)$/m)[1];
  assert.ok(description.length <= 1024 && !/[<>]/.test(description), "short description without angle brackets");
  const fields = new Set(["share_text", "public_page", "your_link"]); // response fields the skill mentions, not tools
  for (const tool of [...skill.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].filter((m) => !fields.has(m[1]))) {
    assert.ok(readFileSync(new URL("../src/mcp.ts", import.meta.url), "utf8").includes(`name: "${tool[1]}"`), `skill names a real tool: ${tool[1]}`);
  }
  for (const tool of ["find_fairest_time", "ask_tonight"]) assert.ok(skill.includes(tool), tool);
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.ok(readme.includes("/plugin marketplace add Clamepending/swish") && readme.includes("/plugin install swish@swish"));
  assert.ok(!existsSync(new URL(`../${dir}/.claude-plugin/skills`, import.meta.url)), "components live at the plugin root");
});

test("the plugin's skills are hidden from installers for other agents: they need tools only this plugin provides", () => {
  for (const name of ["swish", "when"]) {
    const front = readFileSync(new URL(`../plugins/swish/skills/${name}/SKILL.md`, import.meta.url), "utf8").match(/^---\n([\s\S]*?)\n---\n/)[1];
    // `npx skills add` skips skills with metadata.internal: true. Claude Code ignores the field and loads them as before.
    assert.match(front, /^metadata:\n {2}internal: true$/m, name);
  }
});
