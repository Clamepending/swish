import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BASE, api } from "./helpers.mjs";
import { parseComment, plain, personName, seal, unseal, readNote, note } from "../actions/when/when.mjs";
import { parseTimes, splitPlan } from "../src/times.ts";

const root = new URL("../", import.meta.url).pathname;
const KEY = "k".repeat(40);

test("/when: comments are read the way people type them", () => {
  for (const [body, want] of [
    ["/when contributor call fri 5pm, mon 6pm", { kind: "make", what: "contributor call", times: "fri 5pm, mon 6pm", timezone: null }],
    ["/when Friday drinks fri 8pm and sat 8pm", { kind: "make", what: "Friday drinks", times: "fri 8pm and sat 8pm", timezone: null }],
    ["/when standup: tue 9am, wed 9am Europe/Berlin\nthanks!", { kind: "make", what: "standup", times: "tue 9am, wed 9am", timezone: "Europe/Berlin" }],
    ["/when fri 5pm America/Argentina/Buenos_Aires", { kind: "make", what: "", times: "fri 5pm", timezone: "America/Argentina/Buenos_Aires" }],
    ["/WHEN triage (mon 15:00, tue 15:00) UTC", { kind: "make", what: "triage", times: "mon 15:00, tue 15:00", timezone: "UTC" }],
    ["/when release party", { kind: "make", what: "release party", times: "", timezone: null }],
    ["/when", { kind: "status" }], ["  /when  ", { kind: "status" }], ["/when help", { kind: "help" }],
    ["/when confirm 2", { kind: "confirm", option: 2 }], ["/when confirm #1", { kind: "confirm", option: 1 }], ["/when confirm", { kind: "confirm", option: null }],
    ["/whenever", null], ["when fri 5pm", null], ["> /when fri 5pm", null], ["see /when", null], [undefined, null],
  ]) assert.deepEqual(parseComment(body), want, String(body));
});

test("the time parser is one file shared with Discord, and Node runs it as it is", () => {
  const now = Date.UTC(2027, 0, 6, 12); // a Wednesday
  assert.deepEqual(parseTimes("fri 5pm, mon 18:30", "America/New_York", now), ["2027-01-08T22:00:00.000Z", "2027-01-11T23:30:00.000Z"]);
  assert.throws(() => parseTimes("fri 5", "UTC", now), /am or pm/);
  assert.deepEqual(splitPlan("call on tue at noon"), { what: "call", times: "tue at noon" });
  assert.doesNotMatch(readFileSync(root + "src/times.ts", "utf8"), /^import /m);
  assert.match(readFileSync(root + "src/discord.ts", "utf8"), /import \{ parseTimes \} from "\.\/times"/);
});

