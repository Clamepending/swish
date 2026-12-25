import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, PROD_BASE, STATS_BASE, api, countingAlone, register } from "./helpers.mjs";

// What /mcp lists to someone with no account: the tools that work without one, and one that starts sign-in. Claude and ChatGPT get the whole
// list before sign-in, because they can keep the first list they read for hours after it.
const MENU = ["make_group_link", "check_group_link", "confirm_group_link", "find_fairest_time", "ask_tonight", "find_shared_days_off", "plan_time_off", "make_decision_poll", "check_decision_poll", "sign_in"];
let n = 0;
const ip = () => `10.73.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const rpc = async (method, params, { key, ua = "some-agent/1.0", base = BASE } = {}) => {
  const res = await fetch(base + "/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "cf-connecting-ip": ip(), "user-agent": ua, ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: "x1", method, ...(params ? { params } : {}) }),
  });
  return { status: res.status, headers: res.headers, data: await res.json() };
};
const INIT = { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } };
const list = async (o) => (await rpc("tools/list", undefined, o)).data.result.tools;
const call = async (name, args, o) => rpc("tools/call", { name, arguments: args }, o);

test("with no account: a short menu that never mentions a tool it doesn't have", async () => {
  const card = (await api("GET", "/.well-known/mcp/server-card.json")).data.tools;
  for (const base of [BASE, PROD_BASE]) for (const ua of ["some-agent/1.0", "python-httpx/0.28", "node"]) {
    const tools = await list({ base, ua }), { instructions } = (await rpc("initialize", INIT, { base, ua })).data.result;
    assert.deepEqual(tools.map((t) => t.name), MENU, ua);
    const words = instructions + JSON.stringify(tools);
    for (const { name } of card) if (!MENU.includes(name)) assert.ok(!new RegExp(`\\b${name}\\b`).test(words), `mentions ${name}`);
    assert.ok(instructions.includes("`sign_in`") && /untrusted/.test(instructions) && !words.includes("\u2014"));
    assert.ok(JSON.stringify(tools).length < JSON.stringify(card).length / 2);
    for (const t of tools) {
      assert.deepEqual(t.securitySchemes, t.name === "sign_in" ? [{ type: "oauth2", scopes: ["swish"] }] : [{ type: "noauth" }, { type: "oauth2", scopes: ["swish"] }], t.name);
      assert.deepEqual(t._meta.securitySchemes, t.securitySchemes, t.name);
      const full = card.find((x) => x.name === t.name);
      if (full) assert.deepEqual([t.inputSchema, t.annotations, t.title, full.description.startsWith(t.description)], [full.inputSchema, full.annotations, full.title, true], t.name);
    }
  }
});

test("Claude and ChatGPT see every tool before sign-in, and so does anyone signed in", async () => {
  const card = (await api("GET", "/.well-known/mcp/server-card.json")).data, me = await register({ name: "Rowan" });
  assert.ok(card.tools.length >= 37 && !card.tools.some((t) => t.name === "sign_in"), "nothing to sign in to there");
  for (const ua of ["Claude-User", "Claude-User/1.0", "claude-code/2.1.358 (cli)", "Anthropic/Toolbox", "openai-mcp/1.0.0", "openai-mcp/1.0.0 (ChatGPT)", "curl/8.5.0"]) {
    assert.deepEqual(await list({ ua }), card.tools, ua);
    assert.equal((await rpc("initialize", INIT, { ua })).data.result.instructions, card.instructions, ua);
  }
  assert.deepEqual(await list({ key: me.key }), card.tools);
});

test("sign_in starts sign-in exactly as a tool that needs an account does, and works once signed in", async () => {
  const me = await register({ name: "Rowan" });
  for (const key of [undefined, "swish_oauth_" + "0".repeat(64)]) {
    const [a, b] = [await call("sign_in", {}, { key }), await call("get_home", {}, { key })];
    assert.deepEqual([a.status, b.status], [401, 401]);
    assert.match(a.headers.get("www-authenticate"), /^Bearer resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.equal(a.headers.get("www-authenticate"), b.headers.get("www-authenticate"));
    assert.deepEqual(a.data, b.data, "the same body too: ChatGPT reads the challenge in it");
    assert.equal(a.data.id, "x1");
    assert.equal(a.data.result._meta["mcp/www_authenticate"].length, 1);
  }
  const done = await call("sign_in", {}, { key: me.key });
  assert.equal(done.status, 200);
  assert.deepEqual([done.data.result.isError, done.data.result.structuredContent.signed_in, done.data.result.structuredContent.handle], [false, true, me.handle]);
  assert.match(done.data.result.structuredContent.next_step, /refresh|reconnect/i, "for an app that kept the short list");
  assert.ok(!JSON.stringify(done.data).includes(me.key));
});

test("days off and a decision poll work from the menu, with no account", async () => {
  const off = (await call("find_shared_days_off", { countries: ["UK", "us"] })).data.result;
  assert.equal(off.isError, false);
  assert.ok(off.structuredContent.shared_days.some((d) => d.date === "2027-05-31") && off.structuredContent.page.includes("/days-off/uk-and-us"));
  const wrong = (await call("find_shared_days_off", { countries: ["UK", "Atlantis"] })).data.result;
  assert.ok(wrong.isError && /Atlantis/.test(wrong.content[0].text));
  for (const bad of [{}, { countries: "uk,us" }, { countries: ["uk", 3] }]) assert.equal((await call("find_shared_days_off", bad)).data.result.isError, true, JSON.stringify(bad));

  const poll = (await call("make_decision_poll", { question: "Where should we eat?", options: ["Thai", "Pizza", "Tacos"] })).data.result;
  assert.equal(poll.isError, false, JSON.stringify(poll));
  const { link, share_text } = poll.structuredContent;
  assert.match(link, /\/decide\/[0-9a-f]{16}$/);
  assert.ok(share_text.includes(link) && share_text.startsWith("Where should we eat?"));
  assert.ok((await (await fetch(BASE + new URL(link).pathname, { headers: { accept: "text/html" } })).text()).includes("Tacos"));
  const answer = (await api("POST", `/api/decide/${link.slice(-16)}`, { ip: ip(), body: { me: "b".repeat(32), yes: [2], veto: 0 } })).data;
  assert.equal(answer.lead, 2);
  assert.equal((await call("make_decision_poll", { question: "Eat?", options: ["Thai"] })).data.result.isError, true);
});

test("counted: menus shown, sign-ins started, and where polls and questions came from", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, auth = { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` };
  const stats = async () => { const d = (await api("GET", "/api/admin/stats", { ...s, headers: auth })).data; return Object.fromEntries(d.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n])); };
  const before = await stats(), up = (now, k) => (now[k] ?? 0) - (before[k] ?? 0);
  await list(s); await list({ ...s, ua: "Claude-User" }); await list({ ...s, ua: "swish-check/1.0" });
  await call("sign_in", {}, s); await call("get_home", {}, s);
  await call("find_shared_days_off", { countries: ["uk", "us"] }, s);
  const now = await stats();
  assert.deepEqual(["mcp menu ", "mcp menu walkthrough", "mcp sign_in ", "daysoff asked mcp", "daysoff asked "].map((k) => up(now, k)), [1, 1, 1, 1, 0]);
  assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "mcp", step: "menu" } })).status, 400, "a browser can't add to it");
}));
