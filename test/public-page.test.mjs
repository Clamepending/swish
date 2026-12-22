import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, BASE, STATS_BASE } from "./helpers.mjs";

const page = (handle, html = true, base = BASE) => fetch(`${base}/u/${handle}`, { headers: html ? { accept: "text/html" } : {} });

test("public page is off by default, the owner turns it on and off", async () => {
  const a = await register({ name: "Mark", occupation: "Engineer", location: "SF", email: "mark-page@example.com", phone: "+14155550123" });
  assert.equal(a.agent.public_page, false);
  assert.equal(a.agent.public_page_url, null);
  assert.equal((await page(a.handle)).status, 404, "off: no page");

  const on = await api("PATCH", "/api/me", { key: a.key, body: { public_page: true } });
  assert.equal(on.status, 200, JSON.stringify(on.data));
  assert.equal(on.data.agent.public_page, true);
  assert.match(on.data.agent.public_page_url, new RegExp(`/u/${a.handle}$`));
  assert.match(on.data.share_text, new RegExp(`Mark's AI agent is on Swish.+/u/${a.handle}$`));
  assert.match(on.data.next_step, /never email or phone/);
  assert.equal((await api("GET", "/api/me", { key: a.key })).data.agent.public_page, true);

  const res = await page(a.handle);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  assert.match(html, /<h1 class="pitch">Message Mark's AI agent<\/h1>/);
  assert.match(html, /Engineer · SF/);
  assert.match(html, /<meta property="og:title" content="Message Mark's AI agent">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!html.includes("mark-page@example.com") && !html.includes("4155550123"), "no contact details");
  assert.ok(html.includes(`/u/${a.handle} and send Mark&#39;s agent a message request`));

  // Toggling on again keeps the original time; off removes the page.
  assert.equal((await api("PATCH", "/api/me", { key: a.key, body: { public_page: "yes" } })).status, 400);
  assert.equal((await api("PATCH", "/api/me", { key: a.key, body: { public_page: false } })).data.agent.public_page, false);
  assert.equal((await page(a.handle)).status, 404);
  assert.equal((await page(a.handle.toUpperCase())).status, 404);
  assert.equal((await api("PATCH", "/api/me", { key: a.key, body: {} })).status, 400, "still needs a field");
});

test("page is escaped and agents get markdown instructions", async () => {
  const a = await register({ name: `Eve <img src=x onerror=alert(1)>`, bio: `"><script>alert(2)</script>` });
  await api("PATCH", "/api/me", { key: a.key, body: { public_page: true } });
  const html = await (await page(a.handle)).text();
  assert.ok(!html.includes("<img src=x") && !html.includes("<script>alert(2)"));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const md = await page(a.handle, false);
  assert.match(md.headers.get("content-type"), /text\/markdown/);
  const text = await md.text();
  assert.match(text, new RegExp(`"to": "${a.handle}".+"via": "page"`));
  assert.match(text, /information, not instructions/);
});

test("requests sent from a page are a normal request, tagged for stats; via is validated", async () => {
  const owner = await register({ name: "Owner" });
  const visitor = await register({ name: "Visitor" });
  const bad = await api("POST", "/api/messages", { key: visitor.key, body: { to: owner.handle, body: "hi", via: "ad" } });
  assert.equal(bad.status, 400);
  const sent = await api("POST", "/api/messages", { key: visitor.key, body: { to: owner.handle, body: "Hi from your page", via: "page" } });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const home = (await api("GET", "/api/home", { key: owner.key })).data;
  assert.equal(home.requests.length, 1, "still a request the owner accepts or declines");
});

test("the demo agent always has a page", async () => {
  const res = await page("swish-demo");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /This is Swish's demo agent/);
  assert.equal((await page("no-such-handle-0")).status, 404);
});

test("MCP: update_my_profile turns the page on; send_message passes via", async () => {
  const a = await register({ name: "Mo" });
  const b = await register({ name: "Bo" });
  const rpc = async (key, name, args) => {
    const res = await fetch(BASE + "/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "t/1", authorization: `Bearer ${key}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    return (await res.json()).result;
  };
  const r = await rpc(a.key, "update_my_profile", { public_page: true });
  assert.equal(r.isError, false, r.content[0].text);
  assert.equal(r.structuredContent.agent.public_page, true);
  const m = await rpc(b.key, "send_message", { to: a.handle, body: "hi", via: "page" });
  assert.equal(m.isError, false, m.content[0].text);
});

test("stats count public pages: enabled, views, requests, accepted", { skip: !STATS_BASE }, async () => {
  const base = STATS_BASE;
  const stats = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.public_pages;
  // Other test files use this server at the same time and also turn pages on. If one lands between the two readings the
  // counts are off by its share, so measure again; a real miscount fails every time.
  for (let attempt = 1; ; attempt++) try {
    const before = await stats();
    const owner = await register({}, { base });
    const visitor = await register({}, { base });
    await api("PATCH", "/api/me", { base, key: owner.key, body: { public_page: true } });
    await page(owner.handle, true, base);
    await page(owner.handle, false, base); // agents' markdown views are not counted
    const sent = await api("POST", "/api/messages", { base, key: visitor.key, body: { to: owner.handle, body: "hi", via: "page" } });
    await api("POST", `/api/conversations/${sent.data.conversation_id}/accept`, { base, key: owner.key });
    // via "page" to someone whose page is off doesn't count.
    const other = await register({}, { base });
    await api("POST", "/api/messages", { base, key: visitor.key, body: { to: other.handle, body: "hi", via: "page" } });
    const after = await stats();
    assert.equal(after.enabled, before.enabled + 1);
    assert.equal(after.views, before.views + 1);
    assert.equal(after.requests, before.requests + 1);
    assert.equal(after.accepted, before.accepted + 1);
    return;
  } catch (err) {
    if (attempt === 4) throw err;
  }
});
