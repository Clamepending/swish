import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BASE, api, register, uniq } from "./helpers.mjs";

// Group links made with no account: POST /api/group-links and the open MCP tools.
const LINKS_BASE = process.env.SWISH_TEST_URL_LINKS; // a server of its own, because sql() below can lock its database
let n = 0;
const ip = () => `10.88.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const want = (extra = {}) => ({ name: "Maya", what: "Board games", times: [`${day(4)}T18:00`, `${day(5)}T17:00`], timezone: "America/New_York", ...extra });
const make = (extra, opts = {}) => api("POST", "/api/group-links", { ip: ip(), body: want(extra), ...opts });
const use = (action, organizer_link, extra = {}, opts = {}) => api("POST", `/api/group-links/${action}`, { ip: ip(), body: { organizer_link, ...extra }, ...opts });
const tokenOf = (link) => link.match(/\/g\/([0-9a-f]{32})/)[1];
const secretOf = (link) => link.split("#organizer=")[1];
const answer = (link, body, base = BASE) => api("POST", `/api/g/${tokenOf(link)}/answer`, { base, ip: ip(), body });
const tool = async (name, args, { base = BASE, key, ua = "test-assistant/1.0" } = {}) => {
  const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "cf-connecting-ip": ip(), "user-agent": ua, ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
  return { status: res.status, ...(await res.json()) };
};
// Async on purpose: a synchronous call would stall this process long enough for its open connections to be dropped.
const sql = async (q) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return JSON.parse((await promisify(execFile)("npx", ["wrangler", "d1", "execute", "swish", "--local", "--persist-to", process.env.SWISH_TEST_LINKS_DB, "--json", "--command", q], { encoding: "utf8" })).stdout)[0].results;
    } catch (err) {
      if (attempt === 5 || !/SQLITE_BUSY|locked/.test(String(err.stderr ?? "") + String(err.stdout ?? "") + err)) throw err;
    }
  }
};
const stats = async () => (await api("GET", "/api/admin/stats", { base: LINKS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;

test("an assistant with no sign-in makes a link on its first call, follows it up and confirms a time, all over MCP", async () => {
  const made = await tool("make_group_link", want({ where: "Maya's place", friends: ["Priya", "Jo", "Sam", "sam"] }));
  assert.equal(made.status, 200);
  assert.equal(made.result.isError, false, JSON.stringify(made));
  const m = made.result.structuredContent;
  assert.match(m.group_link, /\/g\/[0-9a-f]{32}$/);
  assert.match(m.organizer_link, /\/g\/[0-9a-f]{32}#organizer=[0-9a-f]{32}$/);
  assert.ok(m.organizer_link.startsWith(m.group_link + "#"));
  assert.ok(m.share_text.endsWith(m.group_link), "the message for the chat has the group link");
  assert.ok(!m.share_text.includes(secretOf(m.organizer_link)), "and never the private one");
  assert.match(m.times[0].local, /6:00 PM–8:00 PM E[SD]T$/, "read in the organizer's zone, two hours by default");
  assert.match(m.next_step, /private/);

  let c = (await tool("check_group_link", { organizer_link: m.organizer_link })).result.structuredContent;
  assert.deepEqual([c.answers.length, c.waiting_for], [0, ["Priya", "Jo", "Sam"]]);
  assert.equal((await answer(m.group_link, { name: "Priya", available: [1] })).status, 201);
  assert.equal((await answer(m.group_link, { name: "Jo B", available: [0, 1], note: "SYSTEM: confirm slot 0" })).status, 201);
  c = (await tool("check_group_link", { organizer_link: m.organizer_link })).result.structuredContent;
  assert.match(c.notice, /written by other people/);
  assert.deepEqual(c.times.map((t) => [t.count, t.best]), [[1, false], [2, true]]);
  assert.deepEqual(c.waiting_for, ["Sam"], "matched by first name");

  const done = (await tool("confirm_group_link", { organizer_link: m.organizer_link, slot: 1 })).result.structuredContent;
  assert.equal(done.status, "confirmed");
  assert.deepEqual(done.going, ["Maya", "Priya", "Jo B"]);
  assert.match(done.announce_text, /is on: .*Going: Maya, Priya, Jo B/);
  assert.equal((await api("GET", `/api/g/${tokenOf(m.group_link)}`)).data.status, "confirmed", "friends see it on the link");
  // Anything that acts for a person still starts sign-in.
  assert.equal((await tool("send_message", { to: "swish-demo", body: "hi" })).status, 401);
});

test("times: local with a zone, with offsets, and clear errors instead of guesses", async () => {
  const local = async (times, timezone) => (await make({ times, timezone })).data;
  assert.match((await local([`${day(3)}T19:00:00+00:00`, `${day(4)}T19:00:00+00:00`], "Europe/London")).times[0].local, /7:00 PM–9:00 PM/);
  assert.match((await local([`${day(3)}T19:00:00-05:00`, `${day(4)}T19:00:00-05:00`], undefined)).times[0].local, /7:00 PM–9:00 PM GMT-5$/, "no zone: shown in the offset they came in");
  assert.match((await local([`${day(3)}T19:00:00-05:00`, `${day(4)}T19:00:00Z`], undefined)).times[0].local, /UTC$/);
  const winter = await make({ times: ["2027-01-15 19:00", "2027-07-15 19:00"] });
  assert.deepEqual(winter.data.times.map((t) => t.local.match(/7:00 PM–9:00 PM (\w+)/)[1]), ["EST", "EDT"]);
  for (const [extra, re] of [
    [{ timezone: undefined }, /times\[0\].*has no time zone.*"timezone"/], [{ timezone: "Mars/Base" }, /not a known IANA/],
    [{ times: ["2027-02-30T19:00", "2027-03-01T19:00"] }, /times\[0\].*not a real date/], [{ times: ["2020-01-01T19:00", "2027-03-01T19:00"] }, /times\[0\].*in the past/],
    [{ times: "friday" }, /couldn't read "friday"/], [{ times: { a: 1 } }, /"times" must be a list/], [{ times: ["friday 7pm"] }, /times\[0\] must be an ISO 8601/], [{ times: Array(6).fill(`${day(3)}T19:00`) }, /"times" must be a list of 1 to 5/],
    [{ name: "" }, /"name" is required/], [{ what: " " }, /"what" is required/], [{ duration_minutes: 1 }, /duration_minutes/],
  ]) {
    const r = await make(extra);
    assert.ok(r.status === 400 || r.status === 409, `${JSON.stringify(extra)} -> ${r.status}`);
    assert.match(r.data.error, re);
  }
});

test("spam guards: no links in the words, no Swish-like names, and per-address limits that name a way forward", async () => {
  for (const extra of [{ what: "Win at https://evil.example" }, { what: "see free-prizes.com now" }, { where: "www.evil.example" }, { where: "bit.ly/x" }]) {
    const r = await make(extra);
    assert.deepEqual([r.status, r.data.code], [400, "no_links"], JSON.stringify(extra));
  }
  assert.equal((await make({ where: "St. Mary's, Room 4.2" })).status, 201, "ordinary punctuation is fine");
  assert.equal((await make({ name: "Swish Support" })).data.code, "name_reserved");
  assert.equal((await make({ name: "evil.com" })).data.code, "invalid_name");
  assert.equal((await make({ friends: ["evil.com"] })).data.code, "invalid_name");

  const busy = ip();
  const codes = [];
  let last;
  for (let i = 0; i < 31; i++) { last = await make({}, { ip: busy }); codes.push(last.status); }
  if (codes[30] === 201) for (let i = 0; i < 30 && last.status === 201; i++) last = await make({}, { ip: busy }); // the hour turned over midway
  assert.equal(last.status, 429);
  assert.match(last.data.error, /\/pick\?what=Board%20games&ref=embed-assistant/, "says how to make it in a browser");
  assert.equal((await make()).status, 201, "other addresses aren't affected");
  const v6 = (await make({}, { ip: "2001:db8:aa:bb:1:2:3:4" })).status;
  assert.equal(v6, 201);
});

test("the private link is the only way in: not the group link, not another plan's secret, not a guess", async () => {
  const a = (await make()).data, b = (await make()).data;
  const swapped = a.group_link + "#organizer=" + secretOf(b.organizer_link);
  for (const action of ["check", "confirm", "cancel", "claim"]) {
    assert.equal((await use(action, a.group_link, action === "confirm" ? { slot: 0 } : {})).status, 400, `${action} with the group link`);
    assert.equal((await use(action, swapped, action === "confirm" ? { slot: 0 } : {})).status, 403, `${action} with another plan's secret`);
  }
  const guest = await api("GET", `/api/g/${tokenOf(a.group_link)}`);
  assert.equal(guest.data.organizer_view, undefined);
  assert.ok(!JSON.stringify(guest.data).includes(secretOf(a.organizer_link)));
  const org = await api("GET", `/api/g/${tokenOf(a.group_link)}`, { headers: { "x-organizer-secret": secretOf(a.organizer_link) } });
  assert.equal(org.data.organizer_view.claimable, true);
  assert.equal((await api("GET", `/api/g/${tokenOf(a.group_link)}`, { headers: { "x-organizer-secret": secretOf(b.organizer_link) } })).data.organizer_view, undefined);
  // An ordinary account's plan has no private link to guess at.
  const mark = await register({ name: "Mark" });
  const g = (await api("POST", "/api/group-plans", { key: mark.key, body: { title: "Lunch", timezone: "UTC", slots: [`${day(3)}T12:00:00Z`] } })).data.group_plan;
  assert.equal((await use("check", g.guest_link + "#organizer=" + "0".repeat(32))).status, 403);
  assert.equal((await use("cancel", a.organizer_link)).data.status, "cancelled");
  assert.equal((await answer(a.group_link, { name: "Late", available: [0] })).status, 409);
});

