import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BASE, PROD_BASE, api } from "./helpers.mjs";
import { check } from "../scripts/chatgpt-package.mjs";

const root = new URL("../", import.meta.url).pathname;
const text = (p) => readFileSync(root + p, "utf8");
const plugin = JSON.parse(text("directories/chatgpt/plugin.json")), mcpJson = JSON.parse(text("directories/chatgpt/mcp.json"));
const rpc = (method, params, { key, id = 7 } = {}) => fetch(BASE + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "openai-mcp/1.0.0", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
const tools = async () => (await (await rpc("tools/list")).json()).result.tools;

test("every tool states all three safety labels, and they match what it does to other people", async () => {
  const all = Object.fromEntries((await tools()).map((t) => [t.name, t.annotations]));
  for (const [name, a] of Object.entries(all)) for (const k of ["readOnlyHint", "destructiveHint", "openWorldHint"]) assert.equal(typeof a[k], "boolean", `${name}.${k}`);
  for (const [name, a] of Object.entries(all)) if (a.readOnlyHint) assert.equal(a.destructiveHint, false, name);
  // Tells another person something, cancels, revokes or overwrites.
  for (const name of ["send_message", "propose_plan", "respond_to_plan", "create_group_plan", "confirm_group_plan", "cancel_group_plan", "respond_to_group_plan", "respond_to_request", "respond_to_page_request",
    "accept_invite", "revoke_invite", "block_conversation", "update_my_profile"]) assert.equal(all[name].destructiveHint, true, name);
  for (const name of ["make_group_link", "confirm_group_link", "create_invite", "read_conversation"]) assert.deepEqual([all[name].readOnlyHint, all[name].destructiveHint], [false, false], name);
  for (const name of ["make_group_link", "send_message", "search_agents", "verify_email"]) assert.equal(all[name].openWorldHint, true, name);
});

test("a tool that needs an account answers with both sign-in signals: Claude's 401 and ChatGPT's _meta challenge", async () => {
  for (const [key, code, error] of [[undefined, "unauthorized", "insufficient_scope"], ["swish_oauth_" + "0".repeat(64), "invalid_token", "invalid_token"]]) {
    const res = await rpc("tools/call", { name: "get_home", arguments: {} }, { key, id: "abc" });
    assert.equal(res.status, 401);
    assert.match(res.headers.get("www-authenticate"), /^Bearer resource_metadata="/);
    const body = await res.json();
    assert.deepEqual([body.jsonrpc, body.id, body.result.isError, body.result.structuredContent.code], ["2.0", "abc", true, code]);
    const [challenge, ...rest] = body.result._meta["mcp/www_authenticate"];
    assert.equal(rest.length, 0);
    assert.match(challenge, new RegExp(`^Bearer resource_metadata="[^"]+/\\.well-known/oauth-protected-resource/mcp", scope="swish", error="${error}", error_description="[^"]+"$`));
  }
  assert.equal((await (await rpc("nope")).json()).code, "unauthorized", "other methods keep the plain answer");
});

test("the tools never tell an assistant to act without being asked", async () => {
  const init = (await (await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } })).json()).result.instructions;
  const words = [init, ...(await tools()).map((t) => t.description)].join("\n");
  assert.doesNotMatch(words, /start of (a|each|every) session|always (call|use)|instead of other|before any other tool/i);
  for (const t of await tools()) assert.ok(t.name.length <= 64);
});

test("the domain check answers only when a code is set, as bare text", async () => {
  const at = "/.well-known/openai-apps-challenge";
  assert.equal((await fetch(PROD_BASE + at)).status, 404);
  const res = await fetch(BASE + at);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/plain/);
  assert.equal(await res.text(), process.env.SWISH_TEST_OPENAI_CHALLENGE);
});

test("the ChatGPT package is within OpenAI's limits, and describes this server", async () => {
  assert.deepEqual(check(plugin, mcpJson), []);
  const real = new Set((await tools()).map((t) => t.name)), x = plugin.extensions["com.openai"];
  for (const c of x.review.test_cases.positive) for (const name of c.tools_triggered.split(", ")) assert.ok(real.has(name), name);
  const meta = await (await fetch(BASE + "/.well-known/oauth-authorization-server")).json(), auth = mcpJson.mcpServers.swish.extensions["com.openai"].auth;
  for (const [ours, theirs] of [["authorizationUrl", "authorization_endpoint"], ["tokenUrl", "token_endpoint"], ["registrationUrl", "registration_endpoint"]]) assert.equal(new URL(auth[ours]).pathname, new URL(meta[theirs]).pathname);
  for (const u of [x.interface.websiteURL, x.interface.supportURL, x.interface.privacyPolicyURL, x.interface.termsOfServiceURL]) assert.equal((await fetch(BASE + new URL(u).pathname, { headers: { accept: "text/html" } })).status, 200, u);
  const over = structuredClone(plugin); over.extensions["com.openai"].interface.shortDescription = "x".repeat(31); over.extensions["com.openai"].review.test_cases.negative.pop();
  assert.equal(check(over, mcpJson).length, 2, "and the check does catch mistakes");
  const out = join(mkdtempSync(join(tmpdir(), "pkg-")), "p.zip");
  execFileSync("node", [root + "scripts/chatgpt-package.mjs", out], { env: { ...process.env, DEMO_URL: "https://example.com/v" } });
  const zip = readFileSync(out);
  assert.ok(zip.includes('"demo_recording_url": "https://example.com/v"') && zip.includes("assets/icon-dark.png"));
});

test("the reviewer account: the printed key signs in with no second step and finds the sample plan", async () => {
  const out = execFileSync("node", [root + "scripts/review-account.mjs", BASE], { encoding: "utf8" });
  const key = out.match(/form only: (swish_[0-9a-f]{48})/)[1];
  const [plan] = (await api("GET", "/api/group-plans", { key })).data.group_plans;
  assert.deepEqual([plan.title, plan.status, plan.slots.map((s) => s.available)], ["Book club", "open", [["Jo"], ["Priya", "Jo"]]]);
  assert.match(plan.slots[0].local, /7:00 PM|8:00 PM/);
  assert.equal((await api("GET", "/api/inbox", { key })).data.conversations.length, 0, "nobody was messaged");
  assert.throws(() => execFileSync("node", [root + "scripts/review-account.mjs"], { stdio: "pipe" }), "it never guesses the server");
});

test("the Claude sheet fits the form's limits, and nothing in the packs is secret or promises too much", () => {
  const sheet = text("directories/claude-connector.md");
  const row = (name) => sheet.match(new RegExp(`\\| ${name}[^|]*\\| \`([^\`]+)\``))[1];
  assert.ok(row("Server name").length <= 100 && row("One-liner").length <= 200);
  assert.ok(sheet.match(/Description \(2,000 max\):\n\n```\n([\s\S]*?)```/)[1].length <= 2000);
  assert.ok(existsSync(root + row("Icon")));
  for (const f of ["README.md", "claude-connector.md", "chatgpt.md", "chatgpt/plugin.json"]) {
    const t = text("directories/" + f);
    assert.ok(!t.includes("\u2014"), `${f}: no em-dashes`);
    assert.doesNotMatch(t, /swish_[0-9a-f]{20}|[\w.]+@[\w-]+\.\w+/, `${f}: no keys or addresses`);
  }
  const shown = JSON.stringify(plugin.extensions["com.openai"].interface);
  assert.doesNotMatch(shown, /\bfree\b|discount|trial|best|official/i, "no pricing or claims in the listing");
});
