import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, api } from "./helpers.mjs";

let token_; // the poll made below
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, body: await r.text() }; };
// The real function the pages use.
const discordText = async () => {
  const src = (await page("/discord-time-poll")).body.match(/function discordName[\s\S]*?function discordText[\s\S]*?\n}/)[0];
  return new Function(`${src}; return discordText;`)();
};

test("/discord-time-poll: explains itself, is listed, and answers the question people search for", async () => {
  const p = await page("/discord-time-poll");
  assert.equal(p.status, 200);
  assert.match(p.body, /<h1>Discord time poll: everyone sees the times in their own time zone<\/h1>/);
  assert.match(p.body, /<link rel="canonical" href="[^"]+\/discord-time-poll">/);
  assert.match(p.body, /"@type":"FAQPage"/);
  assert.ok(!p.body.includes("\u2014") && !/noindex/.test(p.body));
  assert.ok((await page("/sitemap.xml")).body.includes("/discord-time-poll</loc>"));
  assert.ok((await page("/plan/game-night-scheduler")).body.includes('href="/discord-time-poll"'));
});

test("the Discord message: one time code per time, the link last, and a title that can't break the formatting", async () => {
  const text = await discordText(), a = "2027-01-02T04:00:00.000Z", b = "2027-01-03T04:00:00.000Z";
  assert.equal(text("Game night", [a, b], "https://x.example/g/1"),
    `**Game night**: when can you make it?\n1. <t:${Date.parse(a) / 1000}:F>\n2. <t:${Date.parse(b) / 1000}:F>\nTap the times you can make, no account needed: https://x.example/g/1`);
  assert.ok(!text("X", [a]).includes("Tap the times"), "just the times");
  assert.ok(text("a*b_c`d [e]\\", [a]).startsWith("**a\\*b\\_c\\`d \\[e\\]\\\\**:"));
});

test("a poll made there works without an account, is counted as its own source, and tells the answer page its time zone", async () => {
  const times = [2, 3].map((d) => new Date(Math.ceil(Date.now() / 3600000) * 3600000 + d * 86400000).toISOString());
  const r = await fetch(BASE + "/api/group-links", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0", "x-swish-client": "discord-page", "cf-connecting-ip": `10.97.1.${1 + Math.floor(Math.random() * 250)}` }, body: JSON.stringify({ name: "Maya", what: "Raid", times, timezone: "America/Los_Angeles" }) });
  assert.equal(r.status, 201);
  const made = await r.json(), token = made.group_link.split("/g/")[1];
  const g = (await api("GET", `/api/g/${token}`)).data;
  assert.equal(g.timezone, "America/Los_Angeles");
  assert.deepEqual(g.slots.map((s) => s.start), times);
  assert.match(g.slots[0].local, /P[SD]T$/);
  assert.equal(g.organizer.uses_agent, false, "a person filled in a form: no AI agent is claimed");
  token_ = token;
});

test("the answer page: a visitor in another time zone gets their own time first; in the same zone nothing changes", async () => {
  // Its own address: views of these pages are limited per address, and other tests share the default one.
  const src = await (await fetch(`${BASE}/g/${token_}`, { headers: { accept: "text/html", "cf-connecting-ip": "10.97.2.1" } })).text(), from = src.indexOf("const clock ="), code = src.slice(from, src.indexOf("const timeEl =", from));
  assert.ok(from > 0);
  const run = (zone, plan) => {
    const was = process.env.TZ;
    process.env.TZ = zone;
    try { return new Function("plan", "s", `${code}; return [elsewhere(s), timeText(s)];`)(plan, slot); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
  };
  const slot = { start: "2027-01-02T04:00:00.000Z", end: "2027-01-02T06:00:00.000Z", local: "Fri, Jan 1, 8:00 PM–10:00 PM PST" }, plan = { timezone: "America/Los_Angeles" };
  assert.deepEqual(run("America/Los_Angeles", plan), [false, slot.local]);
  assert.deepEqual(run("US/Pacific", plan), [false, slot.local], "another name for the same clock");
  const [other, text] = run("Europe/London", plan);
  assert.equal(other, true);
  assert.match(text.replace(/\u202f/g, " "), /^Sat, Jan 2, 4:00 AM–6:00 AM (GMT|UTC)$/);
  assert.deepEqual(run("Europe/London", { timezone: "Not/AZone" }), [false, slot.local], "an unknown zone falls back");
});