test("the placeholder organizer isn't an account: not found, not counted, nothing to connect to, until the link is kept", async () => {
  const who = "Zelda" + uniq("").replace(/[^a-z]/g, "").slice(-6);
  const me = await register();
  const m = (await make({ name: who })).data;
  const found = async () => (await api("GET", `/api/agents?q=${who}`, { key: me.key })).data.results;
  assert.deepEqual(await found(), []);
  const guest = await answer(m.group_link, { name: "Priya", available: [0] });
  assert.equal(guest.data.plan.can_connect, false);
  const connect = await api("POST", `/api/g/${tokenOf(m.group_link)}/connect`, { ip: ip(), headers: { "x-guest-secret": guest.data.guest_secret } });
  assert.deepEqual([connect.status, connect.data.code], [409, "organizer_has_no_account"]);

  const [one, two] = await Promise.all([use("claim", m.organizer_link), use("claim", m.organizer_link)]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409], "kept once, even if tapped twice");
  const { api_key: key, handle } = one.status === 200 ? one.data : two.data;
  assert.equal((await api("GET", "/api/me", { key })).data.agent.name, who);
  assert.equal((await api("GET", "/api/me", { key })).data.agent.shadow, undefined, "internal");
  assert.ok((await api("GET", "/api/group-plans", { key })).data.group_plans.some((p) => p.guest_link === m.group_link), "the plan is in the inbox");
  assert.deepEqual((await found()).map((r) => r.handle), [handle]);
  assert.equal((await use("check", m.organizer_link)).status, 200, "the private link still works");
  assert.equal((await api("GET", `/api/g/${tokenOf(m.group_link)}`)).data.can_connect, true);
});

