import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BASE, api, register } from "./helpers.mjs";
import { qrMatrix, qrText } from "../src/qr.ts";
import { splitZone } from "../src/times.ts";

// /when, used the way curl uses it: plain text in the body, form content type, no accept for HTML.
let n = 0;
const ip = () => `10.91.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const curl = async (path, data, headers = {}) => {
  const res = await fetch(BASE + path, { method: data === undefined ? "GET" : "POST", body: data, headers: { "user-agent": "curl/8.9.1", accept: "*/*", "cf-connecting-ip": ip(), ...(data === undefined ? {} : { "content-type": "application/x-www-form-urlencoded" }), ...headers } });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
const privateLink = (t) => t.match(/https?:\/\/\S+#organizer=[0-9a-f]{32}/)[0];
const answer = (link, body) => api("POST", `/api/g/${link.match(/\/g\/([0-9a-f]{32})/)[1]}/answer`, { ip: ip(), body });

test("curl /when: one line makes the link; the private link shows answers and settles it", async () => {
  const made = await curl("/when/maya", "board games fri 7pm, sat 6pm America/New_York");
  assert.equal(made.status, 200, made.text);
  assert.match(made.headers.get("content-type"), /text\/plain/);
  assert.equal(made.headers.get("cache-control"), "no-store");
  assert.match(made.text, /^Paste this in the group chat:\n\n {2}Board games: pick the times .* Maya is picking a time: https?:\/\/\S+\/g\/[0-9a-f]{32}\n/, "a person typed it, so no AI agent is named");
  assert.match(made.text, /Times \(America\/New_York\):\n {2}1\. Fri, .*7:00 PM–9:00 PM E[SD]T\n {2}2\. Sat, /);
  const link = privateLink(made.text);
  assert.ok(!made.text.split("\n")[2].includes("#organizer"), "the message for friends never has the private link");
  assert.ok(made.text.includes(qrText(link)), "the code opens the private page");

  assert.match((await curl("/when", link)).text, /0 answers so far[\s\S]*Nobody has answered yet/);
  await answer(link, { name: "Priya", available: [1] });
  await answer(link, { name: "Jo", available: [0, 1], note: "\u001b[2J\u001b]0;owned\u0007snacks" });
  await answer(link, { name: "Sam", decline: true });
  const tally = (await curl("/when", link)).text;
  assert.match(tally, /3 answers so far[\s\S]*\n {2}1\. Fri, .* 1: Jo\n\* 2\. Sat, .* 2: Priya, Jo\n/);
  assert.match(tally, /Sam can't make any of these/);
  assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(tally), "what friends type can't control the terminal");
  assert.match(tally, /-d "confirm 2 https?:/);

  const on = await curl("/when", `confirm 2 ${link}`);
  assert.match(on.text, /^It's on: Sat, [\s\S]*Going: Maya, Priya, Jo\./);
  assert.match((await curl("/when", link)).text, /^It's on: Sat, /);
  assert.equal((await curl("/when", `confirm 1 ${link}`)).status, 409);
});

test("curl /when: mistakes are explained in plain text, and nothing is made", async () => {
  for (const [body, re] of [
    ["", /^Find a time with friends, from your terminal\.[\s\S]*curl http/], ["board games", /Add some times/], ["tea fri 5", /add am or pm/], ["tea fri 5pm Mars/Base", /isn't a time zone I know/],
    ["win at evil.com fri 7pm", /can't contain a link/],
  ]) {
    const r = await curl("/when/maya", body);
    assert.equal(r.status, 400, body);
    assert.match(r.text, re);
    assert.ok(!r.text.includes("#organizer="));
  }
  assert.match((await curl("/when/swish-support", "tea fri 5pm")).text, /is reserved/);
  assert.equal((await curl("/when", "x".repeat(2001))).status, 413);
  const link = privateLink((await curl("/when", "tea fri 5pm, sat 5pm")).text);
  assert.equal((await curl("/when", link.slice(0, -4) + "0000")).status, 403, "a guess at the secret");
  assert.match((await curl("/when", `delete ${link}`)).text, /use "confirm 2 LINK"/);
  assert.match((await curl("/when", `cancel ${link}`)).text, /^Cancelled/);
  const busy = "10.92.0.1";
  let last;
  for (let i = 0; i < 62; i++) { last = await curl("/when", "tea fri 5pm", { "cf-connecting-ip": busy }); if (last.status === 429) break; }
  assert.equal(last.status, 429, "the same limits as every link made without an account");
});

test("curl /when: names, encoding and time zones", async () => {
  assert.match((await curl("/when/jo-ann", "tea+%26+cake%3A+sun+3pm+UTC")).text, /Tea & cake: pick .* Jo ann is picking a time/);
  assert.match((await curl("/when", "tea sun 3pm")).text, /The organizer is picking a time[\s\S]*Times \([A-Za-z_]+(\/[A-Za-z_]+)?\):[\s\S]*Tip: add your name/);
  assert.match((await curl("/when/zoë", "fri 5pm UTC")).text, /Hanging out: .* Zoë is picking/);
  assert.deepEqual(splitZone("standup tue 9am America/Argentina/Buenos_Aires"), { rest: "standup tue 9am", timezone: "America/Argentina/Buenos_Aires" });
  assert.deepEqual(splitZone("either/or fri 5pm"), { rest: "either/or fri 5pm", timezone: null });
});

test("/when explains itself: help for curl, a page for browsers; neither makes anything", async () => {
  const me = await register();
  const count = async () => (await api("GET", "/api/group-plans", { key: me.key })).data.group_plans.length;
  const before = await count();
  assert.match((await curl("/when")).text, /curl https?:\/\/\S+\/when\/maya -d "board games fri 7pm, sat 6pm"/);
  const page = await curl("/when", undefined, { accept: "text/html" });
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(page.text, /<h1>Find a time with friends, from your terminal<\/h1>/);
  assert.ok(page.text.includes('"ref":"when-page"') && !page.text.includes("\u2014"));
  assert.ok((await curl("/sitemap.xml")).text.includes("/when</loc>"));
  assert.equal(await count(), before);
  assert.match(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /curl https:\/\/swish\.vibe-research\.net\/when\/maya -d "/);
});

test("the QR code is exact: checked once against a standard library and two readers, and unchanged since", () => {
  const link = "https://swish.vibe-research.net/g/" + "a1".repeat(16) + "#organizer=" + "b2".repeat(16);
  const print = createHash("sha256").update(qrMatrix(link).map((r) => r.map(Number).join("")).join("\n")).digest("hex");
  assert.equal(print, "bda8030ba24a58600404c18e18c4326b14eb4a2ad01abe8c1c7cdacdf3d0eb5b");
  assert.equal(qrMatrix("x".repeat(135)), null, "too long: the link is shown alone");
  const lines = qrText(link).split("\n");
  assert.equal(lines.length, 23);
  assert.ok(lines.every((l) => l.replace(/\x1b\[[0-9;]*m/g, "").length === 45));
});
