import { test } from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey, sign, generateKeyPairSync } from "node:crypto";
import { BASE, PROD_BASE, api } from "./helpers.mjs";

const KEY = createPrivateKey(process.env.SWISH_TEST_DISCORD_PRIVATE_KEY);
const id = () => String(100000000000000000n + BigInt(Math.floor(Math.random() * 1e15)));

async function send(payload, { key = KEY, ts = Math.floor(Date.now() / 1000), base = BASE, tamper = false } = {}) {
  const body = JSON.stringify(payload);
  const sig = sign(null, Buffer.from(ts + body), key).toString("hex");
  const res = await fetch(base + "/discord/interactions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-signature-ed25519": sig, "x-signature-timestamp": String(ts) },
    body: tamper ? body.replace(/}$/, " }") : body,
  });
  const text = await res.text();
  let data = null; try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text };
}
const who = (discordId, nick) => ({ member: { nick, user: { id: discordId, username: (nick || "user").toLowerCase() } } });
const when = (discordId, nick, opts) => send({ type: 2, data: { name: "swish", options: [{ type: 1, name: "when", options: Object.entries(opts).map(([name, value]) => ({ name, type: 3, value })) }] }, ...who(discordId, nick) });
const press = (discordId, nick, custom_id) => send({ type: 3, data: { custom_id, component_type: 2 }, ...who(discordId, nick) });
const unix = (s) => [...s.matchAll(/<t:(\d+):F>/g)].map((m) => Number(m[1]));

test("Discord: only correctly signed, fresh requests are accepted; PING gets PONG; off when no key is set", async () => {
  assert.deepEqual((await send({ type: 1 })).data, { type: 1 });
  assert.equal((await send({ type: 1 }, { tamper: true })).status, 401, "body changed after signing");
  assert.equal((await send({ type: 1 }, { key: generateKeyPairSync("ed25519").privateKey })).status, 401, "someone else's key");
  assert.equal((await send({ type: 1 }, { ts: Math.floor(Date.now() / 1000) - 600 })).status, 401, "replayed 10 minutes later");
  const unsigned = await fetch(BASE + "/discord/interactions", { method: "POST", body: '{"type":1}' });
  assert.equal(unsigned.status, 401);
  assert.equal((await fetch(BASE + "/discord/interactions")).status, 405);
  assert.equal((await send({ type: 1 }, { base: PROD_BASE })).status, 404, "no DISCORD_PUBLIC_KEY, no route");
});

test("Discord: /swish when posts a group link; friends answer on the web; the organizer confirms from 'See answers'", async () => {
  const mark = id(), sam = id();
  // First time: a time zone is needed (Discord doesn't share one).
  const noTz = await when(mark, "Mark", { what: "Game night", times: "fri 7pm, sat 2pm" });
  assert.equal(noTz.data.data.flags, 64, "only Mark sees the error");
  assert.match(noTz.data.data.content, /time zone once, like timezone: America\/New_York/);

  const r = await when(mark, "Mark", { what: "Game night", times: "2027-01-09 19:00, 2027-07-09 7:30pm", timezone: "America/New_York" });
  assert.equal(r.data.type, 4);
  const msg = r.data.data;
  assert.equal(msg.flags, undefined, "posted for the whole channel");
  assert.deepEqual(msg.allowed_mentions, { parse: [] }, "never pings anyone");
  assert.match(msg.content, /^\*\*Game night\*\*: tap the times that work for you \(10 seconds, no sign-up\):\n(https?:\/\/\S+\/g\/[0-9a-f]{32})\n/);
  assert.deepEqual(unix(msg.content), [Date.UTC(2027, 0, 10, 0, 0) / 1000, Date.UTC(2027, 6, 9, 23, 30) / 1000], "EST in January, EDT in July");
  assert.match(msg.content, /Organized by Mark with Swish\./);
  const tallyId = msg.components[0].components[0].custom_id;
  assert.match(tallyId, /^swish:tally:\d+$/);
  const token = msg.content.match(/\/g\/([0-9a-f]{32})/)[1];

  // Two friends answer through the link, no account.
  assert.equal((await api("POST", `/api/g/${token}/answer`, { body: { name: "Priya", available: [1] } })).status, 201);
  assert.equal((await api("POST", `/api/g/${token}/answer`, { body: { name: "Jo", available: [0, 1] } })).status, 201);

  // Anyone can see the tally, privately; only the organizer gets confirm buttons.
  const samView = await press(sam, "Sam", tallyId);
  assert.equal(samView.data.data.flags, 64);
  assert.match(samView.data.data.content, /2 answers so far/);
  assert.match(samView.data.data.content, /2\. <t:\d+:F>: 2 \(Priya, Jo\) \*\*best\*\*/);
  assert.equal(samView.data.data.components, undefined);
  const markView = await press(mark, "Mark", tallyId);
  const buttons = markView.data.data.components[0].components;
  assert.deepEqual(buttons.map((b) => b.label), ["Confirm 1", "Confirm 2"]);
  assert.equal(buttons[1].style, 1, "the best time is highlighted");

  // Sam can't confirm even with a hand-made button id; Mark can, and it's posted to the channel.
  const planId = tallyId.split(":")[2];
  assert.match((await press(sam, "Sam", `swish:confirm:${planId}:1`)).data.data.content, /Only the organizer/);
  const done = await press(mark, "Mark", buttons[1].custom_id);
  assert.equal(done.data.data.flags, undefined);
  assert.match(done.data.data.content, /^\*\*Game night\*\* is on: <t:\d+:F>\. Going: Mark, (Priya, Jo|Jo, Priya)\.\nAdd it to your calendar: https?:\/\/\S+\/g\/[0-9a-f]{32}$/);
  assert.match((await press(sam, "Sam", tallyId)).data.data.content, /is on:/);
  const page = (await api("GET", `/api/g/${token}`)).data;
  assert.equal(page.status, "confirmed");

  // Second plan: the time zone is remembered and it's the same Swish account.
  const again = await when(mark, "Mark", { what: "Board games", times: "2027-02-06 18:00" });
  assert.deepEqual(unix(again.data.data.content), [Date.UTC(2027, 1, 6, 23, 0) / 1000]);
});

test("Discord: times are read forgivingly and errors say how to fix them", async () => {
  const u = id();
  const ask = async (times, timezone = "Europe/London") => (await when(u, "Ana", { what: "Drinks", times, timezone })).data.data;
  for (const [times, re] of [
    ["fri 7", /add am or pm/],
    ["someday", /couldn't read "someday"/],
    ["2020-01-01 7pm", /in the past/],
    ["2027-01-01 7pm, 2027-01-02 7pm, 2027-01-03 7pm, 2027-01-04 7pm, 2027-01-05 7pm, 2027-01-06 7pm", /Up to 5 times/],
    ["2027-01-01 13pm", /hour is 1 to 12/],
  ]) {
    const d = await ask(times);
    assert.equal(d.flags, 64, times);
    assert.match(d.content, re, times);
  }
  const bad = await when(u, "Ana", { what: "Drinks", times: "fri 7pm", timezone: "Mars/Olympus" });
  assert.equal(bad.data.data.flags, 64);
  const ok = await ask("tomorrow 6:30pm and sat noon; 2027-03-01 19:00");
  assert.equal(unix(ok.content).length, 3);
  assert.ok(unix(ok.content).every((t) => t * 1000 > Date.now()));
});
