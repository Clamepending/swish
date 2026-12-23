import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, register } from "./helpers.mjs";

const PATH = "/api/play/cal-theft-auto", me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.94.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const play = (body, opts = {}) => api("POST", PATH, { ip: ip(), body, ...opts });
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, body: await r.text() }; };

test("/play/<game>: four shared times ahead; taps are counted once per browser and can be taken back", async () => {
  const a = me(), b = me();
  const { times } = (await play({ me: a })).data;
  assert.equal(times.length, 4);
  assert.ok(times.every((t) => Date.parse(t.start) > Date.now() && [3, 19].includes(new Date(t.start).getUTCHours())));
  assert.deepEqual([...times].map((t) => t.start).sort(), times.map((t) => t.start), "in order");
  const start = times[2].start, at = (r) => r.data.times.find((t) => t.start === start), before = at(await play({ me: a })).count;
  await play({ me: a, start, on: true });
  assert.deepEqual(at(await play({ me: a, start, on: true })), { start, count: before + 1, mine: true }, "twice counts once");
  assert.deepEqual(at(await play({ me: b })), { start, count: before + 1, mine: false }, "others see a number, never who");
  assert.equal(at(await play({ me: b, start, on: true })).count, before + 2);
  assert.deepEqual(at(await play({ me: a, start, on: false })), { start, count: before + 1, mine: false });
  await play({ me: b, start, on: false });
});

test("/play/<game>: only our games and times, nothing else accepted, and a limit per address", async () => {
  assert.equal((await api("POST", "/api/play/nope", { body: { me: me() } })).status, 404);
  assert.equal((await page("/play/nope")).status, 404);
  for (const body of [{}, { me: "x" }, { me: me(), name: "Leo" }]) assert.equal((await play(body)).status, 400);
  const start = (await play({ me: me() })).data.times[0].start;
  for (const extra of [{ start: "2020-01-01T03:00:00Z", on: true }, { start: "2027-06-01T12:34:00Z", on: true }, { start }, { start: 5, on: true }]) assert.equal((await play({ me: me(), ...extra })).status, 409);
  const who = me(), one = "10.95.0.1";
  let last;
  for (let i = 0; i < 82; i++) { last = await play({ me: who, start, on: i % 2 === 0 }, { ip: one }); if (last.status === 429) break; }
  assert.equal(last.status, 429);
  assert.equal((await play({ me: who }, { ip: one })).status, 200, "looking is still fine");
  await play({ me: who, start, on: false });
});

test("the page, its calendar file, and the friends' link that opens the game", async () => {
  const { status, body } = await page("/play/cal-theft-auto");
  assert.equal(status, 200);
  assert.match(body, /<h1>When will people be on Cal Theft Auto\?<\/h1>/);
  assert.ok(body.includes('"ref":"play-cal-theft-auto"') && body.includes('"where":"https://caltheftauto.vibe-research.net"') && !body.includes("\u2014"));
  const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.doesNotThrow(() => new Function(scripts.join("\n;\n")));
  assert.ok((await page("/sitemap.xml")).body.includes("/play/cal-theft-auto</loc>"));
  assert.match((await page("/privacy")).body, /multiplayer games/);
  const start = (await play({ me: me() })).data.times[1].start;
  const ics = await fetch(`${BASE}/play/cal-theft-auto.ics?start=${encodeURIComponent(start)}`);
  assert.match(ics.headers.get("content-type"), /text\/calendar/);
  assert.match(await ics.text(), /SUMMARY:Cal Theft Auto\r\nLOCATION:https:\/\/caltheftauto\.vibe-research\.net\r\n/);
  assert.equal((await fetch(`${BASE}/play/cal-theft-auto.ics?start=2027-06-01T12:00:00Z`)).status, 404);

  const org = await register({ name: "Mark" });
  const make = async (location) => (await api("POST", "/api/group-plans", { key: org.key, body: { title: "Game", timezone: "UTC", slots: [start], location } })).data.group_plan.guest_link.split("/g/")[1];
  const view = async (location) => (await api("GET", `/api/g/${await make(location)}`)).data.play;
  assert.deepEqual(await view("https://caltheftauto.vibe-research.net"), { name: "Cal Theft Auto", url: "https://caltheftauto.vibe-research.net" });
  for (const other of ["https://evil.example", "https://caltheftauto.vibe-research.net.evil.example", "javascript:alert(1)", "Maya's place"]) assert.equal(await view(other), null, "only addresses on our list become a button");
});

