import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { morningAfter } from "../src/times.ts";

const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.97.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const make = (body = {}, opts = {}) => api("POST", "/api/tonight", { ip: ip(), body: { me: me(), name: "Maya", timezone: "America/New_York", ...body }, ...opts });
const on = (token, body, opts = {}) => api("POST", `/api/tonight/${token}`, { ip: ip(), body, ...opts });
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("nobody sees a name or a count until they're in; then everyone who's in sees each other", async () => {
  const maya = me(), jo = me(), sam = me(), stranger = me();
  const made = await make({ me: maya, what: "drinks" });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link, share_text } = made.data;
  assert.match(token, /^[0-9a-f]{16}$/);
  assert.ok(link.endsWith(`/tonight/${token}`) && share_text.startsWith("Anyone up for drinks tonight?") && share_text.endsWith(link));

  const empty = (await on(token, { me: stranger })).data;
  assert.deepEqual([empty.asker, empty.what, empty.me, "others" in empty], ["Maya", "drinks", null, false]);
  assert.deepEqual((await on(token, { me: maya })).data.others, [], "whoever asked is in, and sees that nobody else is yet");

  const first = await on(token, { me: jo, in: true, name: "Jo" });
  assert.deepEqual([first.status, first.data.me, first.data.others], [200, { name: "Jo", asker: false }, ["Maya"]], "the first yes is already company");
  assert.deepEqual((await on(token, { me: maya })).data.others, ["Jo"]);
  await on(token, { me: sam, in: true, name: "Sam" });
  assert.deepEqual((await on(token, { me: jo })).data.others, ["Maya", "Sam"]);
  assert.deepEqual((await on(token, { me: stranger })).data, empty, "someone who isn't in gets the same answer with three people in as with one");
  const html = (await page(`/tonight/${token}`)).body;
  assert.ok(html.includes("Maya") && !/\bJo\b|\bSam\b/.test(html), "the page itself names only whoever asked");

  assert.equal((await on(token, { me: sam, in: true, name: "Sam" })).data.others.length, 2, "tapping twice counts once");
  const left = (await on(token, { me: sam, in: false })).data;
  assert.deepEqual(left, empty, "taking it back: you see what everyone else sees");
  assert.deepEqual((await on(token, { me: jo })).data.others, ["Maya"], "and they no longer see you");
});

test("calling it off removes everyone's names, and nobody can join", async () => {
  const maya = me(), jo = me(), { token } = (await make({ me: maya })).data;
  await on(token, { me: jo, in: true, name: "Jo" });
  const off = (await on(token, { me: maya, in: false })).data;
  assert.deepEqual([off.off, "others" in off], [true, false]);
  assert.deepEqual((await on(token, { me: jo })).data, off);
  assert.deepEqual([(await on(token, { me: me(), in: true, name: "Sam" })).data.code], ["called_off"]);
  assert.match((await page(`/tonight/${token}`)).body, /Anyone up for something tonight\?/);
});

test("names and plans are checked, and a refusal never says who else is in", async () => {
  for (const [body, code] of [[{ name: "Swish Support" }, "name_reserved"], [{ name: "a.com" }, "invalid_name"], [{ what: "deals at evil.com" }, "no_links"]]) assert.equal((await make(body)).data.code, code, JSON.stringify(body));
  for (const body of [{ name: "" }, { me: "x" }, { timezone: "Mars/Base" }, { extra: 1 }]) assert.equal((await make(body)).status, 400, JSON.stringify(body));
  assert.match((await make({ what: "Pizza tonight?" })).data.share_text, /^Anyone up for Pizza tonight\? /, "said once");
  const { token } = (await make({ what: '</script><img src=x onerror="alert(1)">' })).data, html = (await page(`/tonight/${token}`)).body;
  assert.ok(!html.includes("<img src=x") && !html.includes("</script><img"));

  await on(token, { me: me(), in: true, name: "Jo" });
  assert.equal((await on(token, { me: me(), in: true, name: "Jo" })).status, 200, "a second Jo is let in: refusing would tell a stranger that Jo is in");
  assert.equal((await on(token, { me: me(), in: true, name: " maya " })).data.code, "is_asker", "whoever asked can't end up in twice from another browser");
  for (const [body, status] of [[{ me: me(), in: true }, 400], [{ me: me(), in: true, name: "Swish" }, 400], [{ me: me(), in: "yes", name: "Al" }, 400], [{}, 400], [{ me: me(), who: 1 }, 400]]) assert.equal((await on(token, body)).status, status, JSON.stringify(body));
  assert.equal((await on("0".repeat(16), { me: me() })).status, 404);
});

