import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, api } from "./helpers.mjs";

const slot = (d) => new Date(Math.ceil(Date.now() / 3600000) * 3600000 + d * 86400000).toISOString();
const page = async (path) => (await fetch(BASE + path, { headers: { accept: "text/html", "cf-connecting-ip": "10.99.1.1" } })).text();
const guestPage = async () => {
  const made = (await api("POST", "/api/group-links", { body: { name: "Maya", what: "Raid", times: [slot(3), slot(4)], timezone: "UTC" } })).data;
  return page("/g/" + made.group_link.split("/g/")[1]);
};

test("after answering: the box asks this group about something else, with one-tap ideas and no preset name", async () => {
  const html = await guestPage(), host = html.slice(html.indexOf('<div id="host" hidden>'), html.indexOf('<div class="cta" id="cta"'));
  assert.match(host, /Ask this group about something else/);
  assert.match(host, /id="w-title" maxlength="120" value="">/);
  assert.match(host, /<div class="w-ideas"[^>]*>(<button type="button">[\w ]+<\/button>){4}<\/div>/);
  assert.match(html, /\$\("host"\)\.hidden = false;\s*suggestNext\(\);/);
  assert.ok(!html.includes("\u2014"));
});

test("the suggested times: same weekday and clock time, at least a week on, all ahead, even across a clock change", async () => {
  const html = await guestPage(), from = html.indexOf("let suggested = false;"), code = html.slice(from, html.indexOf("function showCta()", from));
  const run = (plan, now, zone = "America/New_York") => {
    const was = process.env.TZ, Real = Date;
    process.env.TZ = zone;
    try {
      const Fake = class extends Real { constructor(...a) { super(...(a.length ? a : [now])); } };
      let got;
      new Function("plan", "document", "CustomEvent", "Date", `${code}; suggestNext(); suggestNext();`)(plan, { dispatchEvent: (e) => { assert.equal(got, undefined, "only once, so edits aren't lost"); got = e.detail; } }, class { constructor(_, o) { this.detail = o.detail; } }, Fake);
      return { ...got, starts: got.starts.map((d) => new Real(d).toISOString()) };
    } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
  };
  const at = (start, hours = 2) => ({ start, end: new Date(Date.parse(start) + hours * 3600000).toISOString() });
  // Friday and Saturday 7 PM in New York, asked on the Wednesday before.
  const open = run({ status: "open", slots: [at("2027-01-09T00:00:00.000Z"), at("2027-01-10T00:00:00.000Z")] }, Date.UTC(2027, 0, 6));
  assert.deepEqual(open, { starts: ["2027-01-16T00:00:00.000Z", "2027-01-17T00:00:00.000Z"], minutes: 120, lead: "While we're at it: " });
  // Opened three weeks later: moved on until every time is ahead.
  assert.deepEqual(run({ status: "confirmed", slots: [at("2027-01-09T00:00:00.000Z", 1)] }, Date.UTC(2027, 0, 30, 12)), { starts: ["2027-02-06T00:00:00.000Z"], minutes: 60, lead: "Next one: " });
  // Clocks change on March 14: still 7 PM.
  assert.deepEqual(run({ status: "open", slots: [at("2027-03-13T00:00:00.000Z")] }, Date.UTC(2027, 2, 10)).starts, ["2027-03-19T23:00:00.000Z"]);
});

test("other link makers are unchanged: a preset name, and their own message", async () => {
  const p = await page("/plan/group-dinner");
  assert.ok(!p.includes('class="w-ideas"') && p.includes(">More options</a>"));
  assert.match(p, /const text = lead \? .* : g\.share_text;/);
});