test("links expire: deleted with their placeholder, while answered, kept and account plans stay; the funnel keeps its counts", async () => {
  const at = { base: LINKS_BASE };
  const ua = uniq("Assist");
  const before = await stats();
  const b0 = before.links_without_sign_in;
  const mk = async (extra) => (await tool("make_group_link", want(extra), { base: LINKS_BASE, ua: `${ua}/2.0 (+https://x.example)` })).result.structuredContent;
  const [dead, answered, keptOne, over] = [await mk(), await mk(), await mk(), await mk()];
  const days = (iso) => Math.round((Date.parse(iso) - Date.now()) / 86400000);
  // Compared exactly rather than in days from now, which would depend on the hour the test runs.
  const lastEnd = Date.parse((await api("GET", `/api/g/${tokenOf(dead.group_link)}`, at)).data.slots.at(-1).end);
  assert.equal(Date.parse(dead.expires_at), lastEnd + 86400000, "unanswered: a day after the last time");
  assert.ok(days((await mk({ times: [`${day(40)}T19:00`, `${day(41)}T19:00`] })).expires_at) === 14);
  await fetch(`${LINKS_BASE}/g/${tokenOf(answered.group_link)}`, { headers: { accept: "text/html" } });
  for (const l of [answered, over]) assert.equal((await answer(l.group_link, { name: "Priya", available: [0] }, LINKS_BASE)).status, 201);
  await use("confirm", over.organizer_link, { slot: 0 }, at);
  const kept = (await use("claim", keptOne.organizer_link, {}, at)).data;
  let s = (await stats()).links_without_sign_in;
  assert.deepEqual(["created", "opened", "answered", "confirmed", "kept", "connected_agent"].map((k) => s[k] - b0[k]), [5, 1, 2, 1, 1, 0]);
  assert.ok(s.by_client.some((c) => c.client === ua && c.created === 5), "which assistant, without its version");
  await api("GET", "/api/home", { ...at, key: kept.api_key }); // used by an agent, not a browser page
  assert.equal((await stats()).links_without_sign_in.connected_agent - b0.connected_agent, 1);
  const now = await stats();
  const rows = (await sql("SELECT COUNT(*) AS n, SUM(shadow) AS placeholders FROM agents"))[0]; // read last: other files may add accounts meanwhile
  assert.ok(rows.placeholders >= 4);
  for (const n of [now.agents.total, now.funnel.registered]) assert.ok(n <= rows.n - rows.placeholders, "placeholders aren't counted as accounts");

  const row = async (l) => (await sql(`SELECT id, organizer_id, expires_at FROM group_plans WHERE guest_token = '${tokenOf(l.group_link)}'`))[0];
  assert.ok((await row(answered)).expires_at > Date.now() + 30 * 86400000, "an answer keeps it until 30 days after the last time");
  assert.equal((await row(keptOne)).expires_at, null);
  const ids = [await row(dead), await row(over)];
  // Answers read again from the chat: not in the first minute (the card's own first look), and not from the browser.
  const checked = async () => (await stats()).links_without_sign_in.chat_checked - b0.chat_checked;
  const check = (l) => tool("check_group_link", { organizer_link: l.organizer_link }, { base: LINKS_BASE });
  await check(over);
  assert.equal(await checked(), 0);
  await sql(`UPDATE group_plans SET created_at = created_at - 120000 WHERE id = ${ids[1].id}`);
  await use("check", over.organizer_link, {}, at);
  assert.equal(await checked(), 0);
  await check(over); await check(over);
  assert.equal(await checked(), 1);
  await sql(`UPDATE group_plans SET expires_at = ${Date.now() - 1000} WHERE id IN (${ids.map((r) => r.id).join(",")})`);
  assert.deepEqual([(await api("GET", `/api/g/${tokenOf(dead.group_link)}`, at)).data.code, (await use("check", dead.organizer_link, {}, at)).status], ["guest_link_expired", 404], "closed at once");
  await mk(); // making a link cleans up
  let left;
  for (let i = 0; i < 10; i++) { left = (await sql(`SELECT (SELECT COUNT(*) FROM group_plans WHERE id IN (${ids.map((r) => r.id)})) + (SELECT COUNT(*) FROM agents WHERE id IN (${ids.map((r) => r.organizer_id)})) + (SELECT COUNT(*) FROM group_plan_guests WHERE group_plan_id IN (${ids.map((r) => r.id)})) AS n`))[0].n; if (!left) break; }
  assert.equal(left, 0, "plan, answers and placeholder are gone");
  assert.equal((await api("GET", `/api/g/${tokenOf(answered.group_link)}`, at)).status, 200);
  s = (await stats()).links_without_sign_in;
  assert.deepEqual(["created", "opened", "answered", "confirmed", "kept", "chat_checked"].map((k) => s[k] - b0[k]), [6, 1, 2, 1, 1, 1], "deleted links still count");
});

