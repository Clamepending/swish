import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BASE, PROD_BASE, api } from "./helpers.mjs";
import { typedName } from "../src/names.ts";
import { render } from "../src/telegram-view.ts";

const TG = JSON.parse(process.env.SWISH_TEST_TELEGRAM);
let n = Math.floor(Math.random() * 1e8) * 10;
const person = (first_name, extra = {}) => ({ id: ++n, first_name, is_bot: false, ...extra });
const post = (update, secret = TG.secret, base = BASE) => fetch(base + "/telegram/webhook", { method: "POST", headers: { "content-type": "application/json", ...(secret ? { "x-telegram-bot-api-secret-token": secret } : {}) }, body: JSON.stringify({ update_id: ++n, ...update }) });
const send = async (update) => { const r = await post(update); assert.equal(r.status, 200); const t = await r.text(); return t ? JSON.parse(t) : null; };
const type = (from, query) => send({ inline_query: { id: "q" + n, from, query, offset: "" } });
const tap = (from, message, data) => send({ callback_query: { id: "c" + n, from, inline_message_id: message, chat_instance: "1", data } });
const calls = async () => (await fetch(TG.url + "/_calls")).json();
const shown = async (message) => (await calls()).filter((c) => c.method === "editMessageText" && c.body.inline_message_id === message).at(-1)?.body;
const buttons = (m) => m.reply_markup.inline_keyboard.flat();
// What Telegram does when someone picks a result: posts the message, then tells us.
async function sendPoll(from, query, pick = 0) {
  const { results } = await type(from, query);
  const message = "im" + ++n;
  await send({ chosen_inline_result: { result_id: results[pick].id, from, query, inline_message_id: message } });
  return message;
}

test("Telegram: off without its secrets, and only Telegram can post to it", async () => {
  assert.equal((await post({}, "x", PROD_BASE)).status, 404);
  for (const secret of [null, "wrong", TG.secret + "x"]) assert.equal((await post({}, secret)).status, 401);
  assert.equal((await fetch(BASE + "/telegram/webhook")).status, 405);
  assert.equal((await post({})).status, 200);
});

