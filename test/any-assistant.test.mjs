import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";

// /tonight and /fair for people who ask an AI assistant: two MCP tools and two API calls that need no account and no browser.
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.96.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const post = (path, body, opts = {}) => api("POST", path, { ip: ip(), body, ...opts });
const tool = async (name, args, opts = {}) => (await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, opts)).data.result;
const html = async (path) => (await fetch(BASE + path, { headers: { accept: "text/html" } })).text();
const NY = "America/New_York", LA = "America/Los_Angeles", LONDON = "Europe/London", TOKYO = "Asia/Tokyo";
const GROUP = [{ name: "Maya", timezone: LA }, { name: "Sam", timezone: LONDON }, { name: "Jo", timezone: TOKYO }];

test("find_fairest_time: with no account, the time, who has it worst, and a link the group can use", async () => {
  const r = await tool("find_fairest_time", { people: GROUP });
  assert.equal(r.isError, false, JSON.stringify(r));
  const d = r.structuredContent;
  assert.ok(Date.parse(d.start) > Date.now());
  assert.deepEqual(d.people.map((p) => p.name).sort(), ["Jo", "Maya", "Sam"]);
  for (const p of d.people) assert.deepEqual([Object.keys(p).sort(), /^\d{1,2}(:\d\d)? [AP]M$/.test(p.local)], [["day", "local", "name"], true], JSON.stringify(p));
  assert.ok(d.worst?.name && d.next?.name && d.worst.name !== d.next.name, "somebody is up between 11 PM and 8 AM, whatever the time");
  assert.ok(d.share_text.includes(d.link) && d.share_text.includes(`${d.worst.name} has it worst`));
  assert.ok(d.next_step && !/America\/|Europe\/|Asia\//.test(JSON.stringify(d)), "times, never zones");
  assert.ok((await html(new URL(d.link).pathname)).includes(`${d.worst.name} has it worst`), "the preview in the chat says it too");

  assert.ok((await html(new URL(d.link).pathname)).includes("Already on the list? Type the same name."));
  // Everyone is on the list already. Whoever opens it takes over their own name, and can then mark a turn.
  const path = "/api" + new URL(d.link).pathname, sam = me();
  assert.deepEqual((await post(path, { me: sam })).data.people.map((p) => [p.mine, p.can_remove]), [[false, false], [false, false], [false, false]]);
  const joined = await post(path, { me: sam, action: "join", name: "sam", timezone: LONDON });
  assert.deepEqual([joined.status, joined.data.people.length], [200, 3]);
  assert.equal((await post(path, { me: sam, action: "turn", id: joined.data.worst.id })).status, 200);
});

test("find_fairest_time: nobody is named when the time is fine for all, and mistakes are explained before a link is made", async () => {
  const fine = (await tool("find_fairest_time", { people: [GROUP[0], { name: "Al", timezone: LONDON }] })).structuredContent;
  assert.deepEqual([fine.worst, fine.next], [null, null]);
  const many = Array.from({ length: 21 }, (_, i) => ({ name: `P${i}`, timezone: NY }));
  for (const [people, why] of [[[GROUP[0]], /2 to 20/], [many, /2 to 20/], ["Maya", /2 to 20/], [[GROUP[0], null], /people\[1\]/], [[GROUP[0], { name: "maya", timezone: TOKYO }], /last initial/], [[GROUP[0], { name: "Jo", timezone: "Tokyo time" }], /Jo.*time zone/s],
    [[GROUP[0], { name: "Jo" }], /timezone/], [[GROUP[0], { name: "http://x.co", timezone: TOKYO }], /name/]]) {
    const r = await tool("find_fairest_time", { people });
    assert.equal(r.isError, true, JSON.stringify(people).slice(0, 80));
    assert.match(r.structuredContent?.error ?? r.content[0].text, why);
  }
  assert.equal((await post("/api/fair", { me: me(), people: GROUP })).status, 400, "a browser adds people one at a time");
});

test("ask_tonight: a message for the group, and a private link that shows the person who asked who's in", async () => {
  const r = await tool("ask_tonight", { name: "Maya", what: "drinks tonight?", timezone: NY });
  assert.equal(r.isError, false, JSON.stringify(r));
  const d = r.structuredContent, [plain, code] = d.your_link.split("#me=");
  assert.equal(plain, d.link);
  assert.match(code, /^[0-9a-f]{32}$/);
  assert.ok(d.share_text.startsWith("Anyone up for drinks tonight?") && d.share_text.endsWith(d.link) && !d.share_text.includes("#"));
  assert.match(d.next_step, /private/);
  assert.ok(Date.parse(d.expires_at) > Date.now());
  const path = "/api" + new URL(d.link).pathname;
  await post(path, { me: me(), in: true, name: "Sam" });
  const mine = (await post(path, { me: code })).data;
  assert.deepEqual([mine.me.asker, mine.others], [true, ["Sam"]]);
  assert.equal((await post(path, { me: me() })).data.me, null, "without the code it's just the question");
  assert.equal((await tool("ask_tonight", { name: "Maya", timezone: NY })).structuredContent.share_text.startsWith("Anyone up for something tonight?"), true);
  for (const bad of [{ name: "Maya" }, { timezone: NY }, { name: "Maya", timezone: NY, what: "see evil.example.com" }]) assert.equal((await tool("ask_tonight", bad)).isError, true, JSON.stringify(bad));
});

test("the private /tonight link is remembered on that browser, for that link only, and leaves the address bar", async () => {
  const d = (await tool("ask_tonight", { name: "Maya", timezone: NY })).structuredContent, token = d.link.split("/").pop();
  const script = (await html(`/tonight/${token}`)).match(/<script>\n\(\(\) => \{\nconst T[\s\S]*?async function call/)[0].replace("<script>\n(() => {\n", "").replace(/\$\("t-name"\)[^\n]*\n/, "").replace("async function call", "");
  const open = (hash, store) => new Function("localStorage", "location", "history", "document", "crypto", `${script}; return { me, known };`)(
    { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, { hash, pathname: `/tonight/${token}` }, { replaceState: (_a, _b, to) => { store.to = to; } }, {}, globalThis.crypto);
  const code = d.your_link.split("#me=")[1], store = {};
  assert.deepEqual(open("#me=" + code, store), { me: code, known: true });
  assert.equal(store.to, `/tonight/${token}`);
  assert.deepEqual(open("", store), { me: code, known: true }, "and again without the code");
  assert.notEqual(store.swish_tonight, code, "other links get this browser's own code");
  const other = open("#me=nonsense", {});
  assert.ok(other.known === false && /^[0-9a-f]{32}$/.test(other.me));
});

test("assistants share addresses: more links per address than a browser gets, but still a limit", async () => {
  for (const [path, body, browser] of [["/api/tonight", { name: "Maya", timezone: NY }, { me: me(), name: "Maya", timezone: NY }], ["/api/fair", { people: GROUP }, { me: me(), name: "Maya", timezone: NY }]]) {
    const at = ip(), got = [];
    for (let i = 0; i < 31; i++) got.push((await post(path, body, { ip: at })).status);
    assert.deepEqual([got.slice(0, 30).every((s) => s === 201), got[30]], [true, 429], path);
    assert.equal((await post(path, browser, { ip: at })).status, 201, "people in a browser there aren't locked out");
  }
});

test("stats say how many links came from assistants", () => countingAlone(async () => {
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;
  const s = { base: STATS_BASE }, before = await stats();
  await tool("ask_tonight", { name: "Maya", timezone: NY }, s);
  await tool("find_fairest_time", { people: GROUP }, s);
  await post("/api/tonight", { me: me(), name: "Maya", timezone: NY }, s);
  await post("/api/fair", { me: me(), name: "Maya", timezone: NY }, s);
  const after = await stats(), up = (k, f) => after[k][f] - before[k][f];
  assert.deepEqual([up("tonight", "made"), up("tonight", "by_assistant"), up("fair", "made"), up("fair", "by_assistant"), up("fair", "three")], [2, 1, 2, 1, 0], "three counts people who came, not names typed in");
}));

test("every place an assistant looks says these exist: tools, guide, API description", async () => {
  const list = (await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" })).data.result.tools, by = Object.fromEntries(list.map((t) => [t.name, t]));
  assert.match(by.find_fairest_time.description, /time zones/);
  assert.match(by.ask_tonight.description, /tonight/);
  assert.match(by.make_group_link.description, /group poll/);
  for (const name of ["ask_tonight", "find_fairest_time"]) assert.deepEqual([by[name].annotations.readOnlyHint, by[name].annotations.destructiveHint, by[name].annotations.openWorldHint, by[name].securitySchemes[0].type], [false, false, true, "noauth"], name);
  const guide = (await api("GET", "/skill.md")).data, start = guide.slice(0, guide.indexOf("## What to do first"));
  for (const word of ["ask_tonight", "/api/tonight", "find_fairest_time", "/api/fair", "your_link"]) assert.ok(start.includes(word), word);
  const paths = (await api("GET", "/openapi.json")).data.paths;
  for (const p of ["/api/tonight", "/api/fair"]) assert.deepEqual(paths[p].post.security, [], p);
  assert.ok(![guide, JSON.stringify(list)].some((t) => t.includes("\u2014")));
});

// skills/fairest-time: read straight from GitHub by skill directories, and installed with one command.
test("the fairest-time skill: valid, searchable by what people type, and its request works as written", async () => {
  const skill = readFileSync(new URL("../skills/fairest-time/SKILL.md", import.meta.url), "utf8");
  const front = Object.fromEntries(skill.match(/^---\n([\s\S]*?)\n---\n/)[1].split("\n").filter((l) => /^\w/.test(l)).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
  assert.equal(front.name, "fairest-time", "same as its folder");
  assert.ok(front.description.length <= 1024 && !/[<>]|: /.test(front.description), "a colon and space would break the YAML");
  for (const word of ["time zones", "meeting", "call", "friends"]) assert.ok(front.description.includes(word), word);
  assert.ok(!skill.includes("\u2014") && !/mcp__|\bMCP\b/.test(skill));
  const [, url, opts, body] = skill.match(/curl -sS (\S+) \\\n([\s\S]*?)-d '(\{.*?\})'\n/);
  assert.equal(new URL(url).origin, JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")).websiteUrl);
  assert.match(opts, /-A "fairest-time-skill\/1\.0"/);
  const made = await post(new URL(url).pathname, JSON.parse(body));
  assert.equal(made.status, 201, JSON.stringify(made.data));
  for (const field of ["start", "people", "worst", "next", "share_text"]) assert.ok(field in made.data && skill.includes("`" + field + "`"), field);
});

test("the privacy page says what's kept about links an assistant made", async () => {
  const text = (await html("/privacy")).replace(/\s+/g, " ");
  for (const s of ["Three counts stay: how many links were made that day, how many of those by an AI assistant, and how many got a second person", "Four counts stay: links made that day, how many of those by an AI assistant,", "If an AI assistant made the link, nobody has that say", "which of them made it, and whether the answers were looked at again from the chat."]) assert.ok(text.includes(s), s);
});