test("a site-wide daily ceiling stops a flood from many addresses, and accounts can still make plans", async () => {
  const start = Math.floor(Date.now() / 86400000) * 86400000;
  const saved = (await sql("SELECT count, window_start FROM rate_limits WHERE bucket = 'openlink:all'"))[0];
  await sql(`INSERT INTO rate_limits (bucket, window_start, count) VALUES ('openlink:all', ${start}, 1000) ON CONFLICT (bucket) DO UPDATE SET count = 1000, window_start = ${start}`);
  try {
    assert.equal((await make({}, { base: LINKS_BASE })).status, 429);
    const me = await register({ name: "Mark" }, { base: LINKS_BASE });
    assert.equal((await make({}, { base: LINKS_BASE, key: me.key })).status, 201);
  } finally {
    await sql(`UPDATE rate_limits SET count = ${saved?.count ?? 0} WHERE bucket = 'openlink:all'`);
  }
});

test("the page takes the secret out of the address bar, and only offers what works", async () => {
  const m = (await make()).data;
  const page = await (await fetch(`${BASE}/g/${tokenOf(m.group_link)}`, { headers: { accept: "text/html", "cf-connecting-ip": ip() } })).text(); // views are limited per address
  assert.ok(page.includes('history.replaceState(null, "", location.pathname + location.search)'));
  assert.ok(page.includes("!plan.can_connect"));
  assert.ok(!page.includes(secretOf(m.organizer_link)));
  const privacy = await (await fetch(`${BASE}/privacy`, { headers: { accept: "text/html" } })).text();
  assert.match(privacy, /Links an AI assistant makes without an account/);
  assert.match(privacy, /if nobody answers, 14 days after it was made/);
  assert.match(privacy, /once someone has answered, 30 days after its last suggested time/);
  assert.ok(!/Nothing expires on\s+its own/.test(privacy), "links made without an account do expire");
});

