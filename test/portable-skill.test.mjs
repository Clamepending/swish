import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, api } from "./helpers.mjs";

// skills/find-a-time: one self-contained skill for any agent, read straight from GitHub by skill directories.
const skill = readFileSync(new URL("../skills/find-a-time/SKILL.md", import.meta.url), "utf8");
const front = Object.fromEntries(skill.match(/^---\n([\s\S]*?)\n---\n/)[1].split("\n").filter((l) => /^\w/.test(l)).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
const SITE = JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")).websiteUrl;
const calls = [...skill.matchAll(/curl -sS (\S+) \\\n([\s\S]*?)-d '(\{.*?\})'\n/g)].map(([, url, opts, body]) => ({ url: new URL(url), opts, body: JSON.parse(body) }));

test("find-a-time follows the Agent Skills format and depends on nothing but HTTP", () => {
  assert.equal(front.name, "find-a-time", "same as its folder");
  assert.ok(front.description.length <= 1024 && !/[<>]/.test(front.description));
  assert.ok(!/: /.test(front.description), "a colon and space would break the YAML");
  assert.ok(front.compatibility.length <= 500);
  for (const word of ["friends", "poll", "no app, account or sign-up", "#organizer="]) assert.ok(front.description.includes(word), word);
  assert.ok(skill.split("\n").length < 500);
  assert.doesNotMatch(skill, /mcp__|\bMCP\b|plugin/i, "it must work without our plugin or MCP server");
  assert.ok(!skill.includes("\u2014"), "no em-dashes");
  assert.equal(calls.length, 3, "make, check, confirm");
  for (const c of calls) {
    assert.equal(c.url.origin, SITE);
    assert.match(c.opts, /-A "find-a-time-skill\/1\.0"/, "so stats can tell links made with it");
  }
});

test("find-a-time's browser fallback opens the link maker with the plan filled in", async () => {
  const url = new URL(skill.match(/`(https:\/\/\S+\/pick\?\S+)`/)[1]);
  assert.equal(url.origin, SITE);
  const page = await (await fetch(BASE + url.pathname + url.search, { headers: { accept: "text/html" } })).text();
  assert.ok(page.includes('value="Board games"') && page.includes('"ref":"embed-find-a-time-skill"'));
});

test("find-a-time's requests work exactly as written, from the link to the message for the group", async (t) => {
  // POST /api/group-links arrives with "Group links before sign-in"; until then the skill uses its browser fallback.
  if ((await api("POST", "/api/group-links", { body: {} })).status === 401) return t.skip("this server has no /api/group-links yet");
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const [make, check, confirm] = calls;
  const body = { ...make.body, times: make.body.times.map((x, i) => day(5 + i) + x.slice(10)), friends: ["Priya", "Sam"], where: "Maya's place" };
  const made = await api("POST", make.url.pathname, { body });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  assert.ok(made.data.share_text && made.data.organizer_link);
  const token = made.data.organizer_link.match(/\/g\/([0-9a-f]{32})/)[1];
  assert.equal((await api("POST", `/api/g/${token}/answer`, { body: { name: "Priya", available: [1] } })).status, 201);
  const link = { organizer_link: made.data.organizer_link };
  const seen = (await api("POST", check.url.pathname, { body: { ...check.body, ...link } })).data;
  assert.deepEqual([seen.times[1].slot, seen.times[1].count, seen.waiting_for], [1, 1, ["Sam"]]);
  const done = await api("POST", confirm.url.pathname, { body: { ...confirm.body, ...link } });
  assert.equal(done.status, 200);
  assert.match(done.data.announce_text, /is on: /);
  const cancel = skill.match(/`(\/api\/group-links\/cancel)`/)[1];
  assert.equal((await api("POST", cancel, { body: link })).data.status, "cancelled");
});