test("stats count the people who said they'll be on, apart from plans and accounts", async () => {
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.play_pages;
  const before = await stats(), a = me(), b = me(), t = (await play({ me: a }, { base: STATS_BASE })).data.times;
  await play({ me: a, start: t[3].start, on: true }, { base: STATS_BASE });
  await play({ me: a, start: t[2].start, on: true }, { base: STATS_BASE });
  await play({ me: b, start: t[3].start, on: true }, { base: STATS_BASE });
  const after = await stats();
  assert.deepEqual([after.taps - before.taps, after.people - before.people, after.times_with_company - before.times_with_company], [3, 2, 1]);
});

// ---------- badge, status and pages anyone can make ----------
import { badgeSvg, playStatus, playTimes } from "../src/play-view.ts";

const makePage = (body, opts = {}) => api("POST", "/api/play", { ip: ip(), body: { name: "Tuesday Chess", daily: "19:00", ...body }, ...opts });
const text = async (path) => { const r = await fetch(BASE + path); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("badge and status: a live count, in words that are right in any time zone, and readable from any site", async () => {
  const now = Date.UTC(2027, 0, 6, 12), g = { slug: "x", name: "X", url: null, about: "", minutes: 60 }, at = (h, count) => ({ start: now + h * 3600000, count });
  const say = (...t) => playStatus(g, t, now, "p").message;
  assert.equal(say(at(1, 0), at(5, 4)), "4 players on in 5 hours");
  assert.equal(say(at(0.6, 1), at(50, 1)), "1 player on in 36 min", "level: the soonest");
  assert.equal(say(at(50, 12)), "12 players on in 2 days");
  assert.equal(say(at(5, 0)), "Plan the next session");
  assert.match(badgeSvg({ message: "4 players on in 5 hours", peak: {} }), /aria-label="4 players on in 5 hours · tap to join"/);
  assert.equal(playTimes(now, 19 * 60)[0], Date.UTC(2027, 0, 6, 19));
  assert.equal(playTimes(Date.UTC(2027, 0, 6, 18, 45), 19 * 60)[0], Date.UTC(2027, 0, 7, 19), "too soon to arrange");

  const { slug } = (await makePage({})).data, a = me();
  assert.match((await text(`/play/${slug}/badge.svg`)).body, /Plan the next session · tap when you'll be on/);
  const start = (await api("POST", `/api/play/${slug}`, { body: { me: a } })).data.times[1].start;
  for (const who of [a, me(), me()]) await api("POST", `/api/play/${slug}`, { ip: ip(), body: { me: who, start, on: true } });
  const svg = await text(`/play/${slug}/badge.svg`);
  assert.match(svg.headers.get("content-type"), /^image\/svg\+xml/);
  assert.match(svg.headers.get("cache-control"), /max-age=120/);
  assert.match(svg.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match(svg.body, /3 players on in \d+ (hours|days) · tap to join/);
  assert.doesNotMatch(svg.body, /<script|href|onload/i);
  const status = await text(`/play/${slug}/status.json`), s = JSON.parse(status.body);
  assert.equal(status.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual([s.game, s.peak, s.times.length, s.schemaVersion, typeof s.label], ["Tuesday Chess", { start, count: 3 }, 4, 1, "string"]);
  assert.equal((await text("/play/nope/badge.svg")).status, 404);
  assert.match((await text("/play/cal-theft-auto/badge.svg")).body, /<svg/);
});

test("make a page: works at once, stays out of search, shows the real address, and only its maker can delete it", async () => {
  const made = await makePage({ name: "Sword & Shield, Online", url: "https://sword.example/play/" });
  assert.equal(made.status, 201);
  const { slug, page: link, markdown, html, secret } = made.data;
  assert.match(slug, /^sword-shield-online-[0-9a-f]{6}$/);
  assert.equal(markdown, `[![Who's on](${link}/badge.svg)](${link})`);
  assert.ok(html.includes(`<a href="${link}">`));
  const p = await page(`/play/${slug}`);
  assert.match(p.body, /<h1>When will people be on Sword &amp; Shield, Online\?<\/h1>/);
  assert.match(p.body, /<meta name="robots" content="noindex">/);
  assert.match(p.body, /href="https:\/\/sword\.example\/play" rel="noopener nofollow ugc">Open sword\.example</);
  assert.match(p.body, /not by Swish/);
  assert.ok(!p.body.includes(secret));
  assert.ok(!(await page("/sitemap.xml")).body.includes(slug));
  const ours = (await page("/play/cal-theft-auto")).body;
  assert.ok(!/noindex/.test(ours) && !/not by Swish/.test(ours));
  const start = (await api("POST", `/api/play/${slug}`, { body: { me: me() } })).data.times[0].start;
  assert.equal(new Date(start).toISOString().slice(11, 16), "19:00");
  assert.match((await text(`/play/${slug}.ics?start=${encodeURIComponent(start)}`)).body, /SUMMARY:Sword & Shield\\, Online/);

  assert.equal((await api("POST", `/api/play/${slug}/delete`, { body: { secret: "0".repeat(32) } })).status, 403);
  assert.equal((await api("POST", `/api/play/cal-theft-auto/delete`, { body: { secret } })).status, 403);
  assert.equal((await api("POST", `/api/play/${slug}/delete`, { body: { secret } })).status, 200);
  assert.equal((await text(`/play/${slug}`)).status, 404);
});

test("make a page: bad names and addresses are refused, markup is harmless, and there's a daily limit", async () => {
  for (const url of ["http://a.example", "javascript:alert(1)", "https://localhost/x", "https://10.0.0.1", "https://1.2.3.4", "https://[::1]/", "https://user:pw@a.example", "https://a.example:8443", "nonsense", "https://a.example/" + "x".repeat(200)]) {
    assert.deepEqual([(await makePage({ url })).data.code], ["bad_url"], url);
  }
  assert.equal((await makePage({ name: "win at evil.com" })).data.code, "no_links");
  assert.equal((await makePage({ name: "Swish Support" })).data.code, "name_reserved");
  for (const body of [{ name: "" }, { name: "!!!" }, { daily: "25:00" }, { daily: "7pm" }, { extra: 1 }]) assert.equal((await makePage(body)).status, 400, JSON.stringify(body));
  const { slug } = (await makePage({ name: '</script><img src=x onerror="alert(1)">' })).data, p = (await page(`/play/${slug}`)).body;
  assert.ok(!p.includes("<img src=x") && !p.includes("</script><img"));
  assert.match((await makePage({ name: "囲碁クラブ" })).data.slug, /^game-[0-9a-f]{6}$/);
  const one = "10.96.0.9", codes = [];
  for (let i = 0; i < 6; i++) codes.push((await makePage({}, { ip: one })).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
});

test("/play explains itself and is listed; nobody's page address becomes a button on a friends' plan", async () => {
  const p = (await page("/play")).body;
  assert.match(p, /<h1>Nobody on\? Fix your empty lobby\.<\/h1>/);
  assert.ok(p.includes('href="/play/cal-theft-auto"') && !p.includes("\u2014"));
  assert.ok((await page("/sitemap.xml")).body.includes("/play</loc>"));
  await makePage({ url: "https://mine.example" });
  const org = await register({ name: "Mark" });
  const g = (await api("POST", "/api/group-plans", { key: org.key, body: { title: "G", timezone: "UTC", slots: [new Date(Date.now() + 9e7).toISOString()], location: "https://mine.example" } })).data.group_plan;
  assert.equal((await api("GET", `/api/g/${g.guest_link.split("/g/")[1]}`)).data.play, null);
});
