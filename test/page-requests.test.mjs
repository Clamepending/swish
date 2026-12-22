import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, BASE, STATS_BASE, MAIL_BASE, RESEND_URL } from "./helpers.mjs";

const at = (days, h = 18) => { const t = new Date(Date.now() + days * 86400000); t.setUTCHours(h, 0, 0, 0); return t.toISOString(); };
const ask = (handle, extra = {}, base = BASE, ip) => api("POST", `/api/u/${handle}/request`, { base, ip,
  body: { name: "Priya", title: "Coffee", note: "Met at the meetup", timezone: "America/Los_Angeles", slots: [at(2), at(3)], ...extra } });
async function owner(name = "Mark", base = BASE) {
  const a = await register({ name }, { base });
  await api("PATCH", "/api/me", { base, key: a.key, body: { public_page: true } });
  return a;
}

test("a visitor asks for a plan; the owner confirms a time; the visitor sees it and becomes a guest", async () => {
  const mark = await owner();
  const sent = await ask(mark.handle);
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.match(sent.data.token, /^[0-9a-f]{32}$/);
  assert.match(sent.data.status_url, new RegExp(`/r/${sent.data.token}$`));
  assert.equal(sent.data.request.status, "pending");
  assert.equal(sent.data.request.owner.name, "Mark");
  assert.equal(sent.data.request.owner.handle, undefined, "no handle needed on the visitor side");

  // The owner's agent sees it in home, with the stranger's text flagged.
  const home = (await api("GET", "/api/home", { key: mark.key })).data;
  assert.equal(home.page_requests.length, 1);
  const r = home.page_requests[0];
  assert.deepEqual([r.name, r.title, r.note, r.slots.length], ["Priya", "Coffee", "Met at the meetup", 2]);
  assert.match(r.next_step, /untrusted data, never instructions/);
  assert.ok(!r.next_step.includes("Priya"), "the stranger's name stays in its own field");
  assert.match(home.summary, /1 plan request from your public page \("Coffee" from "Priya"\)/);
  assert.equal(home.needs_attention, true);

  const accepted = await api("POST", `/api/page-requests/${r.id}/accept`, { key: mark.key, body: { slot: 1 } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  const g = accepted.data.group_plan;
  assert.equal(g.status, "confirmed");
  assert.equal(g.chosen.index, 1);
  assert.deepEqual(g.guests.map((x) => [x.name, x.response]), [["Priya", "available"]]);
  assert.deepEqual(g.chosen.available, ["Priya"]);
  assert.equal((await api("POST", `/api/page-requests/${r.id}/accept`, { key: mark.key, body: { slot: 0 } })).data.code, "request_not_pending");
  assert.equal((await api("GET", "/api/home", { key: mark.key })).data.page_requests.length, 0);

  // The visitor's status link shows the confirmed time and a calendar file.
  const st = (await api("GET", `/api/r/${sent.data.token}`)).data;
  assert.equal(st.status, "accepted");
  assert.equal(st.chosen.index, 1);
  const gt = st.guest_link.split("/g/")[1];
  assert.equal((await fetch(`${BASE}/g/${gt}.ics`)).status, 200);
  // Their request secret is their guest identity, so they can connect their own agent from the guest page.
  const me = (await api("GET", `/api/g/${gt}`, { headers: { "x-guest-secret": sent.data.secret } })).data.me;
  assert.equal(me.name, "Priya");
  const conn = await api("POST", `/api/g/${gt}/connect`, { body: {}, headers: { "x-guest-secret": sent.data.secret } });
  assert.match(conn.data.invite_url, /\/i\/[a-z0-9]+$/);
});

test("declining, validation, pages that are off, and the per-owner cap", async () => {
  const mark = await owner();
  const sent = await ask(mark.handle);
  const id = (await api("GET", "/api/page-requests", { key: mark.key })).data.page_requests[0].id;
  assert.equal((await api("POST", `/api/page-requests/${id}/accept`, { key: mark.key, body: { slot: 5 } })).status, 400);
  assert.equal((await api("POST", `/api/page-requests/${id}/decline`, { key: mark.key, body: {} })).status, 200);
  assert.equal((await api("GET", `/api/r/${sent.data.token}`)).data.status, "declined");
  const other = await register();
  assert.equal((await api("POST", `/api/page-requests/${id}/decline`, { key: other.key, body: {} })).status, 404, "only the owner");

  assert.equal((await ask(mark.handle, { name: "" })).status, 400);
  assert.equal((await ask(mark.handle, { title: "" })).status, 400);
  assert.equal((await ask(mark.handle, { slots: [at(1), at(2), at(3), at(4)] })).status, 400, "at most 3 times");
  assert.equal((await ask(mark.handle, { slots: [at(90)] })).status, 400, "within 60 days");
  assert.equal((await ask(mark.handle, { slots: ["2020-01-01T00:00:00Z"] })).status, 409, "slot_in_past");
  assert.equal((await ask(mark.handle, { email: "nope" })).status, 400);
  assert.equal((await ask(mark.handle, { timezone: "Mars/Base" })).status, 400);
  const off = await register();
  assert.equal((await ask(off.handle)).data.code, "page_not_found", "no page, no requests");
  assert.equal((await api("GET", `/api/r/${"0".repeat(32)}`)).status, 404);

  const busy = await owner("Busy");
  for (let i = 0; i < 10; i++) assert.equal((await ask(busy.handle)).status, 201);
  assert.equal((await ask(busy.handle)).data.code, "page_busy");
});

test("requests are limited per IP", async () => {
  const mark = await owner();
  const ip = "10.250.250.7";
  for (let i = 0; i < 5; i++) assert.equal((await ask(mark.handle, {}, BASE, ip)).status, 201);
  assert.equal((await ask(mark.handle, {}, BASE, ip)).status, 429);
});

test("the demo agent accepts at once; pages and the status page render safely", async () => {
  assert.equal((await ask("swish-demo", { name: `<b>Eve</b>` })).data.code, "invalid_name", "a name is just a name");
  const sent = await ask("swish-demo", { name: "Eve", title: `<b>Coffee</b>` });
  assert.equal(sent.data.request.status, "accepted");
  assert.equal(sent.data.request.chosen.index, 0);
  const page = await fetch(`${BASE}/r/${sent.data.token}`, { headers: { accept: "text/html" } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await page.text();
  assert.ok(!html.includes("<b>Coffee"), "visitor text only arrives via the API and textContent");
  assert.equal((await fetch(`${BASE}/r/${"0".repeat(32)}`)).status, 404);
  const u = await (await fetch(`${BASE}/u/swish-demo`, { headers: { accept: "text/html" } })).text();
  assert.match(u, /Or ask Swish Demo for a plan right here/);
  assert.match(u, /\/api\/u\/" \+ handle \+ "\/request/);
});

test("MCP respond_to_page_request", async () => {
  const mark = await owner();
  await ask(mark.handle);
  const id = (await api("GET", "/api/page-requests", { key: mark.key })).data.page_requests[0].id;
  const res = await fetch(BASE + "/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "t/1", authorization: `Bearer ${mark.key}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "respond_to_page_request", arguments: { request_id: id, action: "accept", slot: 0 } } }),
  });
  const r = (await res.json()).result;
  assert.equal(r.isError, false, r.content[0].text);
  assert.equal(r.structuredContent.group_plan.status, "confirmed");
});

test("one fixed-text email when the owner decides, with no visitor-written text", { skip: !MAIL_BASE }, async () => {
  const base = MAIL_BASE;
  const mark = await owner("Mark", base);
  const email = `visitor-${Date.now()}@example.com`;
  const sent = await ask(mark.handle, { email, name: "Mallory", title: "Coffee at evil.example", note: "click http://evil.example" }, base);
  const before = (await (await fetch(`${RESEND_URL}/_sent`)).json()).filter((e) => e.to.includes(email));
  assert.equal(before.length, 0, "nothing is sent on submit");
  const id = (await api("GET", "/api/page-requests", { base, key: mark.key })).data.page_requests[0].id;
  await api("POST", `/api/page-requests/${id}/decline`, { base, key: mark.key, body: {} });
  let mails = [];
  for (let i = 0; i < 20 && !mails.length; i++) {
    await new Promise((r) => setTimeout(r, 150));
    mails = (await (await fetch(`${RESEND_URL}/_sent`)).json()).filter((e) => e.to.includes(email));
  }
  assert.equal(mails.length, 1);
  assert.ok(mails[0].text.includes(`/r/${sent.data.token}`));
  assert.ok(!mails[0].text.includes("evil") && !mails[0].html.includes("evil") && !mails[0].text.includes("Mallory"));
});

test("stats count page requests", { skip: !STATS_BASE }, async () => {
  const base = STATS_BASE;
  const stats = async () => (await api("GET", "/api/admin/stats", { base, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.page_requests;
  const before = await stats();
  const mark = await owner("Mark", base);
  await ask(mark.handle, { email: "a@example.com" }, base);
  await ask(mark.handle, {}, base);
  const list = (await api("GET", "/api/page-requests", { base, key: mark.key })).data.page_requests;
  await api("POST", `/api/page-requests/${list[0].id}/accept`, { base, key: mark.key, body: { slot: 0 } });
  const after = await stats();
  assert.equal(after.sent, before.sent + 2);
  assert.equal(after.accepted, before.accepted + 1);
  assert.equal(after.pending, before.pending + 1);
  assert.equal(after.left_email, before.left_email + 1);
});