test("at most 30 people, even when they tap together; and limits per address", async () => {
  const maya = me(), { token } = (await make({ me: maya })).data;
  const taps = await Promise.all([...Array(35)].map((_, i) => on(token, { me: me(), in: true, name: "Al" })));
  // Says what came back: on a busy machine wrangler dev itself can answer 503 "Your worker restarted mid-request".
  assert.deepEqual(taps.filter((r) => r.status !== 200 && r.data.code !== "full").map((r) => [r.status, r.data]), []);
  assert.deepEqual([taps.filter((r) => r.status === 200).length, taps.filter((r) => r.status === 409).length], [29, 6]);
  assert.equal((await on(token, { me: maya })).data.others.length, 29);
  const one = ip(), codes = [];
  for (let i = 0; i < 11; i++) codes.push((await make({}, { ip: one })).status);
  assert.deepEqual(codes, [...Array(10).fill(201), 429]);
});

test("gone in the morning: 5 AM where it was made, and never within three hours", () => {
  const at = (iso, zone) => new Date(morningAfter(Date.parse(iso), zone)).toISOString();
  assert.equal(at("2027-01-08T20:00:00-05:00", "America/New_York"), "2027-01-09T10:00:00.000Z");
  assert.equal(at("2027-01-09T01:00:00-05:00", "America/New_York"), "2027-01-09T10:00:00.000Z", "after midnight it's still the same night");
  assert.equal(at("2027-01-09T03:00:00-05:00", "America/New_York"), "2027-01-10T10:00:00.000Z", "later than that is about the evening ahead");
  assert.equal(at("2027-03-13T20:00:00-05:00", "America/New_York"), "2027-03-14T09:00:00.000Z", "the night the clocks change");
  assert.equal(at("2027-01-31T20:00:00+09:00", "Asia/Tokyo"), "2027-01-31T20:00:00.000Z", "over the end of a month");
});

test("the pages: who can see what, one form at a time, private and out of search; the maker is listed", async () => {
  const { token, expires_at } = (await make({ what: "board games" })).data, p = await page(`/tonight/${token}`);
  assert.equal(p.status, 200);
  assert.match(p.body, /<h1[^>]*>Anyone up for board games tonight\?<\/h1>/);
  assert.match(p.body, /property="og:title" content="Anyone up for board games tonight\?"/);
  assert.match(p.body, /og-tonight\.png/);
  assert.ok(p.body.includes(expires_at));
  assert.match(p.headers.get("x-robots-tag"), /noindex/);
  assert.match(p.headers.get("cache-control"), /no-store/);
  assert.equal(p.headers.get("referrer-policy"), "no-referrer");
  assert.ok(p.body.includes("Maya can't see who opened this") && p.body.includes("Neither can anyone else who isn't in") && p.body.includes('"ref":"tonight"'));
  const maker = await page("/tonight");
  assert.match(maker.body, /<h1>Anyone up for something tonight\?<\/h1>/);
  for (const html of [p.body, maker.body]) {
    assert.ok(!html.includes("\u2014"));
    for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(js));
  }
  const over = await page("/tonight/" + "0".repeat(16));
  assert.equal(over.status, 404);
  assert.match(over.body, /That one's over/);
  assert.match(over.headers.get("x-robots-tag"), /noindex/);
  assert.ok((await page("/sitemap.xml")).body.includes("/tonight</loc>"));
  assert.ok((await page("/")).body.includes('href="/tonight"') && (await page("/at")).body.includes('href="/tonight"'));
  assert.match((await page("/privacy")).body, /\/tonight/);
  assert.equal((await fetch(BASE + "/og-tonight.png")).headers.get("content-type"), "image/png");
});

test("stats count links made and links where a second person joined, once each", () => countingAlone(async () => {
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;
  const s = { base: STATS_BASE }, before = (await stats()).tonight, jo = me();
  const { token } = (await make({ name: "Zelda" }, s)).data;
  await make({}, s);
  for (const yes of [true, false, true]) await on(token, { me: jo, in: yes, name: "Xavier" }, s);
  await on(token, { me: me(), in: true, name: "Sam" }, s);
  const all = await stats(), after = all.tonight;
  assert.deepEqual([after.made - before.made, after.matched - before.matched, after.made_7d - before.made_7d, after.matched_7d - before.matched_7d], [2, 1, 2, 1]);
  assert.ok(!/Zelda|Xavier/.test(JSON.stringify(all)));
}));
