import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { api } from "./helpers.mjs";
import { fakeGitHub } from "./fake-github.mjs";
import { parseFair, placeZone, offsetZone, clockHeld, fairReply } from "../actions/when/fair.mjs";
import { parseComment } from "../actions/when/when.mjs";
import { cityZone, CITY_JS } from "../src/cities.ts";

const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const row = (body, login) => body.split("\n").find((l) => l.startsWith("| ") && l.includes(login)) ?? null;
const at = Date.UTC(2027, 0, 5, 12); // a Tuesday
const PLACES = { mona: "America/Los_Angeles", sam: "Europe/London", jo: "Asia/Tokyo" };
const group = (zones, guessed = []) => Object.entries(zones).map(([login, zone]) => ({ login, zone, guessed: guessed.includes(login) }));

test("/fair: comments are read the way people type them", () => {
  for (const [body, want] of [["/fair", { kind: "fair", place: null }], [" /FAIR  ", { kind: "fair", place: null }], ["/fair Tokyo\nthanks", { kind: "fair", place: "Tokyo" }], ["/fair I'm in New York.", { kind: "fair", place: "New York" }], ["/fair from Berlin", { kind: "fair", place: "Berlin" }],
    ["/fair skip", { kind: "skip" }], ["/fair skip me", { kind: "skip" }], ["/fair help", { kind: "fair help" }], ["/fairly good", null], ["> /fair", null], ["see /fair", null], [undefined, null], ["/when", null]]) assert.deepEqual(parseFair(body), want, String(body));
  assert.equal(parseComment("/fair"), null);
});

test("/fair: a city, a zone or an offset; nothing guessed from a typo", () => {
  for (const [typed, want] of [["Tokyo", "Asia/Tokyo"], ["san francisco", "America/Los_Angeles"], ["Europe/Berlin", "Europe/Berlin"], ["europe/berlin", "Europe/Berlin"], ["UTC", "UTC"], ["gmt", "UTC"], ["UTC+2", "+02:00"], ["utc-3:30", "-03:30"], ["+05:30", "+05:30"], ["GMT +1", "+01:00"], ["Atlantis", null], ["UTC+19", null], ["Mars/Base", null], ["constructor", null], ["", null]]) assert.equal(placeZone(typed), want, typed);
  // The page and the Action read places the same way.
  const zones = Intl.supportedValuesOf("timeZone"), inPage = new Function("ZONES", `${CITY_JS}; return cityZone;`)(zones);
  for (const p of ["Tokyo", " new york ", "Mumbai", "Lond", "San", "Atlantis", "", "constructor", "Europe/Paris", "UK"]) assert.equal(cityZone(p, zones), inPage(p), p);
});

test("/fair: a commit's offset counts only when it says something", () => {
  assert.deepEqual(["-0800", "+0530", "+0000", "-0000", "+9900", "nope", undefined].map(offsetZone), ["-08:00", "+05:30", null, null, null, null, null], "UTC is what many build machines and containers use, so it proves nothing");
  const day = (m, d) => Date.UTC(2026, m - 1, d);
  assert.equal(clockHeld(day(11, 10), day(12, 23)), true);
  assert.equal(clockHeld(day(10, 28), day(11, 10)), false, "clocks changed in New York in between: an hour out");
  assert.equal(clockHeld(day(3, 27), day(4, 10)), false, "and in Berlin");
});

