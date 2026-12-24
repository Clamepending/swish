import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BASE, api } from "./helpers.mjs";

// docs/bots.md is one file with three readers: people at /bots, assistants at /bots.md and Context7 in the repository. These
// tests run the code exactly as it's printed there. Only the two libraries and the address are swapped for stand-ins.
const doc = readFileSync(new URL("../docs/bots.md", import.meta.url), "utf8"), LIVE = "https://swish.vibe-research.net";
const code = (heading, lang) => doc.split(`\n## ${heading}`)[1].match(new RegExp("```" + lang + "\\n([\\s\\S]*?)```"))[1];
const page = async (path, accept = "text/html") => { const r = await fetch(BASE + path, { headers: { accept } }); return { status: r.status, type: r.headers.get("content-type"), body: await r.text() }; };
let n = 0;
const ip = () => `10.96.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const from = (client) => ({ "x-swish-client": client });
const plan = async (link) => (await api("GET", `/api/g/${link.split("/g/")[1].slice(0, 32)}`, { ip: ip() })).data;

// Runs an example: "import { a, b } from 'lib'" becomes the stand-in, and fetch goes to the test server.
async function run(source, lib, env) {
  const names = source.match(/^import \{([^}]+)\} from "[^"]+";$/m)[1], address = ip(), sent = [];
  const body = source.replace(/^import .*$/m, "");
  const go = (url, o) => { assert.ok(url.startsWith(LIVE + "/")); sent.push(o); return fetch(url.replace(LIVE, BASE), { ...o, headers: { ...o.headers, "cf-connecting-ip": address } }); };
  new Function(names, "fetch", "process", body)(...names.split(",").map((x) => { assert.ok(lib[x.trim()], x); return lib[x.trim()]; }), go, { env });
  return sent;
}

test("the discord.js example: one command, a poll with times for every reader, and the private link only for the person who asked", async () => {
  const handlers = {}, commands = [], login = [], options = [];
  class Client { constructor(o) { options.push(o); this.user = { id: "1234567890123456789" }; } once(e, f) { handlers[e] = f; } on(e, f) { handlers[e] = f; } login(t) { login.push(t); } }
  const option = () => { const o = {}; for (const k of ["setName", "setDescription", "setRequired", "setMaxLength"]) o[k] = (v) => { o[k.slice(3).toLowerCase()] = v; return o; }; return o; };
  class SlashCommandBuilder { options = []; setName(v) { this.name = v; return this; } setDescription(v) { this.description = v; return this; } addStringOption(f) { this.options.push(f(option())); return this; } }
  const sent = await run(code("Discord bot (discord.js)", "js"), { Client, SlashCommandBuilder, Events: { ClientReady: "ready", InteractionCreate: "interaction" }, GatewayIntentBits: { Guilds: 1 }, MessageFlags: { Ephemeral: 64 } }, { DISCORD_TOKEN: "tok" });
  assert.deepEqual(login, ["tok"]);
  assert.deepEqual(options[0].allowedMentions, { parse: [] }, "a plan called @everyone pings nobody");
  await handlers.ready({ application: { commands: { create: (c) => commands.push(c) } } });
  assert.deepEqual([commands[0].name, commands[0].options.map((o) => [o.name, o.required])], ["when", [["what", true], ["times", true]]]);
  const use = async (o, name = "Maya 🎲") => {
    const said = [];
    await handlers.interaction({ isChatInputCommand: () => true, commandName: "when", user: { displayName: name }, options: { getString: (k) => o[k] }, deferReply: async () => said.push("..."), editReply: async (m) => said.push(m), followUp: async (m) => said.push(m) });
    return said;
  };
  const [wait, post, mine] = await use({ what: "Board games", times: "fri 7pm, sat 2pm" });
  assert.equal(wait, "...");
  const g = await plan(post.match(/http\S+\/g\/\S+/)[0]);
  assert.equal(post, `**Board games**: which times can you make?\n${g.slots.map((s) => `<t:${Date.parse(s.start) / 1000}:F>`).join("\n")}\n${post.split("\n").at(-1)}`);
  assert.match(g.slots[0].local, /^Fri, .* 7:00 PM.* E[SD]T$/);
  assert.equal(g.organizer.name, "Maya");
  assert.equal(mine.flags, 64);
  assert.match(mine.content, /<http\S+#organizer=[0-9a-f]{32}>/);
  assert.ok(!post.includes("#organizer="));
  assert.equal(sent[0].headers["x-swish-client"], "bot-discord-1234567890123456789");
  assert.deepEqual((await use({ what: "Board games", times: "fri 7" })).slice(1), ['"fri 7": add am or pm (or use 24-hour time like 19:00).']);
});

test("the grammY example: a poll in the group, the private link in private, and help when that can't be sent", async () => {
  const handlers = {}, tokens = []; let started = 0;
  class Bot { constructor(t) { tokens.push(t); } command(c, f) { handlers[c] = f; } catch(f) { handlers.catch = f; } start() { started++; } }
  const sent = await run(code("Telegram bot (grammY)", "js"), { Bot }, { BOT_TOKEN: "tok" });
  assert.deepEqual([tokens, started, typeof handlers.catch], [["tok"], 1, "function"]);
  const use = async (match, blocked = false) => {
    const said = [], dm = [];
    await handlers.when({ match, from: { id: 7, first_name: "Jo" }, me: { username: "raid_bot" }, reply: async (t) => said.push(t), api: { sendMessage: async (to, t) => { if (blocked) throw new Error("403"); dm.push([to, t]); } } });
    return { said, dm };
  };
  const { said, dm } = await use("Raid night: fri 7:30pm, sat 2pm");
  assert.match(said[0], /^Raid night: pick the times that work for you .* Jo is picking a time: http\S+\/g\/[0-9a-f]{32}$/);
  assert.match((await plan(said[0].match(/http\S+/)[0])).slots[0].local, /^Fri, .* 7:30 PM/);
  assert.equal(dm[0][0], 7);
  assert.match(dm[0][1], /#organizer=/);
  assert.equal(sent[0].headers["x-swish-client"], "bot-telegram-raid_bot");
  assert.deepEqual((await use("Raid night")).said, ["Try: /when Board games: fri 7pm, sat 2pm"]);
  assert.match((await use("Raid night: someday")).said[0], /couldn't read "someday"/);
  const stuck = await use("Raid night: fri 7pm", true);
  assert.equal(stuck.said.length, 1, "no poll in the group that nobody could settle");
  assert.match(stuck.said[0], /t\.me\/raid_bot and press Start/);
});

test("the shell script: the message on stdout, the private link on stderr, and a failure that says why", async () => {
  const dir = mkdtempSync(join(tmpdir(), "swish-when-")), file = join(dir, "when.sh");
  try {
    writeFileSync(file, code("Shell script (curl)", "sh").replaceAll(LIVE, BASE).replace('-H "x-swish-client', `-H "cf-connecting-ip: ${ip()}" -H "x-swish-client`), { mode: 0o755 });
    const sh = (...args) => new Promise((done) => execFile(file, args, (err, out, errs) => done({ status: err?.code ?? 0, out, errs })));
    const ok = await sh("Maya", 'Board "games" $HOME', "fri 7pm, sat 2pm", "America/New_York");
    assert.equal(ok.status, 0, ok.errs);
    assert.match(ok.out, /^Board "games" \$HOME: pick the times .* Maya is picking a time: http\S+\n$/);
    assert.match(ok.errs, /^Your private link: http\S+#organizer=[0-9a-f]{32}\n$/);
    const bad = await sh("Maya", "Tea", "whenever", "America/New_York");
    assert.deepEqual([bad.status, bad.out], [1, ""]);
    assert.match(bad.errs, /couldn't read "whenever"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("times can be typed as people type them; lists of ISO times work as before", async () => {
  const make = (body, client = "bot-test") => api("POST", "/api/group-links", { ip: ip(), headers: from(client), body: { name: "Maya", what: "Tea", ...body } });
  const typed = await make({ times: "fri 7pm, sat 2pm", timezone: "Asia/Tokyo" });
  assert.equal(typed.status, 201, JSON.stringify(typed.data));
  assert.deepEqual(typed.data.times.map((t) => [t.slot, new Date(t.start).toISOString() === t.start]), [[0, true], [1, true]]);
  const again = await make({ times: typed.data.times.map((t) => t.start), timezone: "Asia/Tokyo" });
  assert.deepEqual(again.data.times, typed.data.times);
  const seen = await api("POST", "/api/group-links/check", { ip: ip(), body: { organizer_link: typed.data.organizer_link } });
  assert.deepEqual(seen.data.times.map((t) => t.start), typed.data.times.map((t) => t.start));
  for (const [body, re] of [[{ times: "fri 7pm" }, /"timezone" is required/], [{ times: "", timezone: "UTC" }, /Add some times/], [{ times: "x".repeat(5000), timezone: "UTC" }, /couldn't read/], [{ times: "fri 7pm", timezone: "Mars/Base" }, /not a known/]]) {
    const r = await make(body);
    assert.equal(r.status, 400);
    assert.match(r.data.error, re);
  }
});

test("a bot's poll says who's asking, not that an AI agent is; other clients are as before", async () => {
  const make = (client, name = "Maya") => api("POST", "/api/group-links", { ip: ip(), headers: from(client), body: { name, what: "Tea", times: "fri 7pm", timezone: "UTC" } });
  const bot = await make("bot-mine"), agent = await make("my-assistant");
  assert.match(bot.data.share_text, /Maya is picking a time/);
  assert.equal((await plan(bot.data.group_link)).organizer.uses_agent, false);
  assert.match(agent.data.share_text, /Maya's AI agent is organizing it/);
  assert.equal((await make("bot-mine", "🔥xX_Kai_Xx🔥")).data.organizer, "xX Kai Xx");
  assert.equal((await make("bot-mine", "🔥")).data.organizer, "Someone");
  assert.equal((await make("my-assistant", "🔥Kai")).status, 400);
});

test("a web page on another site can name itself too", async () => {
  const r = await fetch(BASE + "/api/group-links", { method: "OPTIONS", headers: { origin: "https://x.example", "access-control-request-method": "POST", "access-control-request-headers": "content-type,x-swish-client" } });
  assert.ok(r.headers.get("access-control-allow-headers").split(/,\s*/).includes("x-swish-client"));
});

test("/bots shows the same document, and everything that should point at it does", async () => {
  const p = await page("/bots"), raw = await page("/bots.md", "*/*");
  assert.equal(p.status, 200);
  assert.match(raw.type, /^text\/markdown/);
  assert.equal(raw.body, doc);
  assert.match(p.body, /<h1>Add a scheduling poll to your bot<\/h1>/);
  assert.match(p.body, /<link rel="canonical" href="[^"]+\/bots">/);
  const text = (h) => h.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const blocks = [...p.body.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)].map((m) => text(m[1]));
  assert.deepEqual(blocks, [...doc.matchAll(/```\w*\n([\s\S]*?)\n```/g)].map((m) => m[1]), "every example, character for character");
  assert.ok(!/```|\*\*|\]\(/.test(p.body.replace(/<pre>[\s\S]*?<\/pre>|<script[\s\S]*?<\/script>/g, "")), "no markdown left over");
  const map = (await page("/sitemap.xml")).body;
  for (const u of ["/bots</loc>", "/bots.md</loc>"]) assert.ok(map.includes(u), u);
  assert.ok((await page("/llms.txt", "*/*")).body.includes("/bots.md"));
  for (const u of ["/connect", "/discord-time-poll"]) assert.ok((await page(u)).body.replace(/<footer>[\s\S]*/, "").includes('href="/bots"'), u);
  assert.ok(!doc.includes("\u2014"));
});

test("the privacy page says a bot's own name is kept with the polls it makes", async () => {
  assert.match((await page("/privacy")).body.replace(/\s+/g, " "), /the terminal command, or someone's bot, which gives its own name\): .*which of them made it/);
});

test("context7.json is within Context7's rules, and what it points at exists", () => {
  const c = JSON.parse(readFileSync(new URL("../context7.json", import.meta.url), "utf8"));
  assert.ok(c.projectTitle.length <= 100 && c.description.length >= 10 && c.description.length <= 500);
  assert.ok(c.rules.length <= 50 && c.rules.every((r) => r.length <= 255));
  assert.ok(c.folders.includes("docs") && !c.excludeFiles.includes("bots.md"));
  for (const f of c.excludeFiles) assert.ok(readFileSync(new URL(`../docs/${f}`, import.meta.url)));
  assert.ok(!JSON.stringify(c).includes("\u2014"));
});