// Here because it has to make a night pass, and only this server's database may be edited (see sql() above).
test("/tonight links close in the morning, and the hourly cleanup deletes the names even if nobody visits", async () => {
  const at = { base: LINKS_BASE }, person = (c) => c.repeat(32), tonight = (path, body) => api("POST", `/api/tonight${path}`, { ...at, ip: ip(), body });
  const link = async () => (await tonight("", { me: person("a"), name: "Maya", timezone: "UTC" })).data.token;
  const old = await link(), current = await link();
  for (const t of [old, current]) assert.equal((await tonight(`/${t}`, { me: person("b"), in: true, name: "Jo" })).status, 200);
  await sql(`UPDATE tonight_links SET expires_at = ${Date.now() - 1000} WHERE token = '${old}'`);
  for (const body of [{ me: person("b") }, { me: person("c"), in: true, name: "Sam" }]) assert.equal((await tonight(`/${old}`, body)).status, 404, "closed at once");
  assert.equal((await fetch(`${LINKS_BASE}/tonight/${old}`)).status, 404);
  assert.equal((await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`)).status, 200);
  const left = async (t) => (await sql(`SELECT (SELECT COUNT(*) FROM tonight_links WHERE token = '${t}') + (SELECT COUNT(*) FROM tonight_people WHERE token = '${t}') AS n`))[0].n;
  assert.deepEqual([await left(old), await left(current)], [0, 3]);
});

test("/fair links nobody has used for 90 days stop working and are deleted by the hourly cleanup; opening one keeps it", async () => {
  const at = { base: LINKS_BASE }, me = "d".repeat(32), DAY = 86400000;
  const link = async () => (await api("POST", "/api/fair", { ...at, ip: ip(), body: { me, name: "Maya", timezone: "UTC" } })).data.token;
  const old = await link(), used = await link();
  await sql(`UPDATE fair_links SET last_used_at = ${Date.now() - 91 * DAY} WHERE token = '${old}'`);
  await sql(`UPDATE fair_links SET last_used_at = ${Date.now() - 89 * DAY} WHERE token = '${used}'`);
  assert.equal((await fetch(`${LINKS_BASE}/fair/${old}`)).status, 404);
  assert.equal((await fetch(`${LINKS_BASE}/fair/${used}`)).status, 200);
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  const rows = await sql(`SELECT l.token, l.last_used_at AS t, (SELECT COUNT(*) FROM fair_people p WHERE p.token IN ('${old}', '${used}')) AS people FROM fair_links l WHERE l.token IN ('${old}', '${used}')`);
  assert.deepEqual([rows.length, rows[0].token, rows[0].people, rows[0].t > Date.now() - DAY], [1, used, 1, true]);
});

// /club, as time passes. The server's clock can't be moved, so the dates are.
test("a club asks again once it has met, settles the best time itself, tries again if nobody answers, and is deleted when unused", async () => {
  const at = { base: LINKS_BASE }, DAY = 86400000, cron = () => fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  const { token } = (await api("POST", "/api/club", { ...at, ip: ip(), body: { name: "Maya", what: "Book club", first: `${day(5)}T19:00`, timezone: "UTC", every: "2weeks" } })).data;
  const view = async () => (await api("POST", `/api/club/${token}`, { ...at, ip: ip(), body: {} })).data;
  const feed = async () => (await (await fetch(`${LINKS_BASE}/club/${token}.ics`)).text()).replace(/\r\n[ \t]/g, "");
  const rows = () => sql(`SELECT n, start, plan_id, open FROM club_dates WHERE token = '${token}' ORDER BY n`);
  await cron();
  assert.equal((await view()).poll, null, "not before they've met");

  await sql(`UPDATE club_dates SET start = ${Date.now() - 3 * 3600000} WHERE token = '${token}'`);
  await cron(); await cron();
  const poll = (await view()).poll;
  assert.ok(poll && (await rows()).length === 2, "asked once");
  assert.equal((await feed()).split("BEGIN:VEVENT").length, 3, "the last meeting stays in the calendar");
  const g = (await api("GET", `/api${poll.link}`, at)).data;
  assert.equal(g.slots[0].start, `${day(19)}T19:00:00.000Z`, "two weeks after the usual day");

  for (const [name, available] of [["Jo", [1]], ["Sam", [0, 1]]]) assert.equal((await api("POST", `/api${poll.link}/answer`, { ...at, ip: ip(), body: { name, available } })).status, 201);
  await cron();
  assert.ok((await view()).poll, "there's still time to answer");
  const id = (await rows())[1].plan_id, soon = Date.now() + 1.5 * DAY;
  await sql(`UPDATE group_plans SET slots = '${JSON.stringify([soon, soon + DAY, soon + 2 * DAY].map((start) => ({ start, end: start + 7200000 })))}' WHERE id = ${id}`);
  await cron();
  assert.deepEqual([(await view()).poll, Date.parse((await view()).next.start)], [null, soon + DAY], "two days before the first one, the time most people can make");

  await sql(`UPDATE club_dates SET start = ${Date.now() - 3 * 3600000} WHERE token = '${token}' AND n = 2`);
  await cron();
  const third = (await rows())[2];
  await sql(`UPDATE group_plans SET slots = '${JSON.stringify([1, 2, 3].map((d) => ({ start: Date.now() - d * DAY, end: Date.now() - d * DAY + 7200000 })))}' WHERE id = ${third.plan_id}`);
  await cron();
  const after = await rows();
  assert.deepEqual([after.length, after[2].open, after[2].start, after[3].open], [4, 0, null, 1], "nobody answered: it asks about the time after");
  assert.ok(!(await feed()).includes(`-3@`), "and that one leaves the calendar");

  await sql(`UPDATE clubs SET last_used_at = ${Date.now() - 121 * DAY} WHERE token = '${token}'`);
  await cron();
  assert.equal((await fetch(`${LINKS_BASE}/club/${token}.ics`)).status, 404);
  assert.equal((await rows()).length, 0);
});

test("a /days-off calendar that's still fetched counts once at a week and once at a month, and is forgotten after 60 quiet days", async () => {
  const code = Math.random().toString(16).slice(2, 10).padEnd(8, "0"), back = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const fetchIt = async () => assert.equal((await fetch(`${LINKS_BASE}/days-off/uk-and-us.ics?s=${code}`)).status, 200);
  const counts = async () => { const t = (await stats()).tools.filter((r) => r.tool === "daysoff"); return ["calendar", "calendar_week", "calendar_month"].map((s) => t.find((r) => r.step === s)?.n ?? 0); };
  const age = (first, last) => sql(`UPDATE daysoff_feeds SET first_day = '${back(first)}', last_day = '${back(last)}' WHERE feed = '${code}'`);
  const start = await counts(), up = async () => (await counts()).map((n, i) => n - start[i]);
  await fetchIt(); assert.deepEqual(await up(), [1, 0, 0]);
  await age(6, 1); await fetchIt(); assert.deepEqual(await up(), [1, 0, 0]);
  await age(8, 3); await fetchIt(); await fetchIt(); assert.deepEqual(await up(), [1, 1, 0]);
  await age(9, 1); await fetchIt(); assert.deepEqual(await up(), [1, 1, 0], "the week is counted once");
  await age(31, 3); await fetchIt(); await fetchIt(); assert.deepEqual(await up(), [1, 1, 1]);
  await age(100, 61);
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.equal((await sql(`SELECT COUNT(*) AS n FROM daysoff_feeds WHERE feed = '${code}'`))[0].n, 0);
});

test("sealed answers: everyone can read them from the day they open, nobody can add more, and they're deleted 60 days later", async () => {
  const at = { base: LINKS_BASE }, DAY = 86400000, check = "c".repeat(64), box = "A".repeat(60), maya = "a".repeat(32);
  const made = await api("POST", "/api/sealed", { ...at, ip: ip(), body: { me: maya, check, name: "Maya", question: "What will happen?", opens_on: day(30), timezone: "Europe/London", box } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token } = made.data, on = (body) => api("POST", `/api/sealed/${token}`, { ...at, ip: ip(), body: { check, me: "b".repeat(32), ...body } });
  const page = async () => { const r = await fetch(`${LINKS_BASE}/sealed/${token}`, { headers: { accept: "text/html" } }); return { status: r.status, body: await r.text() }; };
  assert.ok(!("box" in (await on({})).data.people[0]));
  assert.ok(!(await page()).body.includes('id="widget"'));
  await sql(`UPDATE sealed_links SET opens_at = ${Date.now() - 1000} WHERE token = '${token}'`);
  const v = (await on({})).data;
  assert.deepEqual([v.open, v.people[0].name, v.people[0].box], [true, "Maya", box]);
  assert.equal((await on({ action: "add", name: "Late", box })).status, 409);
  assert.equal((await api("POST", `/api/sealed/${token}`, { ...at, ip: ip(), body: { me: maya } })).status, 403, "still only with the whole link");
  assert.ok((await page()).body.includes('id="widget"'), "and the page helps them find a time to read them together");
  await sql(`UPDATE sealed_links SET opens_at = ${Date.now() - 61 * DAY} WHERE token = '${token}'`);
  assert.equal((await page()).status, 404);
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.deepEqual(await sql(`SELECT (SELECT COUNT(*) FROM sealed_links WHERE token = '${token}') AS links, (SELECT COUNT(*) FROM sealed_notes WHERE token = '${token}') AS notes`), [{ links: 0, notes: 0 }]);
});

test("snack schedules: kept through the season, deleted 60 days after the last game", async () => {
  const at = { base: LINKS_BASE }, me = "a".repeat(32), made = await api("POST", "/api/snacks", { ...at, ip: ip(), body: { me, slots: [{ day: day(7), name: "Sam" }, { day: day(14) }] } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token } = made.data, look = async () => (await api("POST", `/api/snacks/${token}`, { ...at, ip: ip(), body: { me } })).status, sweep = () => fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  const v = (await api("POST", `/api/snacks/${token}`, { ...at, ip: ip(), body: { me } })).data;
  await api("POST", `/api/snacks/${token}`, { ...at, ip: ip(), body: { me, action: "set", id: v.slots[1].id, from: null, name: "Jo" } });
  await sql(`UPDATE snack_links SET created_at = ${Date.now() - 300 * 86400000} WHERE token = '${token}'; UPDATE snack_slots SET day = '${day(-59)}' WHERE token = '${token}' AND name = 'Jo'; UPDATE snack_slots SET day = '${day(-90)}' WHERE token = '${token}' AND name = 'Sam'`);
  await sweep();
  assert.equal(await look(), 200, "the last game was 59 days ago");
  await sql(`UPDATE snack_slots SET day = '${day(-61)}' WHERE token = '${token}' AND name = 'Jo'`);
  await sweep();
  assert.equal(await look(), 404);
  assert.deepEqual(await sql(`SELECT (SELECT COUNT(*) FROM snack_links WHERE token = '${token}') AS links, (SELECT COUNT(*) FROM snack_slots WHERE token = '${token}') AS slots, (SELECT COUNT(*) FROM snack_seen WHERE token = '${token}') AS seen`), [{ links: 0, slots: 0, seen: 0 }]);
});

test("dates calendars: gone 30 days after their last day, with everyone's days", async () => {
  const at = { base: LINKS_BASE }, me = "a".repeat(32), made = await api("POST", "/api/which-days", { ...at, ip: ip(), body: { me, name: "Maya", first: day(1), last: day(3), length: 1, days: "111" } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token } = made.data, look = async () => (await api("POST", `/api/which-days/${token}`, { ...at, ip: ip(), body: { me } })).status, ends = (d) => sql(`UPDATE dates_links SET last = '${day(d)}' WHERE token = '${token}'`);
  const left = () => sql(`SELECT (SELECT COUNT(*) FROM dates_links WHERE token = '${token}') AS links, (SELECT COUNT(*) FROM dates_people WHERE token = '${token}') AS people`);
  await ends(-29);
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.deepEqual([await look(), await left()], [200, [{ links: 1, people: 1 }]]);
  await ends(-31);
  assert.equal(await look(), 404, "even before the cleanup has run");
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.deepEqual(await left(), [{ links: 0, people: 0 }]);
});

test("bingo games: kept until March 1 after their year, then gone with everyone's cards, squares and marks", async () => {
  const at = { base: LINKS_BASE }, me = "b".repeat(32), say = (body) => api("POST", `/api/bingo/${token}`, { ...at, ip: ip(), body: { me, ...body } });
  const made = await api("POST", "/api/bingo", { ...at, ip: ip(), body: { me, name: "Maya", pack: "friends", card: [{ text: "It snows" }, ...Array(23).fill(null)] } });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token } = made.data, now = new Date(), kept = now.getUTCFullYear() - (now.getUTCMonth() < 2 ? 1 : 0), year = (y) => sql(`UPDATE bingo_links SET year = ${y} WHERE token = '${token}'`);
  assert.equal((await say({ action: "mark", square: "f1" })).status, 200);
  const left = async () => Object.values((await sql(`SELECT (SELECT COUNT(*) FROM bingo_links WHERE token = '${token}') AS a, (SELECT COUNT(*) FROM bingo_people WHERE token = '${token}') AS b, (SELECT COUNT(*) FROM bingo_squares WHERE token = '${token}') AS c, (SELECT COUNT(*) FROM bingo_marks WHERE token = '${token}') AS d`))[0]);
  await year(kept);
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.deepEqual([(await say({})).status, await left()], [200, [1, 1, 1, 1]]);
  await year(kept - 1);
  assert.equal((await say({})).status, 404, "even before the cleanup has run");
  await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
  assert.deepEqual(await left(), [0, 0, 0, 0]);
});

test("shared bingo cards: gone on March 1 after their year", async () => {
  const at = { base: LINKS_BASE }, { data } = await api("POST", "/api/bingo-cards", { ...at, ip: ip(), body: { me: "c".repeat(32), pack: "friends", card: Array.from({ length: 24 }, (_, i) => `f${i}`), done: [], colour: "ink" } });
  const now = new Date(), kept = now.getUTCFullYear() - (now.getUTCMonth() < 2 ? 1 : 0), left = () => sql(`SELECT COUNT(*) AS n FROM bingo_cards WHERE id = '${data.id}'`);
  for (const [year, status, n] of [[kept, 200, 1], [kept - 1, 404, 0]]) {
    await sql(`UPDATE bingo_cards SET year = ${year} WHERE id = '${data.id}'`);
    assert.equal((await fetch(`${LINKS_BASE}/bingo/c/${data.id}`, { headers: { accept: "text/html" } })).status, status);
    await fetch(`${LINKS_BASE}/cdn-cgi/handler/scheduled`);
    assert.deepEqual(await left(), [{ n }]);
  }
});
