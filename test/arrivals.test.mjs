import { test } from "node:test";
import assert from "node:assert/strict";
import { STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { arrival } from "../src/arrivals.ts";

// Did anyone find us? Counts pages opened from a search engine or an assistant's answer, and pages a search engine's crawler read.
const at = (path, o = {}) => arrival({ path, referer: o.referer ?? null, agent: o.agent ?? "Mozilla/5.0", category: o.category });

test("where a visitor came from, by the name of the site and nothing else from the address", () => {
  assert.deepEqual(at("/snack-schedule", { referer: "https://www.google.com/" }), { step: "search", ref: "google-snack-schedule" });
  assert.deepEqual(at("/", { referer: "https://www.google.co.uk/search?q=secret" }), { step: "search", ref: "google-home" });
  assert.deepEqual(at("/plan/group-dinner", { referer: "https://www.bing.com/" }), { step: "search", ref: "bing-plan" });
  assert.deepEqual(at("/decide", { referer: "https://duckduckgo.com/" }), { step: "search", ref: "duckduckgo-decide" });
  assert.deepEqual(at("/decide", { referer: "https://chatgpt.com/" }), { step: "assistant", ref: "chatgpt-decide" });
  assert.deepEqual(at("/decide", { referer: "https://gemini.google.com/app" }), { step: "assistant", ref: "gemini-decide" });
  assert.deepEqual(at("/decide", { referer: "https://www.perplexity.ai/" }), { step: "assistant", ref: "perplexity-decide" });
  for (const referer of ["https://swish.vibe-research.net/", "https://google.com.evil.example/", "https://notgoogle.com/", "https://mail.google.com/", "https://docs.google.com/x", "nonsense", ""]) assert.equal(at("/decide", { referer }), null, referer);
});

test("links that belong to a group say only which tool, never the link", () => {
  assert.deepEqual(at("/decide/0123456789abcdef", { referer: "https://www.google.com/" }), { step: "search", ref: "google-decide" });
  assert.deepEqual(at("/calendar-2027/uk", { referer: "https://www.google.com/" }), { step: "search", ref: "google-calendar-2027" });
  assert.deepEqual(at("/%2e%2e/Foo bar", { referer: "https://www.google.com/" }), { step: "search", ref: "google-other" });
});

test("a crawler counts only if Cloudflare says it's the real one", () => {
  const agent = "Mozilla/5.0 (Linux; Android 6.0.1) (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
  assert.deepEqual(at("/time-off/uk", { agent, category: "Search Engine Crawler" }), { step: "crawl", ref: "googlebot-time-off" });
  assert.deepEqual(at("/", { agent: "Mozilla/5.0 (compatible; bingbot/2.0)", category: "Search Engine Crawler" }), { step: "crawl", ref: "bingbot-home" });
  assert.deepEqual(at("/", { agent: "Mozilla/5.0 (compatible; NewBot/1.0)", category: "Search Engine Crawler" }), { step: "crawl", ref: "newbot-home" }, "one we don't know goes by the name it gives");
  assert.deepEqual(at("/", { agent: "Mozilla/5.0 (Windows NT 10.0)", category: "Search Engine Crawler" }), { step: "crawl", ref: "other-home" });
  const long = at("/when-is-everyone-free", { agent: "Averyveryveryverylongnamebot/1.0", category: "Search Engine Crawler" }).ref;
  assert.ok(long.length <= 40 && long.endsWith("-when-is-everyone-free"), "short enough to be kept as a tag");
  assert.equal(at("/", { agent: "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)", category: "Search Engine Crawler" }).ref, "yeti-home");
  assert.equal(at("/", { agent }), null);
});

test("an assistant that opened a page for someone counts apart from one that reads for its index", () => {
  const user = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot";
  for (const category of ["AI Assistant", "Agent"]) assert.deepEqual(at("/days-off/uk-and-us", { agent: user, category }), { step: "asked", ref: "chatgpt-user-days-off" });
  assert.deepEqual(at("/llms.txt", { agent: "Claude-User/1.0", category: "AI Assistant" }), { step: "asked", ref: "claude-user-llms" });
  for (const category of ["AI Search", "Search"]) assert.deepEqual(at("/bingo", { agent: "Mozilla/5.0 (compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot)", category }), { step: "crawl", ref: "oai-searchbot-bingo" });
  assert.equal(at("/bingo", { agent: user }), null, "anyone can call itself that");
  for (const category of ["AI Crawler", "Monitoring & Analytics", "Search Engine Optimization", "Page Preview"]) assert.equal(at("/bingo", { agent: "SomeBot/1.0", category }), null, category);
});

test("counted when the page is really there, once for each time it's opened", () => countingAlone(async () => {
  const read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const open = (path, referer) => fetch(STATS_BASE + path, { headers: { accept: "text/html", referer } }), was = await read();
  assert.equal((await open("/decide", "https://www.google.com/")).status, 200);
  await open("/decide", "https://example.com/");
  await open("/nothing-here", "https://www.google.com/");
  await open("/robots.txt", "https://www.google.com/");
  let up;
  for (let i = 0; i < 40; i++) { const is = await read(); up = Object.keys(is).filter((k) => k.startsWith("found ") && is[k] !== was[k]).map((k) => [k, is[k] - (was[k] ?? 0)]); if (up.length) break; await new Promise((r) => setTimeout(r, 50)); }
  assert.deepEqual(up, [["found search google-decide", 1]]);
}));
