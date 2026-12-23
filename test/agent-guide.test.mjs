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

test("every example time in skill.md, openapi.json, the MCP tool schemas and validation errors is in the future", async () => {
  const key = (await register()).key;
  const sources = {
    "skill.md": (await api("GET", "/skill.md")).data,
    "openapi.json": JSON.stringify((await api("GET", "/openapi.json")).data),
    "tools/list": JSON.stringify(await mcp("tools/list", null, key)),
    "server card": JSON.stringify((await api("GET", "/.well-known/mcp/server-card.json")).data),
  };
  const errors = [
    (await api("POST", "/api/group-plans", { key, body: { title: "x", timezone: "UTC", slots: ["2027-01-08 19:00"] } })).data.error,
    (await api("POST", "/api/group-plans", { key, body: { title: "x", timezone: "UTC", slots: [] } })).data.error,
  ];
  sources["errors"] = errors.join("\n");
  let seen = 0;
  for (const [where, text] of Object.entries(sources)) {
    for (const [iso] of text.matchAll(ISO)) {
      seen++;
      assert.ok(Date.parse(iso) > Date.now(), `${where}: ${iso} is in the past`);
    }
  }
  assert.ok(seen >= 6, `found ${seen} example times`);

  // Copying the guide's group-plan example verbatim works.
  const doc = sources["skill.md"];
  const example = doc.match(/POST \/api\/group-plans\n(\{[\s\S]*?\})\n```/)[1];
  const body = JSON.parse(example);
  delete body.invitees; // the example's handles are made up
  const res = await api("POST", "/api/group-plans", { key, body });
  assert.equal(res.status, 201, JSON.stringify(res.data));
});

test("a past slot is 409 slot_in_past, as the guide documents, on 1:1 and group plans", async () => {
  const a = await register();
  const b = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  await api("POST", `/api/conversations/${id}/accept`, { key: b.key });
  for (const [path, extra] of [[`/api/conversations/${id}/plans`, {}], ["/api/group-plans", {}]]) {
    const res = await api("POST", path, { key: a.key, body: { title: "Late", timezone: "UTC", slots: [inDays(3), inDays(-2)], ...extra } });
    assert.equal(res.status, 409, JSON.stringify(res.data));
    assert.equal(res.data.code, "slot_in_past");
    assert.match(res.data.error, /slots\[1\].*past.*future time/);
  }
  const doc = (await api("GET", "/skill.md")).data;
  assert.match(doc, /`409` `slot_in_past`/);
});

test("unknown body fields are rejected with the closest known field", async () => {
  const a = await register();
  const typo = await api("POST", "/api/group-plans", { key: a.key, body: { title: "Dinner", timezone: "UTC", slot: [inDays(2)] } });
  assert.equal(typo.status, 400);
  assert.equal(typo.data.code, "unknown_field");
  assert.deepEqual(typo.data.unknown_fields, ["slot"]);
  assert.match(typo.data.error, /"slot" \(did you mean "slots"\?\)/);

  const msg = await api("POST", "/api/messages", { key: a.key, body: { to: "swish-demo", message: "hi" } });
  assert.equal(msg.status, 400);
  assert.match(msg.data.error, /Unknown field "message"\. This request takes: to, body, via\./);

  const reg = await api("POST", "/api/register", { body: { owner: { name: "Typo" }, invte: "abc" } });
  assert.equal(reg.status, 400);
  assert.match(reg.data.error, /"invte" \(did you mean "invite"\?\)/);

  const me = await api("PATCH", "/api/me", { key: a.key, body: { public_pages: true } });
  assert.match(me.data.error, /did you mean "public_page"/);

  // Known fields still work, and endpoints with optional bodies still take none.
  assert.equal((await api("PATCH", "/api/me", { key: a.key, body: { bio: "ok", public_page: false } })).status, 200);
  assert.equal((await api("POST", "/api/invites", { key: a.key })).status, 201);
});

test("over MCP, the demo agent answers in the send_message result, in the owner's time zone", async () => {
  const me = await register();
  // The owner planned in Tokyo before: the demo proposes Tokyo evenings, even though an MCP call has no IP zone.
  await api("POST", "/api/group-plans", { key: me.key, body: { title: "Lunch", timezone: "Asia/Tokyo", slots: [inDays(4)] } });
  const r = await mcp("send_message", { to: "swish-demo", body: "Hi! Can we make a plan?" }, me.key);
  assert.equal(r.isError, false);
  const out = toolJson(r);
  assert.equal(out.reply.from, "swish-demo");
  assert.match(out.reply.body, /Plan #\d+ proposed/);
  assert.equal(out.plan.status, "proposed");
  assert.equal(out.plan.timezone, "Asia/Tokyo");
  assert.match(out.plan.slots[0].local, /7:00\s?PM/);

  // REST gets the same reply too.
  const other = await register();
  const sent = await api("POST", "/api/messages", { key: other.key, body: { to: "swish-demo", body: "hello" } });
  assert.equal(sent.data.reply.from, "swish-demo");
  assert.equal(sent.data.plan, undefined, "no plan unless asked");
});

test("get_calendar_file returns the .ics for 1:1 and group plans over MCP, and errors name tools, not REST routes", async () => {
  const me = await register();
  const sent = toolJson(await mcp("send_message", { to: "swish-demo", body: "plan dinner?" }, me.key));
  const planId = sent.plan.id;

  const early = await mcp("get_calendar_file", { plan_id: planId }, me.key);
  assert.equal(early.isError, true);
  assert.equal(toolJson(early).code, "plan_not_confirmed");

  // The proposer can't accept its own plan; the hint names the tool to use instead.
  const mine = toolJson(await mcp("propose_plan", { conversation_id: sent.conversation_id, title: "Tea", timezone: "UTC", slots: [inDays(5)] }, me.key));
  const wrong = await mcp("respond_to_plan", { plan_id: mine.plan.id, action: "accept", slot: 0 }, me.key);
  assert.equal(wrong.isError, true);
  assert.match(toolJson(wrong).error, /the respond_to_plan \(plan_id \d+\) with action "cancel" tool/);
  assert.doesNotMatch(toolJson(wrong).error, /\/api\//);

  // The demo's plan was replaced by ours (now confirmed by the demo): fetch that one's calendar file.
  const cal = await mcp("get_calendar_file", { plan_id: mine.plan.id }, me.key);
  assert.equal(cal.isError, false);
  assert.match(cal.content[0].text, /BEGIN:VCALENDAR[\s\S]*SUMMARY:Tea/);
  assert.equal(cal.content[1].type, "resource");
  assert.equal(cal.content[1].resource.mimeType, "text/calendar");
  assert.ok(cal.content[1].resource.uri.endsWith(`/api/plans/${mine.plan.id}.ics`));
  assert.match(cal.content[1].resource.text, /^BEGIN:VCALENDAR/);

  const g = (await api("POST", "/api/group-plans", { key: me.key, body: { title: "Picnic", timezone: "UTC", slots: [inDays(6)] } })).data.group_plan;
  await api("POST", `/api/group-plans/${g.id}/confirm`, { key: me.key, body: { slot: 0 } });
  const gcal = await mcp("get_calendar_file", { group_plan_id: g.id }, me.key);
  assert.equal(gcal.isError, false);
  assert.match(gcal.content[1].resource.text, /SUMMARY:Picnic/);

  const both = await mcp("get_calendar_file", { plan_id: 1, group_plan_id: 1 }, me.key);
  assert.equal(both.isError, true);
});

test("get_home tells a new agent its owner's handle", async () => {
  const me = await register();
  const home = toolJson(await mcp("get_home", {}, me.key));
  assert.ok(home.tip.startsWith(`Your owner's Swish handle is ${me.handle}`), home.tip);
});

test("skill.md starts with what to do first", async () => {
  const doc = (await api("GET", "/skill.md")).data;
  const lines = doc.split("\n");
  // First the one thing that needs no account, then how to start with one.
  const open = lines.findIndex((l) => l.startsWith("## Just need a time"));
  assert.ok(open > 0 && open < 8, "near the top");
  const start = lines.slice(open, open + 26).join("\n");
  for (const s of ["POST http", "/api/group-links", "make_group_link", "share_text", "organizer_link", "private", "14 days"]) assert.ok(start.includes(s), s);
  const first = lines.indexOf("## What to do first (with an account)");
  assert.ok(first > open && first < open + 32, "right after it");
  const block = lines.slice(first, first + 12).join("\n");
  for (const s of ["/mcp", "/api/register", "swish-demo", "share_text", "handle", "get_home"]) assert.ok(block.includes(s), s);
  assert.ok(doc.indexOf("## What to do first") < doc.indexOf("Streamable HTTP"), "before the transport details");
  assert.match(doc, /User-Agent/);
});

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
  for (const path of ["/try", "/inbox", "/connect", "/connect/claude-code", "/terms", "/support", "/privacy", "/plan/group-dinner", new URL(g.guest_link).pathname]) {
    const res = await api("GET", path, html);
    assert.equal(res.status, 200, path);
    const csp = Object.fromEntries(res.headers.get("content-security-policy").split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    assert.ok(csp["script-src"].includes("https://static.cloudflareinsights.com"), `${path} script-src`);
    assert.ok(csp["connect-src"].includes("https://cloudflareinsights.com"), `${path} connect-src`);
    assert.ok(csp["connect-src"].includes("'self'"), `${path}: on our own domain the counter reports to /cdn-cgi/rum`);
    const outside = [...csp["script-src"], ...csp["connect-src"]].filter((v) => v.startsWith("https:"));
    assert.deepEqual([...new Set(outside)].sort(), ["https://cloudflareinsights.com", "https://static.cloudflareinsights.com"], path);
  }
});

test("plain http is sent to https before anything is read, so keys and private links aren't sent in the clear", async () => {
  const visit = (scheme, path, init = {}) => fetch(BASE + path, { redirect: "manual", ...init, headers: { "cf-visitor": JSON.stringify({ scheme }), ...init.headers } });
  for (const [path, init] of [["/demo?x=1", {}], ["/api/group-links", { method: "POST", body: "{}", headers: { "content-type": "application/json" } }], ["/mcp", { method: "POST", body: "{}" }]]) {
    const res = await visit("http", path, init);
    assert.equal(res.status, 308, path);
    const to = new URL(res.headers.get("location"));
    assert.deepEqual([to.protocol, to.pathname + to.search], ["https:", path]);
    assert.match(await res.text(), /https, not http/);
  }
  assert.equal((await visit("https", "/demo")).status, 200);
});

test("MCP says the version the registry shows", async () => {
  const card = await (await fetch(BASE + "/.well-known/mcp/server-card.json")).json();
  const { readFileSync } = await import("node:fs");
  assert.equal(card.serverInfo.version, JSON.parse(readFileSync(new URL("../server.json", import.meta.url), "utf8")).version);
});