test("Telegram: typing shows what will be sent, or what to fix, and makes nothing", async () => {
  const maya = person("Maya");
  const before = (await calls()).length;
  const a = await type(maya, "board games fri 7pm, sat 6pm");
  assert.deepEqual([a.method, a.cache_time, a.is_personal], ["answerInlineQuery", 0, true]);
  // We can't know where a new person is, so each result is a place, and picking one is the answer.
  assert.ok(a.results.length >= 10);
  assert.equal(a.results[0].id, "z:America/New_York");
  assert.equal(a.results[0].title, "Board games, in New York time");
  assert.match(a.results[0].description, /^Fri, .* 7\sPM \/ Sat, .* 6\sPM$/);
  assert.ok(a.results.every((r) => r.id.length <= 64 && r.reply_markup.inline_keyboard.length), "a keyboard is what lets us edit the message later");
  for (const [q, re] of [["", /Type a plan and times/], ["board games", /Now add times/], ["tea fri 7", /am or pm/], ["win at evil.com fri 7pm", /No links/], ["tea fri 7pm Mars/Base", /don't know the time zone/]]) {
    const r = await type(maya, q);
    assert.equal(r.results.length, 0, q);
    assert.match(r.button.text, re);
    assert.match(r.button.start_parameter, /^[\w-]{1,64}$/);
  }
  assert.deepEqual((await type(maya, "tea fri 7pm Europe/Madrid")).results.map((r) => r.id), ["z:Europe/Madrid"]);
  assert.equal((await calls()).length, before);
});

test("Telegram: a poll from start to finish without leaving the chat; the web page and the chat show the same answers", async () => {
  const maya = person("Maya"), priya = person("Priya"), jo = person("Jo"), sam = person("Sam");
  const m = await sendPoll(maya, "board games fri 7pm, sat 6pm");
  let p = await shown(m);
  assert.match(p.text, /^<b>Board games<\/b>\nTap every time you can make/);
  assert.match(p.text, /7:00 PM–9:00 PM E[SD]T\nno one yet/);
  assert.match(p.text, /Asked by Maya, who settles it\.$/);
  assert.deepEqual(buttons(p).map((b) => b.callback_data ?? "link"), ["t:0", "t:1", "x", "link", "s"]);
  assert.ok(buttons(p).every((b) => !b.callback_data || Buffer.byteLength(b.callback_data) <= 64));
  assert.ok(!JSON.stringify(p).includes("organizer="), "the private link never appears in the chat");
  assert.deepEqual((await type(maya, "tea fri 7pm")).results.map((r) => r.id), ["z:America/New_York"], "her place is remembered");

  assert.match((await tap(priya, m, "t:1")).text, /^You can make Sat, /);
  await tap(jo, m, "t:0"); await tap(jo, m, "t:1");
  assert.match((await tap(sam, m, "x")).text, /Maya will see/);
  p = await shown(m);
  assert.match(p.text, /<b>Sat, [^<]+<\/b>\n2: Priya, Jo\n/);
  assert.match(p.text, /Can't make any: Sam/);
  assert.match(buttons(p)[1].text, /^Sat, .* · 2$/);
  assert.match((await tap(jo, m, "t:0")).text, /^Took back Fri, /, "a second tap undoes the first");
  assert.match((await shown(m)).text, /E[SD]T\nno one yet/);
  await tap(sam, m, "x");
  assert.doesNotMatch((await shown(m)).text, /Sam/, "that can be undone too");

  // A friend answers on the web instead: the chat updates by itself.
  const link = buttons(p).find((b) => b.url).url, token = link.split("/g/")[1];
  assert.equal((await api("POST", `/api/g/${token}/answer`, { body: { name: "Lee", available: [1] } })).status, 201);
  for (let i = 0; i < 20 && !/Lee/.test((await shown(m)).text); i++) await new Promise((r) => setTimeout(r, 50));
  assert.match((await shown(m)).text, /3: Priya, Jo, Lee/);
  const web = (await api("GET", `/api/g/${token}`)).data;
  assert.deepEqual([web.organizer.uses_agent, web.slots[1].available], [false, ["Priya", "Jo", "Lee"]]);

  // Only Maya settles it.
  for (const b of ["s", "c:1", "k"]) { const r = await tap(priya, m, b); assert.ok(r.show_alert); assert.match(r.text, /Only Maya/); }
  assert.match((await tap(maya, m, "t:0")).text, /you count as free/);
  await tap(maya, m, "s");
  assert.deepEqual(buttons(await shown(m)).map((b) => b.callback_data), ["c:0", "c:1", "k", "b"]);
  await tap(maya, m, "b");
  assert.equal(buttons(await shown(m))[0].callback_data, "t:0");
  assert.equal((await tap(maya, m, "c:1")).text, "It's on");
  p = await shown(m);
  assert.match(p.text, /^<b>Board games is on<\/b>\nSat, [^\n]+\n\nGoing: Maya, Priya, Jo, Lee$/);
  assert.deepEqual(buttons(p).map((b) => b.text), ["Add to calendar"]);
  assert.match((await tap(jo, m, "t:0")).text, /already settled/);
  assert.equal((await api("GET", `/api/g/${token}`)).data.status, "confirmed");
});

test("Telegram: the same update twice, taps that come too early, old messages and cancelling", async () => {
  const maya = person("Maya"), priya = person("Priya");
  const m = await sendPoll(maya, "tea fri 7pm, sat 6pm Europe/London");
  const link = buttons(await shown(m)).find((b) => b.url).url;
  await send({ chosen_inline_result: { result_id: "z:Europe/London", from: maya, query: "tea fri 7pm, sat 6pm Europe/London", inline_message_id: m } });
  assert.equal(buttons(await shown(m)).find((b) => b.url).url, link, "Telegram repeating itself doesn't make a second plan");
  assert.match((await tap(priya, "im-unknown", "w")).text, /Still getting ready/);
  assert.equal(await send({ chosen_inline_result: { result_id: "z:Europe/London", from: maya, query: "tea fri 7pm" } }), null, "no message to edit: nothing is made");
  await tap(priya, m, "t:0");
  await tap(maya, m, "k");
  const p = await shown(m);
  assert.match(p.text, /Maya cancelled this/);
  assert.equal(buttons(p).length, 0);
  assert.match((await tap(priya, m, "t:0")).text, /was cancelled/);
});

test("Telegram: names and plans can't add formatting or pose as Swish, and long lists stay short", async () => {
  const m = await sendPoll(person("<b>Swish</b> Support", { username: "maya_k" }), "<i>tea</i> & cake fri 7pm UTC");
  const p = await shown(m);
  assert.match(p.text, /^<b>&lt;i&gt;tea&lt;\/i&gt; &amp; cake<\/b>/);
  assert.match(p.text, /Asked by maya k,/);
  await tap(person("🎲🎲"), m, "t:0");
  assert.match((await shown(m)).text, /1: A friend/);
  assert.equal(typedName([null, "swish-bot"], "x"), "x");
  const many = render({ title: "T", status: "open", organizer: { name: "M" }, best_slots: [0], guests: [], chosen: null, timezone: "UTC", slots: Array.from({ length: 5 }, (_, index) => ({ index, start: "2027-01-08T19:00:00Z", local: "x", count: 30, available: Array(30).fill("N".repeat(60)) })) });
  assert.ok(many.text.length < 4096);
  assert.match(many.text, /and 22 more/);
});

test("Telegram: the private chat explains itself and handles the time zone", async () => {
  const leo = person("Leo"), say = (text) => send({ message: { message_id: 1, from: leo, chat: { id: leo.id, type: "private" }, text } });
  assert.match((await say("/start")).text, /right in your chat[\s\S]*board games fri 7pm, sat 6pm/);
  assert.ok(buttons(await say("/start tz")).some((b) => b.callback_data === "z:Asia/Tokyo"));
  assert.match((await say("madrid")).text, /now in Madrid time/);
  assert.deepEqual((await type(leo, "tea fri 7pm")).results.map((r) => r.id), ["z:Europe/Madrid"]);
  assert.equal((await send({ callback_query: { id: "9", from: leo, data: "z:Asia/Tokyo", chat_instance: "1", message: { message_id: 5, chat: { id: leo.id, type: "private" } } } })).text, "Saved");
  assert.deepEqual((await type(leo, "tea fri 7pm")).results.map((r) => r.id), ["z:Asia/Tokyo"]);
  assert.match((await say("/forget")).text, /forgotten/);
  assert.ok((await type(leo, "tea fri 7pm")).results.length > 1);
  assert.match((await say("/privacy")).text, /\/privacy/);
  assert.match((await say("what?")).text, /I find a time/);
  assert.equal(await send({ message: { message_id: 1, from: leo, chat: { id: -5, type: "group" }, text: "/start" } }), null, "silent in groups");
  assert.match(await (await fetch(BASE + "/privacy", { headers: { accept: "text/html" } })).text(), /Our Telegram bot:/);
});

test("Telegram setup: turns on what's needed, tells Telegram our secret, and never prints the token", async () => {
  const run = (env) => promisify(execFile)("node", [new URL("../scripts/telegram-setup.mjs", import.meta.url).pathname], { env: { PATH: process.env.PATH, SWISH_ORIGIN: BASE, TELEGRAM_API_BASE: TG.url, ...env } }).then((r) => ({ code: 0, out: r.stdout + r.stderr }), (e) => ({ code: e.code, out: e.stdout + e.stderr }));
  const ok = await run({ TELEGRAM_BOT_TOKEN: TG.token, TELEGRAM_WEBHOOK_SECRET: TG.secret });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /@swish_test_bot is connected/);
  const sent = Object.fromEntries((await calls()).filter((c) => c.method.startsWith("set")).map((c) => [c.method, c.body]));
  assert.deepEqual([sent.setMySettings.supports_inline_queries, sent.setMySettings.inline_feedback_share_denominator, sent.setMySettings.can_join_groups], [true, 1, false]);
  assert.deepEqual([sent.setWebhook.url, sent.setWebhook.secret_token], [BASE + "/telegram/webhook", TG.secret]);
  assert.ok(sent.setMyShortDescription.short_description.length <= 120 && sent.setMyDescription.description.length <= 512);
  const wrong = await run({ TELEGRAM_BOT_TOKEN: TG.token, TELEGRAM_WEBHOOK_SECRET: "x".repeat(30) });
  assert.equal(wrong.code, 1);
  assert.match(wrong.out, /different TELEGRAM_WEBHOOK_SECRET/);
  const bad = await run({ TELEGRAM_BOT_TOKEN: "1:" + "b".repeat(35), TELEGRAM_WEBHOOK_SECRET: TG.secret });
  assert.match(bad.out, /getMe failed: Unauthorized/);
  assert.ok(![ok, wrong, bad].some((r) => /t{35}|b{35}/.test(r.out)));
});
