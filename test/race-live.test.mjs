import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { RACE_JS } from "../src/race-js.ts";
import { RACE_VIEW_JS } from "../src/race-view-js.ts";
import { RACE_CHAT_JS } from "../src/race-chat-js.ts";

// /race/twitch and /race/live: viewers type a word in Twitch chat and their marbles race on the stream.
const js = new Function(`${RACE_JS}\n${RACE_VIEW_JS}\n${RACE_CHAT_JS}; return { raceStart, raceStanding, chatLine, chatChannel, chatWord, chatList };`)();
const say = (tags, text, nick = "maya") => js.chatLine(`@${tags} :${nick}!${nick}@${nick}.tmi.twitch.tv PRIVMSG #swish :${text}`);
let k = 0;
const ip = () => `10.122.${Math.floor(Math.random() * 250)}.${(++k % 250) + 1}`;
const page = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };

test("chat: who said what, and who runs the stream", () => {
  assert.deepEqual(say("badges=;display-name=Maya;mod=0;user-id=12", "!race please"), { type: "say", id: "12", name: "Maya", text: "!race please", boss: false });
  assert.equal(say("badges=broadcaster/1,subscriber/0;display-name=Maya;mod=0;user-id=12", "!start").boss, true);
  assert.equal(say("badges=moderator/1;display-name=Jo;mod=1;user-id=13", "!start").boss, true);
  assert.equal(say("badges=;display-name=broadcaster/1;mod=0;user-id=14", "!start").boss, false, "a name can't make you the boss");
  assert.equal(say("badges=;display-name=;user-id=15", "hi").name, "maya", "no display name: the login");
  assert.equal(say("badges=;display-name=A\\sB;user-id=16", ":) mod=1 :x").text, ":) mod=1 :x");
  assert.equal(say("display-name=" + "x".repeat(60) + ";user-id=17", "hi").name.length, 25);
});

test("chat: pings, bans, reconnects, and lines that mean nothing to us", () => {
  assert.deepEqual(js.chatLine("PING :tmi.twitch.tv"), { type: "ping", text: ":tmi.twitch.tv" });
  assert.deepEqual(js.chatLine("@ban-duration=600;target-user-id=12 :tmi.twitch.tv CLEARCHAT #swish :maya"), { type: "gone", id: "12" });
  assert.deepEqual(js.chatLine(":tmi.twitch.tv CLEARCHAT #swish"), { type: "gone", id: "" });
  assert.equal(js.chatLine(":tmi.twitch.tv RECONNECT").type, "again");
  assert.equal(js.chatLine(":justinfan1.tmi.twitch.tv 366 justinfan1 #swish :End of /NAMES list").type, "in");
  for (const l of [":tmi.twitch.tv 001 justinfan1 :Welcome, GLHF!", ":tmi.twitch.tv CAP * ACK :twitch.tv/tags", "", "@msg-id=sub :tmi.twitch.tv USERNOTICE #swish :hi"]) assert.equal(js.chatLine(l), null, l);
});

test("the channel and the word", () => {
  for (const t of ["Swish_TV", "@swish_tv", "https://www.twitch.tv/Swish_TV", "twitch.tv/swish_tv?sr=a", " swish_tv "]) assert.equal(js.chatChannel(t), "swish_tv", t);
  for (const t of ["", "ab", "a b c", "https://evil.com/swish", "x,#other", "x".repeat(26)]) assert.equal(js.chatChannel(t), "", t);
  assert.deepEqual(["!Join", "marble now", "", "<b>", "!race\r\nJOIN #x"].map(js.chatWord), ["!join", "marble", "!race", "!race", "!race"]);
});

test("the list: everybody once, a limit, and out when they're banned", () => {
  const l = js.chatList(3);
  assert.deepEqual([l.add("1", "Maya"), l.add("1", "Maya"), l.add("2", "Jo"), l.add("3", "Sam"), l.add("4", "Leo")], [true, false, true, true, false]);
  l.remove("2"); l.remove("9");
  assert.deepEqual(l.people.map((p) => p.name), ["Maya", "Sam"]);
  l.remove(""); assert.equal(l.people.length, 0);
});

test("200 marbles: a race that ends, with everybody in it, inside the course, and quick enough to draw", () => {
  for (const [n, seed] of [[31, 5], [60, 6], [120, 7], [200, 8]]) {
    const r = js.raceStart(n, seed), xs = new Set(r.balls.map((b) => `${Math.round(b.x)},${Math.round(b.y)}`)); assert.equal(xs.size, n, "nobody starts on top of somebody");
    assert.ok(r.balls.every((b) => b.x > r.R && b.x < 360 - r.R), "inside the sides");
    const t = Date.now(); r.finish();
    assert.deepEqual([...r.order].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
    assert.ok(r.time < 75, `${n}: ${r.time} s`);
    assert.ok((Date.now() - t) / r.time < 250, `${n}: ${((Date.now() - t) / r.time).toFixed(0)} ms of work for a second of race`);
  }
});

test("the pages: setup is for search, the live one isn't, and only it may talk to Twitch", async () => {
  const setup = await page("/race/twitch"), live = await page("/race/live");
  assert.deepEqual([setup.status, live.status], [200, 200]);
  assert.match(live.headers.get("content-security-policy"), /connect-src [^;]*wss:\/\/irc-ws\.chat\.twitch\.tv/);
  assert.doesNotMatch(setup.headers.get("content-security-policy"), /twitch/);
  assert.match(live.headers.get("x-robots-tag"), /noindex/); assert.equal(setup.headers.get("x-robots-tag"), null);
  for (const p of [setup, live]) assert.ok(!/\u2014/.test(p.body), "no em dash");
  // Said before the first button, not only in the questions: streamers care about this.
  const said = setup.body.indexOf("Made with AI:"); assert.ok(said > 0 && said < setup.body.indexOf('id="l-demo"'), "the page says it was made with AI before anything can be tapped");
  assert.match(setup.body, /<summary>Was this made with AI\?<\/summary>/);
  assert.match(setup.body, /That&#39;s a game you install on Windows[^<]*made with AI|That's a game you install on Windows[^<]*made with AI/);
  assert.ok((await page("/sitemap.xml")).body.includes("/race/twitch</loc>"));
  assert.ok((await page("/privacy")).body.includes("/race/twitch"));
  assert.ok((await page("/race")).body.includes("/race/twitch"));
  const tv = await page("/race/tv"); assert.deepEqual([tv.status, tv.headers.get("location")], [302, "/race?ref=stream"]);
  assert.equal((await page("/race/nope")).status, 404);
});

test("counts", async () => {
  const ref = `live${Date.now().toString(36)}`;
  await countingAlone(async () => { for (const step of ["home", "copied", "demo", "live", "raced", "big", "touched"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, ip: ip(), body: { tool: "racelive", step, ref } })).status, 204, step); });
});
