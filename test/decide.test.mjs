import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api } from "./helpers.mjs";

// /decide: a few options, any number of yeses, one veto each. What can win is worked out on the server.
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.94.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const FOOD = ["Pizza", "Ramen", "Tacos"];
const make = (body = {}, opts = {}) => api("POST", "/api/decide", { ip: ip(), body: { me: me(), question: "Where should we eat?", options: FOOD, ...body }, ...opts });
const on = (token, body, opts = {}) => api("POST", `/api/decide/${token}`, { ip: ip(), body, ...opts });
const page = async (path, base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" } }); return { status: r.status, body: await r.text() }; };

test("the whole way: make it, answer, a veto beats the most yeses, settle it", async () => {
  const maya = me(), made = await make({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link, share_text } = made.data;
  assert.equal(share_text, `Where should we eat? Say yes to what you'd be happy with, and veto one if you must: ${link}`);
  let v = (await on(token, { me: maya, yes: [0, 1], veto: null })).data;
  assert.deepEqual([v.people, v.maker, v.lead, v.options], [1, true, 0, [{ text: "Pizza", yes: 1, vetoes: 0 }, { text: "Ramen", yes: 1, vetoes: 0 }, { text: "Tacos", yes: 0, vetoes: 0 }]], "a tie goes to the first");
  await on(token, { me: me(), yes: [0], veto: 2 });
  const sam = me();
  v = (await on(token, { me: sam, yes: [1], veto: 0 })).data;
  assert.deepEqual([v.lead, v.maker, v.me, v.options[0]], [1, false, { yes: [1], veto: 0 }, { text: "Pizza", yes: 2, vetoes: 1 }]);
  v = (await on(token, { me: sam, yes: [1], veto: null })).data;
  assert.deepEqual([v.people, v.lead], [3, 0], "changing an answer replaces it");
  assert.equal((await on(token, { me: sam, settle: true })).status, 403);
  v = (await on(token, { me: maya, settle: true })).data;
  assert.equal(v.settled, 0);
  assert.equal((await on(token, { me: me(), yes: [2], veto: 0 })).status, 409, "too late");
  assert.equal((await on(token, { me: me() })).data.settled, 0, "everyone can see what it is");
  assert.equal((await on(token, { me: maya, settle: false })).data.settled, null, "whoever made it can open it again");
});

test("nobody sees how it stands before they answer, and nobody ever sees who said what", async () => {
  const maya = me(), { token } = (await make({ me: maya })).data;
  await on(token, { me: maya, yes: [0], veto: 1 });
  const look = (await on(token, { me: me() })).data;
  assert.deepEqual(look, { question: "Where should we eat?", options: FOOD.map((text) => ({ text })), me: null, maker: false, settled: null });
  assert.ok(!JSON.stringify((await on(token, { me: me(), yes: [], veto: null })).data).includes(maya));
});

test("everything vetoed: the least bad one is named as that", async () => {
  const { token } = (await make({ options: ["A", "B"] })).data;
  await on(token, { me: me(), yes: [], veto: 0 });
  await on(token, { me: me(), yes: [0], veto: 1 });
  const v = (await on(token, { me: me(), yes: [], veto: 0 })).data;
  assert.deepEqual([v.lead, v.all_vetoed], [1, true]);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [
    [{ options: ["One"] }, /2 to 6/], [{ options: Array(7).fill(0).map((_, i) => `o${i}`) }, /2 to 6/], [{ options: "Pizza" }, /2 to 6/], [{ options: ["Pizza", " pizza "] }, /twice/],
    [{ options: ["Pizza", "see www.spam.com"] }, /web address/], [{ question: "see http://x.example" }, /web address/], [{ options: ["Pizza", "x".repeat(61)] }, /too long/], [{ me: "nope" }, /"me"/],
  ]) { const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body)); assert.match(r.data.error, re); }
  const { token } = (await make({ question: "" })).data;
  assert.equal((await on(token, { me: me() })).data.question, "What should we pick?");
  for (const body of [{ yes: [3], veto: null }, { yes: [0], veto: 0 }, { yes: "0", veto: null }, { yes: [0.5], veto: null }, { yes: [], veto: 9 }, { yes: [] }, { veto: 1 }]) assert.equal((await on(token, { me: me(), ...body })).status, 400, JSON.stringify(body));
  assert.equal((await on("0".repeat(16), { me: me() })).status, 404);
  assert.equal((await page(`/decide/${"0".repeat(16)}`)).status, 404);
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((s) => s === 201), got[10]], [true, 429]);
});

test("words people type can't become code", async () => {
  const { token } = (await make({ question: '</script><img src=x onerror="alert(1)">', options: ["<b>a</b>", "$& b"] })).data, html = (await page(`/decide/${token}`)).body;
  assert.ok(!html.includes("<img src=x") && !html.includes("<b>a</b>"));
  assert.ok(html.includes("\\u003cb>a") && html.includes("$& b"));
});

test("counts: opens, answers, shares and where people came from, with nothing about them", async () => {
  const s = { base: STATS_BASE }, count = (body) => api("POST", "/api/decide/count", { ...s, ip: ip(), body });
  const stats = async () => (await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.decide;
  const before = await stats(), maya = me();
  for (const body of [{ step: "home", ref: "test-ref" }, { step: "home" }, { step: "link" }, { step: "shared" }]) assert.equal((await count(body)).status, 204);
  assert.equal((await count({ step: "made" })).status, 400, "only the server counts what it can see");
  assert.equal((await count({ step: "home", ref: "<script>" })).status, 204, "an odd source counts as none");
  const { token } = (await make({ me: maya, ref: "test-ref" }, s)).data;
  await on(token, { me: maya, yes: [0], veto: null }, s);
  await on(token, { me: maya, yes: [1], veto: null }, s);
  for (let i = 0; i < 2; i++) await on(token, { me: me(), yes: [0], veto: null }, s);
  await on(token, { me: maya, settle: true }, s);
  const after = await stats(), up = Object.fromEntries(["home", "link", "shared", "made", "answers", "with_company", "settled"].map((k) => [k, after[k] - (before[k] ?? 0)]));
  assert.deepEqual(up, { home: 3, link: 1, shared: 1, made: 1, answers: 3, with_company: 1, settled: 1 });
  assert.deepEqual(after.by_ref.find((r) => r.ref === "test-ref"), { ref: "test-ref", opened: 1, made: 1 });
  assert.ok(!JSON.stringify(after).includes("script"));
});

test("the pages: found by search, linked from others, and polls themselves are private", async () => {
  const p = await page("/decide");
  assert.equal(p.status, 200);
  assert.match(p.body, /<h1>Can't agree\? Everyone gets one veto\.<\/h1>/);
  assert.match(p.body, /<link rel="canonical" href="[^"]+\/decide">/);
  assert.ok(!p.body.includes("\u2014") && !/noindex/.test(p.body));
  assert.ok((await page("/sitemap.xml")).body.includes("/decide</loc>"));
  assert.ok((await page("/tonight")).body.includes('href="/decide'));
  const { token } = (await make()).data, poll = (await page(`/decide/${token}`)).body;
  assert.match(poll, /<title>Where should we eat\?/);
  assert.match(poll, /noindex/);
  assert.match(poll, /og-decide\.png/);
  assert.equal((await fetch(BASE + "/og-decide.png")).headers.get("content-type"), "image/png");
  assert.match((await page("/privacy")).body, /\/decide/);
});
