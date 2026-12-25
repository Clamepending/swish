import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { SEAL_JS } from "../src/seal-js.ts";

// /sealed: a group writes answers nobody can read until a day they chose. Not us either: the key is only in the link, after the #.
// What happens when that day comes is in open-links.test.mjs, on the server whose database may be edited.
const { newKey, keyCheck, seal, unseal } = new Function(`${SEAL_JS}; return { newKey, keyCheck, seal, unseal };`)();
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.100.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const get = async (path, base = BASE) => { const r = await fetch(base + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
async function make(body = {}, o = {}) {
  const key = newKey(), r = await api("POST", "/api/sealed", { ip: ip(), body: { me: me(), check: await keyCheck(key), name: "Maya", question: "What will happen in 2027?", opens_on: day(300), timezone: "Europe/London", box: await seal(key, "We all move to Lisbon"), ...body }, ...o });
  return { key, status: r.status, data: r.data, token: r.data.token };
}
const act = async (s, body, o = {}) => api("POST", `/api/sealed/${s.token}`, { ip: ip(), body: { check: await keyCheck(s.key), ...body }, ...o });

test("sealing: only the right key opens it, and the same words never look the same twice", async () => {
  const key = newKey(), text = "Jo gets a dog \u{1F436}\nand \"Sam\" doesn't";
  assert.match(key, /^[A-Za-z0-9_-]{22}$/);
  const a = await seal(key, text), b = await seal(key, text);
  assert.ok(a !== b && /^[A-Za-z0-9_-]+$/.test(a));
  assert.equal(await unseal(key, a), text);
  await assert.rejects(unseal(newKey(), a));
  assert.match(await keyCheck(key), /^[0-9a-f]{64}$/);
  assert.notEqual(await keyCheck(key), await keyCheck(newKey()));
  assert.ok((await seal(key, "\u20ac".repeat(1000))).length <= 4100, "the longest answer fits");
});

test("before the day: you see who has written, and only your own answer", async () => {
  const maya = me(), jo = me(), s = await make({ me: maya });
  assert.equal(s.status, 201, JSON.stringify(s.data));
  assert.match(s.data.link, /\/sealed\/[0-9a-f]{16}$/);
  let v = (await act(s, { me: jo, action: "add", name: "Jo", box: await seal(s.key, "Nothing changes") })).data;
  assert.deepEqual([v.open, v.owner, v.people.map((p) => [p.name, p.mine, "box" in p])], [false, false, [["Maya", false, false], ["Jo", true, true]]]);
  assert.equal(await unseal(s.key, v.people[1].box), "Nothing changes", "yours comes back, to read or change");
  v = (await act(s, { me: jo, action: "add", box: await seal(s.key, "Everything changes") })).data;
  assert.deepEqual([v.people.length, await unseal(s.key, v.people[1].box)], [2, "Everything changes"]);
  const look = await act(s, { me: me() });
  assert.deepEqual([look.data.me, look.data.people.filter((p) => "box" in p)], [null, []]);
  assert.ok(!/hash|Lisbon/.test(JSON.stringify(look.data)) && !JSON.stringify(look.data).includes(maya));
  assert.ok(Date.parse(look.data.opens_at) > Date.now() + 298 * 864e5);
});

test("without the end of the link you get nothing, and the page says what's wrong", async () => {
  const s = await make();
  for (const check of [undefined, "", "0".repeat(64), await keyCheck(newKey())]) {
    for (const body of [{ me: me() }, { me: me(), action: "add", name: "Eve", box: await seal(newKey(), "x") }]) {
      const r = await api("POST", `/api/sealed/${s.token}`, { ip: ip(), body: { ...body, check } });
      assert.deepEqual([r.status, r.data.code, "people" in r.data], [403, "key_invalid", false], String(check));
    }
  }
  const page = await get(`/sealed/${s.token}`);
  assert.equal(page.status, 200);
  assert.ok(!page.body.includes("Maya") && !page.body.includes("Lisbon"), "the page itself names nobody");
  assert.match(page.body, /What will happen in 2027\?/);
});

test("the key never reaches us: no outside scripts on that page, and the preview has no names", async () => {
  const s = await make(), r = await get(`/sealed/${s.token}`), csp = r.headers.get("content-security-policy");
  assert.ok(!csp.includes("cloudflareinsights") && /connect-src 'self'/.test(csp), csp);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.match(r.body, /<title>What will happen in 2027\?/);
  assert.match(r.body, /og-sealed\.png/);
});

test("you change your own; whoever made it can remove people and delete it", async () => {
  const maya = me(), jo = me(), s = await make({ me: maya });
  let v = (await act(s, { me: jo, action: "add", name: "Jo", box: await seal(s.key, "a") })).data;
  const [mayaRow, joRow] = v.people;
  assert.equal((await act(s, { me: jo, action: "remove", id: mayaRow.id })).status, 403);
  assert.equal((await act(s, { me: jo, action: "end" })).status, 403);
  const taken = await act(s, { me: me(), action: "add", name: "JO", box: await seal(s.key, "b") });
  assert.deepEqual([taken.status, taken.data.code], [409, "name_taken"]);
  v = (await act(s, { me: maya, action: "remove", id: joRow.id })).data;
  assert.deepEqual(v.people.map((p) => p.name), ["Maya"]);
  assert.deepEqual((await act(s, { me: maya, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(s, { me: maya })).status, (await get(`/sealed/${s.token}`)).status], [404, 404]);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [
    [{ question: "" }, /question/], [{ question: "see www.x.com" }, /web address/], [{ question: "x".repeat(121) }, /too long/], [{ name: "" }, /first name/], [{ me: "no" }, /"me"/], [{ check: "no" }, /check/],
    [{ box: "" }, /answer/], [{ box: "plain words, not sealed" }, /answer/], [{ box: "A".repeat(4101) }, /answer/], [{ opens_on: "2027-02-30" }, /date/], [{ opens_on: day(-1) }, /tomorrow/], [{ opens_on: "2040-01-01" }, /3 years/], [{ timezone: "Mars" }, /time ?zone/i],
  ]) { const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 90)); assert.match(r.data.error, re); }
  const s = await make(), box = await seal(s.key, "x");
  assert.equal((await act(s, { me: me(), action: "add", box })).status, 400, "a name first");
  assert.equal((await act(s, { me: me(), action: "dance" })).status, 400);
  const all = await Promise.all(Array.from({ length: 101 }, (_, i) => act(s, { me: me(), action: "add", name: `Person ${i}`, box })));
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 409).length], [99, 2], "100 people");
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((x) => x === 201), got[10]], [true, 429]);
});

