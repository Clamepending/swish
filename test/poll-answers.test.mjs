import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";

// An assistant makes a poll, and later reads how it stands, with no account: the private link it got is the access.
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.97.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const post = (path, body, o = {}) => api("POST", path, { ip: ip(), body, ...o });
const tool = async (name, args, { base = BASE, ua = "some-agent/1.0" } = {}) => (await (await fetch(base + "/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "cf-connecting-ip": ip(), "user-agent": ua },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
})).json()).result;
const FOOD = ["Thai", "Pizza", "Tacos"], ASK = { question: "Where should we eat?", options: FOOD };
const make = async (o) => (await tool("make_decision_poll", ASK, o)).structuredContent;
const check = async (your_link, o) => (await tool("check_decision_poll", { your_link }, o)).structuredContent;
const vote = (d, yes, veto = null, who = me(), o = {}) => post("/api" + new URL(d.link).pathname, { me: who, yes, veto }, o);
const html = async (path) => (await fetch(BASE + path, { headers: { accept: "text/html" } })).text();

test("the whole loop with no account: make a poll, the group answers, read how it stands", async () => {
  const d = await make(), [plain, code] = d.your_link.split("#me=");
  assert.equal(plain, d.link);
  assert.match(code, /^[0-9a-f]{32}$/);
  assert.ok(!d.share_text.includes("#") && !d.share_text.includes(code), "the group never gets the private link");
  assert.match(d.next_step, /private/);

  let c = await check(d.your_link);
  assert.deepEqual([c.question, c.people, c.leading, c.settled_on], ["Where should we eat?", 0, null, null]);
  assert.match(c.next_step, /Nobody has answered/);

  await vote(d, [0, 1]); await vote(d, [1], 0); await vote(d, [1, 2]);
  c = await check(d.your_link);
  assert.deepEqual([c.people, c.leading, c.everything_vetoed], [3, "Pizza", false]);
  assert.deepEqual(c.options, [{ option: "Thai", yes: 1, vetoes: 1 }, { option: "Pizza", yes: 3, vetoes: 0 }, { option: "Tacos", yes: 1, vetoes: 0 }]);
  assert.ok(Date.parse(c.closes_at) > Date.now() + 13 * 864e5);

  assert.equal((await post("/api" + new URL(d.link).pathname, { me: code, settle: true })).data.settled, 1, "the private link's owner can settle it");
  c = await check(d.your_link);
  assert.deepEqual([c.settled_on, c.leading], ["Pizza", "Pizza"]);
  assert.match(c.next_step, /make_group_link/, "next: when");
});

test("everything vetoed is said as that", async () => {
  const d = await make();
  for (const i of [0, 1, 2]) await vote(d, [(i + 1) % 3], i);
  const c = await check(d.your_link);
  assert.deepEqual([c.everything_vetoed, c.leading], [true, "Thai"]);
  assert.match(c.next_step, /veto/);
});

test("only the private link opens it, and it never says who said what", async () => {
  const d = await make(), voter = me();
  await vote(d, [0], 1, voter);
  const raw = await tool("check_decision_poll", { your_link: d.your_link });
  assert.ok(!JSON.stringify(raw).includes(voter) && !/person|hash/.test(JSON.stringify(raw)));
  for (const [bad, status] of [[d.link, 400], ["", 400], [undefined, 400], [7, 400], [`${d.link}#me=${voter}`, 403], [`${d.link}#me=${me()}`, 403], [`${BASE}/decide/${"0".repeat(16)}#me=${me()}`, 404]]) {
    const r = await post("/api/decide/check", { your_link: bad });
    assert.equal(r.status, status, String(bad));
    assert.ok(!("options" in r.data), String(bad));
    assert.equal((await tool("check_decision_poll", { your_link: bad })).isError, true);
  }
  assert.match((await post("/api/decide/check", { your_link: d.link })).data.error, /#me=/, "says which link it needs");
  const elsewhere = d.your_link.replace(/^https?:\/\/[^/]+/, "https://example.com");
  assert.equal((await post("/api/decide/check", { your_link: elsewhere })).status, 200, "only the path and the code are read");
});

test("a poll made in a browser gets no private link, and works as before", async () => {
  const mine = me(), r = await post("/api/decide", { me: mine, ...ASK });
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.data).sort(), ["link", "share_text", "token"]);
  assert.equal((await post(`/api/decide/${r.data.token}`, { me: mine })).data.maker, true);
});

test("the private link opens the poll as whoever made it, on that browser, for that poll only, and leaves the address bar", async () => {
  const d = await make(), path = new URL(d.link).pathname, token = path.split("/").pop();
  const script = (await html(path)).match(/<script>\n\(\(\) => \{\n(const D[\s\S]*?)let mine = /)[1];
  const open = (hash, store) => new Function("localStorage", "location", "history", "document", "crypto", `${script}; return me;`)(
    { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, { hash, pathname: path, search: "" }, { replaceState: (_a, _b, to) => { store.to = to; } }, {}, globalThis.crypto);
  const code = d.your_link.split("#me=")[1], store = {};
  assert.equal(open("#me=" + code, store), code);
  assert.equal(store.to, path);
  assert.equal(open("", store), code, "and again without the code");
  assert.notEqual(store.swish_decide, code, "other polls get this browser's own code");
  assert.match(open("#me=nonsense", {}), /^[0-9a-f]{32}$/);
  assert.equal(store["swish_decide:" + token], code);
});

test("people are told that whoever made the poll with an assistant can see the counts", async () => {
  const d = await make();
  assert.match(await html(new URL(d.link).pathname), /AI assistant made this link, it can see the counts/);
  assert.match(await html("/decide"), /AI assistant made the link/);
  assert.match(await html("/privacy"), /AI assistant made the link, a private link shows the counts/);
});

test("assistants share addresses: more polls per address than a browser gets, but still a limit", async () => {
  const at = ip(), got = [];
  for (let i = 0; i < 31; i++) got.push((await post("/api/decide", ASK, { ip: at })).status);
  assert.deepEqual([got.slice(0, 30).every((s) => s === 201), got[30]], [true, 429]);
  assert.equal((await post("/api/decide", { me: me(), ...ASK }, { ip: at })).status, 201, "people in a browser there aren't locked out");
});

test("counted: polls whose answers were read, with our own checks apart", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, auth = { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` };
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: auth })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const before = await stats(), d = await make(s);
  await check(d.your_link, s); await check(d.your_link, s);
  await check(d.your_link, { ...s, ua: "swish-check/1.0" });
  const now = await stats(), up = (k) => (now[k] ?? 0) - (before[k] ?? 0);
  assert.deepEqual(["decide checked mcp", "decide checked walkthrough", "decide checked "].map(up), [2, 1, 0]);
  assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "decide", step: "checked" } })).status, 400, "a browser can't add to it");
}));
