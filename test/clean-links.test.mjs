import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE } from "./helpers.mjs";
import { CAME_FROM_JS, cleanLinks } from "../src/clean-links.ts";

// Search engines read each address as a page of its own, and gave most of their visits to copies like /days-off?ref=midnight. So pages they may
// index link to clean addresses, and the page someone lands on works out where they came from.
const from = (address, referrer) => new Function("location", "document", `${CAME_FROM_JS}; return cameFrom();`)(new URL(address), { referrer });
const O = "https://swish.vibe-research.net";

test("links to our own pages lose the tag; other choices in an address stay, marked not to follow", () => {
  assert.equal(cleanLinks('<a href="/sealed?ref=home">x</a> <a class="b" href="/try?ref=plan-group-dinner">y</a>'), '<a href="/sealed">x</a> <a class="b" href="/try">y</a>');
  assert.equal(cleanLinks('<a href="/time-off/uk?days=15">15</a>'), '<a rel="nofollow" href="/time-off/uk?days=15">15</a>');
  assert.equal(cleanLinks('<a href="/time-off/uk?days=15&amp;ref=x">15</a>'), '<a rel="nofollow" href="/time-off/uk?days=15&amp;ref=x">15</a>');
  assert.equal(cleanLinks('<a href="/try?ref=page">x</a>', true), '<a rel="nofollow" href="/try?ref=page">x</a>', "a page that hides where people came from keeps its tags");
  for (const same of ['<a href="/sealed">x</a>', '<a href="https://example.com/a?ref=b">x</a>', '<a rel="nofollow" href="/a?b=c">x</a>', 'location.href = "/try?ref=x"', '<link href="/a?b=c">']) assert.equal(cleanLinks(same), same);
});

test("the tag someone would have had, from the page they came from", () => {
  assert.equal(from(`${O}/sealed?ref=ytqr`, `${O}/`), "ytqr", "a tag in the address wins");
  assert.equal(from(`${O}/sealed`, `${O}/`), "home");
  assert.equal(from(`${O}/try`, `${O}/plan/group-dinner`), "plan-group-dinner");
  assert.equal(from(`${O}/try`, `${O}/connect/claude`), "connect-claude");
  assert.equal(from(`${O}/fair`, `${O}/days-off/uk-and-us`), "daysoff", "never which countries");
  assert.equal(from(`${O}/decide`, `${O}/when-is-everyone-free`), "paste");
  assert.equal(from(`${O}/club`, `${O}/snack-schedule?ref=home`), "snacks");
  for (const [at, r] of [[`${O}/sealed`, ""], [`${O}/sealed`, "https://www.google.com/"], [`${O}/sealed`, "nonsense"], [`${O}/snack-schedule/0123456789abcdef`, `${O}/snack-schedule`], [`${O}/sealed`, `${O}/sealed`]]) assert.equal(from(at, r), undefined, `${at} from ${r}`);
});

test("no page a search engine may index sends it to a copy of a page", async () => {
  const get = async (p) => { const r = await fetch(BASE + p, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } }); return { type: r.headers.get("content-type") ?? "", robots: r.headers.get("x-robots-tag") ?? "", body: await r.text() }; };
  const paths = [...(await get("/sitemap.xml")).body.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || "/"), bad = [];
  assert.ok(paths.length > 100);
  for (let i = 0; i < paths.length; i += 8) await Promise.all(paths.slice(i, i + 8).map(async (p) => {
    const r = await get(p);
    if (!r.type.startsWith("text/html") || /noindex/.test(r.robots)) return;
    for (const [tag, href] of r.body.matchAll(/<a\b[^>]*\bhref="(\/[^"]*\?[^"]*)"[^>]*>/g)) if (!/rel="[^"]*nofollow/.test(tag)) bad.push(`${p} -> ${href}`);
  }));
  assert.deepEqual(bad, []);
  assert.ok((await get("/u/swish-demo")).body.includes('<a rel="nofollow" href="/try?ref=page"'), "agent pages send no referrer, so the tag stays");
});