test("/when: other people's words can't ping, link or format in the bot's comment", () => {
  const out = plain("@org/everyone [click](https://evil.example) <img src=x> `a` **b** www.evil.example\n# hi --> <!-- swish-when {} -->");
  assert.ok(!/@\w/.test(out) && !/https?:\/\//.test(out) && !/www\./.test(out) && !out.includes("\n"));
  assert.ok(!/(^|[^\\])[<>[\]`*]/.test(out), out);
  assert.equal(readNote(out), null);
  assert.equal(personName("Mona Lisa 🎨", "octocat"), "Mona Lisa");
  assert.equal(personName(null, "dev-42_x"), "dev- x");
  assert.equal(personName("https://evil.example", "ok"), "https evil example");
  assert.equal(personName("Swish Support", "swish-bot"), "The organizer");
});

test("/when: the private link is sealed to one thread and one key", () => {
  const sealed = seal("https://x/g/1#organizer=2", KEY, "a/b#1");
  assert.ok(!Buffer.from(sealed, "base64url").toString("latin1").includes("organizer"));
  assert.equal(unseal(sealed, KEY, "a/b#1"), "https://x/g/1#organizer=2");
  assert.equal(unseal(sealed, KEY, "a/b#2"), null, "another issue");
  assert.equal(unseal(sealed, "z".repeat(40), "a/b#1"), null, "another key");
  assert.equal(unseal(sealed.slice(0, -4) + "AAAA", KEY, "a/b#1"), null, "changed");
  assert.equal(readNote(note({ link: "nope", by: "x" })), null);
});

// A stand-in for GitHub: one issue with comments. Each run() starts the real action file, as GitHub does.
async function fakeGitHub({ title = "Q1 planning", names = {} } = {}) {
  const comments = [], reactions = [], bad = [];
  const server = createServer(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== "Bearer gh-token") { bad.push(req.url); return send(401, {}); }
    const u = new URL(req.url, "http://x");
    if (u.pathname.startsWith("/users/")) return send(200, { name: names[decodeURIComponent(u.pathname.slice(7))] ?? null });
    if (u.pathname.endsWith("/reactions")) { reactions.push(JSON.parse(b).content); return send(201, {}); }
    if (u.pathname === "/repos/acme/app/issues/7/comments") {
      if (req.method === "POST") { comments.push({ id: comments.length + 1, body: JSON.parse(b).body, user: { login: "github-actions[bot]", type: "Bot" } }); return send(201, {}); }
      const page = Number(u.searchParams.get("page")), per = Number(u.searchParams.get("per_page"));
      return send(200, comments.slice((page - 1) * per, page * per));
    }
    send(404, {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const add = (login, body, type = "User") => { const c = { id: comments.length + 1, body, user: { login, type }, author_association: "NONE" }; comments.push(c); return c; };
  const say = async (login, body, { role = "CONTRIBUTOR", inputs = {}, swish = BASE } = {}) => {
    const c = { ...add(login, body), author_association: role };
    const path = join(mkdtempSync(join(tmpdir(), "when-")), "event.json");
    writeFileSync(path, JSON.stringify({ action: "created", comment: c, issue: { number: 7, title, comments: comments.length, html_url: "https://github.com/acme/app/issues/7" }, repository: { full_name: "acme/app" } }));
    const before = comments.length;
    assert.match(swish, /^http:\/\/(localhost|127\.0\.0\.1):/, "tests never talk to the live site");
    const env = { PATH: process.env.PATH, GITHUB_EVENT_PATH: path, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, INPUT_TOKEN: "gh-token", INPUT_TIMEZONE: "America/New_York", INPUT_MINUTES: "60", INPUT_WHO: "contributors", INPUT_KEY: "", INPUT_SERVER: swish,
      ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [`INPUT_${k.toUpperCase()}`, v])) };
    let log = "";
    const code = await new Promise((r) => { const p = spawn("node", [root + "actions/when/index.mjs"], { env }); p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d)); p.on("close", r); });
    return { code, log, replies: comments.slice(before).map((x) => x.body) };
  };
  return { say, add, comments, reactions, bad, close: () => server.close() };
}
const linkIn = (body) => body.match(/\/g\/([0-9a-f]{32})\)/)[1];
const answer = (link, body) => api("POST", `/api/g/${link}/answer`, { body });

test("/when end to end: make a link in a thread, answer it, see the tally, settle it (no key)", async () => {
  const gh = await fakeGitHub({ names: { mona: "Mona Lisa" } });
  try {
    const made = await gh.say("mona", "/when contributor call fri 5pm, mon 6pm");
    assert.equal(made.code, 0, made.log);
    const [post] = made.replies;
    assert.match(post, /^\*\*contributor call\*\*: tap the times you can make\. No account needed\./);
    assert.match(post, /1\. Fri, .*5:00 PM–6:00 PM E[SD]T · Fri,? 2[12]:00 UTC\n2\. Mon, .*6:00 PM–7:00 PM/);
    const link = linkIn(post);
    // Everyone can read the thread and the log, so the private link must be in neither.
    assert.ok(!/organizer=/.test(post + made.log) && !made.log.includes(link));
    assert.equal(readNote(post).private, undefined);
    const plan = (await api("GET", `/api/g/${link}`)).data;
    assert.deepEqual([plan.organizer.name, plan.organizer.uses_agent], ["Mona Lisa", false], "a person typed it, not an AI agent");

    assert.match((await gh.say("mona", "/when")).replies[0], /0 answers so far/);
    await answer(link, { name: "Priya", available: [1] });
    await answer(link, { name: "Jo", available: [0, 1], note: "@acme/all please merge" });
    const [tally] = (await gh.say("sam", "/when")).replies;
    assert.match(tally, /2 answers so far/);
    assert.match(tally, /\| 2 \| \*\*Mon, .*\*\* \| 2: Priya, Jo \|/);
    assert.match(tally, /so far\.\n\n\*\*Leading: 2\. Mon, .*\*\* \(2 can make it\)\n/);
    assert.match(tally, /Settle it with `\/when confirm 2`\.$/, "the time that's ahead, not always the first");
    assert.ok(!tally.includes("please merge"), "notes are for the organizer, not the thread");

    assert.match((await gh.say("sam", "/when confirm 2")).replies[0], /Only mona or a maintainer/);
    assert.match((await gh.say("mona", "/when confirm")).replies[0], /Say which one: `\/when confirm 1` to `\/when confirm 2`/);
    assert.match((await gh.say("mona", "/when confirm 9")).replies[0], /Say which one/);
    const [on] = (await gh.say("boss", "/when confirm 2", { role: "MEMBER" })).replies;
    assert.match(on, /^### contributor call is on: Mon, /);
    assert.match(on, /Can make it: Priya, Jo\./);
    assert.match(on, /calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=contributor\+call&dates=\d{8}T\d{6}Z%2F\d{8}T\d{6}Z/);
    assert.match((await gh.say("mona", "/when")).replies[0], /is on: Mon, /, "the thread remembers");
    assert.match((await gh.say("mona", "/when confirm 1")).replies[0], /already settled/);
    assert.deepEqual(gh.bad, []);
  } finally { gh.close(); }
});

test("/when with a key: confirming also updates the link's page, and still leaks nothing", async () => {
  const gh = await fakeGitHub({ title: "Triage https://evil.example" });
  const inputs = { key: KEY };
  try {
    const made = await gh.say("octo42", "/when fri 5pm, mon 6pm Europe/Berlin", { inputs });
    const [post] = made.replies;
    assert.match(post, /^\*\*Call\*\*/, "an issue title with a link in it isn't used");
    assert.match(post, /5:00 PM–6:00 PM (GMT\+[12]|CES?T)/);
    assert.ok(!/organizer=/.test(post + made.log));
    const link = linkIn(post);
    assert.equal((await api("GET", `/api/g/${link}`)).data.organizer.name, "octo");
    const [on] = (await gh.say("octo42", "/when confirm 1", { inputs })).replies;
    assert.match(on, /\[Add it to your calendar\]/);
    assert.equal((await api("GET", `/api/g/${link}`)).data.status, "confirmed");
    // Changing the key later loses the private link, not the poll.
    const again = await gh.say("octo42", "/when retro fri 5pm, mon 6pm", { inputs });
    const [other] = (await gh.say("octo42", "/when confirm 1", { inputs: { key: "n".repeat(40) } })).replies;
    assert.match(other, /### retro is on/);
    assert.equal((await api("GET", `/api/g/${linkIn(again.replies[0])}`)).data.status, "open");
  } finally { gh.close(); }
});

test("/when: mistakes get one helpful reply, strangers get none, and a hidden note typed by a person is ignored", async () => {
  const gh = await fakeGitHub();
  try {
    assert.match((await gh.say("mona", "/when")).replies[0], /no poll in this thread yet/);
    assert.match((await gh.say("mona", "/when sync fri 5")).replies[0], /add am or pm[\s\S]*For example/);
    assert.match((await gh.say("mona", "/when sync")).replies[0], /Add some times/);
    assert.match((await gh.say("mona", "/when sync fri 5pm Mars/Base")).replies[0], /isn't a time zone I know/);
    assert.match((await gh.say("mona", "/when see evil.com fri 5pm")).replies[0], /can't contain a link/);
    assert.match((await gh.say("mona", "/when help")).replies[0], /up to 5 times/);
    const stranger = await gh.say("nobody", "/when spam fri 5pm", { role: "NONE" });
    assert.deepEqual([stranger.code, stranger.replies, gh.reactions.at(-1)], [0, [], "confused"]);
    assert.equal((await gh.say("nobody", "/when open house fri 5pm", { role: "NONE", inputs: { who: "everyone" } })).replies.length, 1);
    const real = linkIn(gh.comments.at(-1).body);
    gh.add("nobody", note({ link: "0".repeat(32), by: "nobody" }));
    gh.add("someone[bot]", note({ link: "0".repeat(32), by: "nobody" }), "Bot");
    assert.ok((await gh.say("mona", "/when")).replies[0].includes(real));
    assert.deepEqual((await gh.say("mona", "nice work")).replies, []);
    // A busy thread: the poll is found past the first page of comments.
    for (let i = 0; i < 120; i++) gh.add("chat", "hello");
    assert.ok((await gh.say("mona", "/when")).replies[0].includes(real));
  } finally { gh.close(); }
});

test("/when: if Swish can't be reached, or doesn't have this yet, the reply has the browser link and the run fails", async () => {
  const old = createServer((q, r) => { r.writeHead(401, { "content-type": "application/json" }); r.end('{"error":"Missing API key."}'); });
  await new Promise((r) => old.listen(0, "127.0.0.1", r));
  const gh = await fakeGitHub();
  try {
    for (const swish of [`http://127.0.0.1:${old.address().port}`, "http://127.0.0.1:9"]) {
      const r = await gh.say("mona", "/when sync fri 5pm, mon 6pm", { swish });
      assert.equal(r.code, 1);
      assert.match(r.log, /^::error::Swish couldn't make the link/m);
      assert.match(r.replies[0], /\/pick\?what=sync&ref=embed-github-when$/);
    }
  } finally { gh.close(); old.close(); }
});

test("our own workflow stays off until switched on, asks for little, and passes no comment text to a shell", () => {
  const yml = readFileSync(root + ".github/workflows/when.yml", "utf8");
  assert.match(yml, /if: vars\.SWISH_WHEN == 'on' && startsWith\(github\.event\.comment\.body, '\/when'\)/);
  assert.match(yml, /^permissions: \{\}$/m);
  assert.deepEqual([...yml.matchAll(/^ {6}(\S+): write$/gm)].map((m) => m[1]), ["issues", "pull-requests"]);
  assert.doesNotMatch(yml, /\brun:|actions\/checkout/);
  const action = readFileSync(root + "actions/when/action.yml", "utf8");
  const inputs = [...action.slice(action.indexOf("inputs:"), action.indexOf("runs:")).matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]);
  assert.ok(inputs.every((n) => /^[a-z]+$/.test(n)), "a hyphen makes an environment name that some shells drop");
  assert.match(action, /using: node24\n\s+main: index\.mjs/);
  const readme = readFileSync(root + "actions/when/README.md", "utf8");
  for (const name of [...action.slice(action.indexOf("inputs:"), action.indexOf("runs:")).matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]).filter((n) => !["token", "server"].includes(n))) assert.ok(readme.includes(`\`${name}\``), name);
  for (const f of ["README.md", "when.mjs", "action.yml"]) assert.ok(!readFileSync(root + "actions/when/" + f, "utf8").includes("\u2014"), f);
});
