import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BASE, STATS_BASE, api } from "./helpers.mjs";
import { qrMatrix } from "../src/qr.ts";

// /notice: a printed page with a QR code to an ordinary group link. The people who scan it are strangers to each other, so only
// whoever made it sees names.
let n = 0;
const ip = () => `10.96.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const at = (d, h = 19) => `${new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)}T${h}:00`;
const get = async (path, base = BASE, headers = { accept: "text/html" }) => { const r = await fetch(base + path, { headers: { "cf-connecting-ip": ip(), ...headers }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
async function make(body = {}, base = BASE) {
  const r = await api("POST", "/api/group-links", { base, ip: ip(), headers: { "x-swish-client": "notice" }, body: { name: "Residents' group", what: "Building meeting: which evening?", times: [at(20), at(21), at(27, 18)], timezone: "America/New_York", ...body } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const [, token, secret] = r.data.organizer_link.match(/\/g\/([0-9a-f]{32})#organizer=([0-9a-f]{32})$/);
  return { ...r.data, token, secret };
}
const answer = (token, name, available, base = BASE, note) => api("POST", `/api/g/${token}/answer`, { base, ip: ip(), body: { name, ...(available ? { available } : { decline: true }), ...(note ? { note } : {}) } });
const sheetOf = (html) => html.match(/<article[\s\S]*<\/article>/)[0];
// The code as drawn: one square per "M<x> <y>h1v1h-1z", with four empty modules around it.
function drawn(sheet) {
  const q = Array.from({ length: 41 }, () => new Array(41).fill(false));
  for (const [, x, y] of sheet.match(/<path d="([^"]+)"/)[1].matchAll(/M(\d+) (\d+)h1v1h-1z/g)) q[y - 4][x - 4] = true;
  return q;
}

test("the page can be found, its script parses, and it says who sees what", async () => {
  const html = (await get("/notice")).body;
  assert.match(html, /<h1>[^<]*notice[^<]*<\/h1>/i);
  assert.ok(!html.includes("\u2014") && !/noindex/.test(html) && html.includes("og-notice.png"));
  for (const [, s] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.match(html, /Only you see names/);
  assert.equal((await fetch(BASE + "/og-notice.png")).headers.get("content-type"), "image/png");
  assert.ok((await get("/sitemap.xml")).body.includes("/notice</loc>"));
  assert.match((await get("/privacy")).body, /printed notice \(\/notice\)/);
  assert.ok((await get("/")).body.includes("/notice?ref=home"));
});

test("the sheet: the question, the times, a code that is the group link, and a short address to type", async () => {
  const { token, secret, group_link } = await make({ where: "Laundry room", what: "Meeting <b>& tea</b>: when?" });
  const page = await get(`/notice/${token}`), sheet = sheetOf(page.body);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.ok(!page.body.includes("\u2014") && !page.body.includes(secret));
  for (const [, s] of page.body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.ok(sheet.includes("Meeting &lt;b&gt;&amp; tea&lt;/b&gt;: when?") && sheet.includes("Laundry room") && sheet.includes("Residents&#39; group"), sheet.slice(0, 500));
  const day = (d) => new Date(`${at(d)}:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
  assert.deepEqual([...sheet.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1].replace(/\s/g, " ")), [`${day(20)}, 7:00 PM`, `${day(21)}, 7:00 PM`, `${day(27)}, 6:00 PM`]);
  assert.ok(sheet.includes(`take this down after ${day(27)}`));
  assert.deepEqual(drawn(sheet), qrMatrix(`${group_link}?ref=notice`, "M"));
  const code = `${token.slice(0, 4)}-${token.slice(4, 8)}`;
  assert.ok(sheet.replace(/<[^>]+>/g, "").includes(`/n/${code}`));
  for (const typed of [code, code.replace("-", ""), code.toUpperCase()]) {
    const r = await get(`/n/${typed}`);
    assert.deepEqual([r.status, new URL(r.headers.get("location")).pathname + new URL(r.headers.get("location")).search], [302, `/g/${token}?ref=typed`]);
  }
});

test("a short address only opens notices, and wrong ones say so", async () => {
  const other = await api("POST", "/api/group-links", { ip: ip(), body: { name: "Maya", what: "Dinner", times: [at(5)], timezone: "UTC" } }), token = other.data.group_link.split("/g/")[1];
  assert.equal((await get(`/n/${token.slice(0, 8)}`)).status, 404);
  assert.equal((await get(`/notice/${token}`)).status, 404, "an ordinary group link has no sheet");
  assert.equal((await get(`/notice/${"0".repeat(32)}`)).status, 404);
  assert.match((await get("/n/00000000")).body, /No notice has this code/);
  assert.equal((await get("/n/abc")).status, 404);
});

test("the code is exact: decoded once by two independent readers, and unchanged since", () => {
  const link = `https://swish.vibe-research.net/g/${"a1".repeat(16)}?ref=notice`, q = qrMatrix(link, "M");
  assert.equal(createHash("sha256").update(q.map((r) => r.map(Number).join("")).join("\n")).digest("hex"), "fa239d84ca8e3b5cb2d092acab30957f04598d5303bf264c81291d859e100a5e");
  assert.equal(qrMatrix("x".repeat(107), "M"), null);
  assert.ok(qrMatrix("x".repeat(106), "M") && qrMatrix("x".repeat(134)));
});