test("the pages: found by search, linked from others, and safe with odd words", async () => {
  const hub = await get("/sealed");
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<link rel="canonical" href="[^"]+\/sealed">/);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-sealed\.png/.test(hub.body));
  assert.ok((await get("/sitemap.xml")).body.includes("/sealed</loc>"));
  for (const [path, ref] of [["/", "home"], ["/whos-off", "whosoff"], ["/decide", "decide"]]) assert.ok((await get(path)).body.includes(`/sealed?ref=${ref}`), path);
  assert.equal((await fetch(BASE + "/og-sealed.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/sealed/);
  const s = await make({ question: '</script><img src=x onerror="alert(1)">?' }), r = await get(`/sealed/${s.token}`);
  assert.ok(!r.body.includes("<img src=x") && r.body.includes("\\u003c/script>") && !r.body.includes("\u2014"));
  const gone = await get(`/sealed/${"0".repeat(16)}`);
  assert.equal(gone.status, 404);
  assert.match(gone.body, /doesn't work any more/);
});

test("counted: made, joined, a third person, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, auth = { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` };
  const stats = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: auth })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const before = await stats(), made = await make({ ref: "test-seal" }, s), box = await seal(made.key, "x");
  for (const name of ["Jo", "Sam", "Ann"]) await act(made, { me: me(), action: "add", name, box, ref: "test-seal" }, s);
  for (const step of ["home", "link", "shared", "opened"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "sealed", step, ref: "test-seal" } })).status, 204);
  assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "sealed", step: "joined" } })).status, 400);
  const now = await stats(), up = (k) => (now[`sealed ${k} test-seal`] ?? 0) - (before[`sealed ${k} test-seal`] ?? 0);
  assert.deepEqual(["home", "link", "shared", "opened", "made", "joined", "three"].map(up), [1, 1, 1, 1, 1, 3, 1]);
}));