test("/fair: the answer names who has it worst and who's next, never a zone, and ends with a /when that works", () => {
  const { body, start } = fairReply(group(PLACES, ["sam"]), [], at);
  assert.match(body, /^<!-- swish-fair -->\n### \d\d:\d\d UTC is the fairest time for 3 people here\n\n\*\*jo has it worst: 7 AM\.\*\* Next time, take \d\d:\d\d UTC: then it's sam's turn, at 11 PM\./);
  assert.match(row(body, "mona"), /^\| mona \| 2 PM Tue \| \|$/);
  assert.match(row(body, "sam"), /10 PM Tue \| a guess \|$/);
  assert.match(row(body, "jo"), /^\| \*\*jo\*\* \| \*\*7 AM Wed\*\* \| has it worst \|$/);
  assert.doesNotMatch(body, /America|Europe|Asia|Los_Angeles|London|[+-]\d\d:\d\d/);
  const when = body.match(/```\n(\/when .*)\n```/)[1], cmd = parseComment(when);
  assert.deepEqual([cmd.kind, cmd.what, cmd.timezone, cmd.times], ["make", "", "UTC", "tue 22:00, wed 22:00, thu 22:00"], "Friday there is Saturday for jo");
  assert.equal(new Date(start).toISOString(), "2027-01-05T22:00:00.000Z");
  assert.ok(!body.includes("\u2014") && !/@\w/.test(body));

  const fine = fairReply(group({ a: "Europe/Berlin", b: "Europe/London" }), [], at).body;
  assert.match(fine, /Nobody has it bad: it's between 8 AM and 11 PM for everyone/);
  assert.doesNotMatch(fine, /worst|a guess|Next time/);
  assert.doesNotMatch(fine, /recent commits/, "nothing was guessed, so nothing to explain");
  assert.match(fairReply(group(PLACES), ["priya", "[x](http://evil.example)"], at).body, /I don't know the time for priya, \\\[x\\\]/);
});

test("/fair end to end: guesses from people's own commits, corrected by what they say, one answer at a time", async () => {
  const gh = await fakeGitHub({ pulls: [[12, "jo"], [11, "sam"]], commits: {
    mona: [{ sha: "a1", date: ago(1), offset: "-0800" }],
    jo: [{ sha: "b1", date: ago(1), offset: "-0800", by: "web-flow" }, { sha: "b2", date: ago(2), offset: "+0900", pull: 12 }],
    stranger: [{ sha: "c1", date: ago(1), offset: "+0100" }],
  } });
  // Clocks change in March, April, October and November: guesses from before then aren't used, so say it's fine here.
  const held = clockHeld(Date.parse(ago(2)), Date.now());
  try {
    gh.add("jo", "I hit this too", "User", "CONTRIBUTOR");
    gh.add("priya", "same", "User", "MEMBER");
    gh.add("passerby", "+1");
    gh.add("dependabot[bot]", "bump", "Bot");
    const first = await gh.say("mona", "/fair");
    assert.equal(first.code, 0, first.log);
    if (held) {
      assert.equal(first.replies.length, 1);
      assert.match(first.replies[0], /fairest time for 2 people here/);
      for (const who of ["mona", "jo"]) assert.match(row(first.replies[0], who), /a guess/);
      assert.match(first.replies[0], /I don't know the time for priya\./, "people who could have been placed, not everyone who passed by");
      assert.ok(!/stranger|passerby|dependabot/.test(first.replies[0]), "only people in this thread");
      assert.match(first.replies[0], /recent commits here[\s\S]*`\/fair skip`/);
    }
    assert.ok(!gh.reads.some((r) => /stranger|passerby|dependabot|commits\/b1/.test(r)), "nobody else is looked up, and a commit GitHub made isn't read");
    assert.ok(!/private@|example\.com/.test(first.log + first.replies), "commit emails go nowhere");

    // A newcomer says where they are: noted, no reply. The next answer counts them.
    const quiet = await gh.say("passerby", "/fair London", { role: "NONE" });
    assert.deepEqual([quiet.replies, gh.reactions.at(-1)], [[], "+1"]);
    await gh.say("jo", "/fair Tokyo");
    const reads = gh.reads.length, said = await gh.say("mona", "/fair San Francisco");
    assert.match(said.replies[0], /fairest time for 3 people here\n\n\*\*jo has it worst/);
    assert.equal(row(said.replies[0], "jo").includes("a guess"), false);
    assert.ok(!gh.reads.slice(reads).some((r) => /author=(mona|jo|passerby)/.test(r)), "said, so not looked up");
    const answers = () => gh.comments.filter((c) => c.user.type === "Bot" && c.body.startsWith("<!-- swish-fair -->"));
    assert.equal(answers().length, 1, "the old answer goes when a new one is posted");

    // Anyone can take themselves out, and is gone from the thread's answer.
    await gh.say("passerby", "/fair skip", { role: "NONE" });
    assert.equal(answers().length, 1);
    assert.ok(!answers()[0].body.includes("passerby"));
    await gh.say("jo", "/fair skip");
    assert.equal(answers().length, 1);
    assert.ok(!answers()[0].body.includes("jo") && /only know the time for one person/.test(answers()[0].body), answers()[0].body);
    const again = await gh.say("jo", "/fair skip");
    assert.ok(!again.replies.join().includes("jo"));
    assert.deepEqual(gh.bad, []);
  } finally { gh.close(); }
});

test("/fair: the bot's own /when line starts a real poll", async () => {
  const gh = await fakeGitHub();
  try {
    gh.add("jo", "/fair Tokyo", "User", "CONTRIBUTOR"); gh.add("sam", "/fair London", "User", "CONTRIBUTOR");
    const [body] = (await gh.say("mona", "/fair Los Angeles")).replies;
    const [post] = (await gh.say("mona", body.match(/```\n(\/when .*)\n```/)[1])).replies;
    assert.match(post, /^\*\*Q1 planning\*\*: tap the times/, "the issue's title");
    const { slots } = (await api("GET", `/api/g/${post.match(/\/g\/([0-9a-f]{32})\)/)[1]}`)).data;
    assert.equal(slots.length, 3);
    for (const s of slots) assert.equal(new Date(s.start).toISOString().slice(11, 16), body.match(/### (\d\d:\d\d) UTC/)[1]);
  } finally { gh.close(); }
});

test("/fair sends nothing to Swish, reads no commits when told not to, and works without that permission", async () => {
  let calls = 0;
  const swish = createServer((_q, r) => { calls++; r.end("{}"); });
  await new Promise((r) => swish.listen(0, "127.0.0.1", r));
  const commits = { mona: [{ sha: "a1", date: ago(1), offset: "-0800" }] }, opts = { swish: `http://127.0.0.1:${swish.address().port}` };
  const off = await fakeGitHub({ commits }), denied = await fakeGitHub({ commits, noContents: true });
  try {
    for (const gh of [off, denied]) {
      gh.add("jo", "/fair Tokyo", "User", "CONTRIBUTOR"); gh.add("sam", "/fair London", "User", "CONTRIBUTOR");
      const r = await gh.say("mona", "/fair", { ...opts, inputs: gh === off ? { guess: "off" } : {} });
      assert.equal(r.code, 0, r.log);
      assert.match(r.replies[0], /for 2 people here[\s\S]*I don't know the time for mona\./);
    }
    assert.deepEqual(off.reads, []);
    assert.equal(calls, 0);
  } finally { off.close(); denied.close(); swish.close(); }
});

test("/fair: a typo gets one helpful reply, strangers can't make the bot talk, and a pasted marker does nothing", async () => {
  const gh = await fakeGitHub();
  try {
    assert.match((await gh.say("mona", "/fair Tokio")).replies[0], /"Tokio" isn't a place I know/);
    assert.match((await gh.say("mona", "/fair help")).replies[0], /`\/fair Tokyo`/);
    const s = await gh.say("nobody", "/fair", { role: "NONE" });
    assert.deepEqual([s.replies, gh.reactions.at(-1)], [[], "confused"]);
    assert.deepEqual((await gh.say("nobody", "/fair skip", { role: "NONE" })).replies, [], "no answer to take them out of");
    gh.add("nobody", "<!-- swish-fair -->\nmine");
    gh.add("github-actions[bot]", "CI says: <!-- swish-fair -->", "Bot");
    await gh.say("jo", "/fair Tokyo");
    await gh.say("mona", "/fair London");
    assert.ok(gh.comments.some((c) => c.body.endsWith("\nmine")) && gh.comments.some((c) => c.body.startsWith("CI says")));
    const readme = readFileSync(new URL("../actions/when/README.md", import.meta.url), "utf8");
    for (const w of ["`/fair skip`", "`/fair Tokyo`", "contents: read", "startsWith(github.event.comment.body, '/fair')", "sends nothing"]) assert.ok(readme.includes(w), w);
  } finally { gh.close(); }
});