test("people who scan see how many, never who; whoever made it sees names and notes", async () => {
  const { token, secret, organizer_link } = await make();
  const first = await answer(token, "Zebedee", [0, 1], BASE, "Flat 9"), second = await answer(token, "Quillon", [1]);
  assert.equal((await answer(token, "Ottoline", null)).status, 201);
  assert.deepEqual([first.status, second.status], [201, 201]);
  const names = /Zebedee|Quillon|Ottoline|Flat 9/;
  assert.ok(!/Zebedee|Ottoline|Flat 9/.test(JSON.stringify(second.data)), "nor in the reply to an answer");
  const seen = (await api("GET", `/api/g/${token}`)).data;
  assert.ok(!names.test(JSON.stringify(seen)));
  assert.deepEqual([seen.notice, seen.answered, seen.answers, seen.can_connect, seen.slots.map((s) => [s.count, s.available])], [true, [], 3, false, [[1, []], [2, []], [0, []]]]);
  assert.ok(!names.test((await get(`/g/${token}`, BASE, { accept: "text/markdown" })).body));
  const mine = (await api("GET", `/api/g/${token}`, { headers: { "x-guest-secret": first.data.guest_secret } })).data;
  assert.deepEqual([mine.me.name, mine.me.note, mine.slots[1].available], ["Zebedee", "Flat 9", []], "their own answer, still not the others");
  const org = (await api("GET", `/api/g/${token}`, { headers: { "x-organizer-secret": secret } })).data;
  assert.deepEqual([org.slots[1].available, org.organizer_view.answers[0]], [["Zebedee", "Quillon"], { name: "Zebedee", response: "available", note: "Flat 9" }]);
  assert.equal(org.organizer.uses_agent, false);

  assert.equal((await api("POST", "/api/group-links/confirm", { ip: ip(), body: { organizer_link, slot: 1 } })).status, 200);
  const after = (await api("GET", `/api/g/${token}`)).data, ics = (await get(`/g/${token}.ics`)).body;
  assert.ok(!names.test(JSON.stringify(after)) && after.chosen.count === 2 && after.status === "confirmed");
  assert.ok(ics.includes("BEGIN:VEVENT") && !names.test(ics.replace(/\r\n[ \t]/g, "")));
  const told = (await api("GET", `/api/g/${token}`, { headers: { "x-organizer-secret": secret } })).data.organizer_view.announce_text;
  assert.ok(/is on: /.test(told) && !names.test(told), "the text to pass on names nobody either");
  const sheet = sheetOf((await get(`/notice/${token}`)).body);
  assert.ok(sheet.includes("It&#39;s on") && [...sheet.matchAll(/<li>/g)].length === 1, "printed again, it says the time that was picked");
});

test("an agent can't be connected through a notice, where joining would show it the names", async () => {
  const { token, organizer_link } = await make(), guest = await answer(token, "Zebedee", [0]);
  assert.equal((await api("POST", "/api/group-links/claim", { ip: ip(), body: { organizer_link } })).status, 200);
  assert.equal((await api("GET", `/api/g/${token}`)).data.can_connect, false);
  const r = await api("POST", `/api/g/${token}/connect`, { ip: ip(), headers: { "x-guest-secret": guest.data.guest_secret } });
  assert.deepEqual([r.status, r.data.code], [409, "notice_no_connect"]);
});

test("a notice lasts until its times are over, and takes a building's worth of answers", async () => {
  const { token, expires_at } = await make({ times: [at(40)] });
  const days = (Date.parse(expires_at) - Date.now()) / 86400000;
  assert.ok(days > 40 && days < 43, `${days} days`);
  const got = await Promise.all(Array.from({ length: 35 }, (_, i) => answer(token, `Person ${i}`, [0])));
  assert.deepEqual([...new Set(got.map((r) => r.status))], [201]);
  assert.equal((await api("GET", `/api/g/${token}`)).data.slots[0].count, 35);
});

test("counts: made, scans told apart from typed addresses, a third scan, and answers", async () => {
  const s = { base: STATS_BASE }, count = (step) => api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "notice", step } });
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.filter((r) => r.tool === "notice" && r.ref === "").map((r) => [r.step, r.n]));
  const before = await stats(), { token, secret } = await make({}, STATS_BASE);
  for (const step of ["home", "made", "printed"]) assert.equal((await count(step)).status, 204);
  for (const step of ["scanned", "third_scan", "answered"]) assert.equal((await count(step)).status, 400, "the server counts these itself");
  for (let i = 0; i < 4; i++) await get(`/g/${token}?ref=notice`, STATS_BASE);
  await get(`/g/${token}?ref=typed`, STATS_BASE);
  await get(`/g/${token}`, STATS_BASE);
  const a = await answer(token, "Jo", [0], STATS_BASE);
  await api("POST", `/api/g/${token}/answer`, { ...s, ip: ip(), headers: { "x-guest-secret": a.data.guest_secret }, body: { available: [1] } });
  const after = await stats();
  assert.deepEqual(Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)])), { home: 1, made: 1, printed: 1, scanned: 4, typed: 1, third_scan: 1, answered: 1 });
  assert.equal((await api("GET", `/api/g/${token}`, { ...s, headers: { "x-organizer-secret": secret } })).data.organizer_view.scans, 4);
  assert.equal("scans" in (await api("GET", `/api/g/${token}`, s)).data, false);
});
