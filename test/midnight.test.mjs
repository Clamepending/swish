import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { newYearOf, raceText } from "../src/midnight-time.ts";

// /midnight: who of us gets to the new year first? The group is a /fair link with another page on it, so afterwards it finds a time to call.
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.101.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const make = (body = {}, o = {}) => api("POST", "/api/fair", { ip: ip(), body: { page: "midnight", me: me(), name: "Maya", timezone: "Europe/London", ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/fair/${token}`, { ip: ip(), body: { page: "midnight", ...body }, ...o });
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const year = newYearOf(Date.now()), jan1 = Date.UTC(year, 0, 1), H = 3600000;

test("which new year: the coming one, and the one just gone for its first week", () => {
  const at = (...d) => newYearOf(Date.UTC(...d));
  assert.deepEqual([at(2026, 11, 25), at(2026, 11, 31, 23), at(2027, 0, 1), at(2027, 0, 7, 23), at(2027, 0, 8, 1), at(2027, 6, 1)], [2027, 2027, 2027, 2027, 2028, 2028]);
});

test("the message says who's first only when somebody is", () => {
  const p = (name, at) => ({ name, at }), text = (l) => raceText(l, 2027, "LINK");
  assert.equal(text([p("Maya", 5)]), "Who of us gets to 2027 first? Add yourself and see when it's midnight for everyone: LINK");
  assert.equal(text([p("Maya", 5), p("Jo", 5)]), text([p("Maya", 5)]), "the same moment");
  assert.equal(text([p("Maya", 5), p("Ken", 1), p("Jo", 9)]), "Ken gets to 2027 first, then Maya and Jo. Add yourself and see when it's midnight for everyone: LINK");
  assert.equal(text([p("Maya", 5), p("Ken", 1), p("Yui", 1)]), "Ken and Yui get to 2027 first, then Maya. Add yourself and see when it's midnight for everyone: LINK");
  assert.match(text([p("Ken", 1), ...[..."ABCDEFGH"].map((c, i) => p(c, i + 2))]), /^Ken gets to 2027 first, then A, B, C and 5 more\. /);
});

test("a group: everyone's midnight, first to last, and nobody's place", async () => {
  const maya = me(), ken = me(), made = await make({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.ok(link.endsWith(`/midnight/${token}`));
  await act(token, { me: ken, action: "join", name: "Ken", timezone: "Asia/Tokyo" });
  await act(token, { me: maya, action: "add", name: "Priya", timezone: "Asia/Kolkata" });
  const v = (await act(token, { me: maya, action: "add", name: "Kai", timezone: "Pacific/Honolulu" })).data;
  assert.equal(v.year, year);
  assert.deepEqual(v.people.map((p) => [p.name, (Date.parse(p.at) - jan1) / H, p.mine, p.can_remove]), [["Ken", -9, false, true], ["Priya", -5.5, false, true], ["Maya", 0, true, true], ["Kai", 10, false, true]]);
  assert.equal(v.share_text, `Ken gets to ${year} first, then Priya, Maya and Kai. Add yourself and see when it's midnight for everyone: ${link}`);
  assert.ok(!/Tokyo|Kolkata|London|Honolulu/.test(JSON.stringify(v)));
  const moved = (await act(token, { me: maya, action: "join", name: "Maya", timezone: "Pacific/Auckland" })).data;
  assert.deepEqual([moved.people.length, moved.people[0].name], [4, "Maya"], "somewhere else that night");
  const fair = await api("POST", `/api/fair/${token}`, { ip: ip(), body: { me: ken } });
  assert.deepEqual([fair.data.people.length, fair.data.people.find((p) => p.mine).name, !!fair.data.start], [4, "Ken", true], "the same people, ready to find a time to call");
});

test("the pages: who's first in the preview, private, and safe with odd words", async () => {
  const s = (await make()).data, one = await get(`/midnight/${s.token}`);
  assert.equal(one.status, 200);
  assert.ok(one.body.includes(`<title>Who gets to ${year} first?</title>`) && /og-midnight\.png/.test(one.body));
  assert.match(one.headers.get("x-robots-tag"), /noindex/);
  await act(s.token, { me: me(), action: "join", name: "Ken", timezone: "Asia/Tokyo" });
  assert.ok((await get(`/midnight/${s.token}`)).body.includes(`<title>Ken gets to ${year} first</title>`));
  const odd = await get(`/midnight/${(await make({ name: "</script><b>" })).data.token}`);
  if (odd.status === 200) assert.ok(!odd.body.includes("</script><b>"));
  const hub = await get("/midnight"), gone = await get(`/midnight/${"0".repeat(16)}`);
  assert.equal(hub.status, 200);
  assert.ok(hub.body.includes(`Who gets to ${year} first?`) && !hub.body.includes("\u2014") && !one.body.includes("\u2014") && !/noindex/.test(hub.body));
  assert.deepEqual([gone.status, /doesn't work any more/.test(gone.body)], [404, true]);
  assert.ok((await get("/sitemap.xml")).body.includes("/midnight</loc>"));
  for (const [path, ref] of [["/", "home"], ["/fair", "fair"]]) assert.ok((await get(path)).body.includes(`/midnight?ref=${ref}`), path);
  assert.equal((await fetch(BASE + "/og-midnight.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/midnight/);
});

test("bad input gets a plain reason, and /fair itself is as it was", async () => {
  const bad = await make({ page: "noon" });
  assert.deepEqual([bad.status, /"page"/.test(bad.data.error)], [400, true]);
  assert.equal((await make({ timezone: "Mars" })).status, 400);
  const { token } = (await make()).data;
  assert.equal((await act(token, { page: "noon", me: me() })).status, 400);
  const fair = await api("POST", "/api/fair", { ip: ip(), body: { me: me(), name: "Maya", timezone: "Europe/London" } });
  assert.match(fair.data.link, /\/fair\/[0-9a-f]{16}$/);
});

test("counted apart from /fair: made, joined, a third person", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, read = async () => (await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data;
  const tools = (d) => Object.fromEntries(d.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n])), was = await read(), ref = "test-midnight";
  const maya = me(), { token } = (await make({ me: maya, ref }, s)).data;
  await act(token, { me: me(), action: "join", name: "Ken", timezone: "Asia/Tokyo", ref }, s);
  await act(token, { me: maya, action: "add", name: "Jo", timezone: "Asia/Tokyo", ref }, s);
  await act(token, { me: maya, action: "add", name: "Al", timezone: "Asia/Tokyo", ref }, s);
  for (const step of ["home", "link", "shared", "wished", "calendar"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "midnight", step, ref } })).status, 204);
  const is = await read(), up = (k) => (tools(is)[`midnight ${k} ${ref}`] ?? 0) - (tools(was)[`midnight ${k} ${ref}`] ?? 0);
  assert.deepEqual(["home", "link", "shared", "wished", "calendar", "made", "joined", "three"].map(up), [1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(is.fair, was.fair);
}));
