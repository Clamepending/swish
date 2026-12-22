import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, api, register } from "./helpers.mjs";

const CLIENTS = ["claude", "chatgpt", "claude-code", "cursor"];
const html = { headers: { accept: "text/html" } };

test("setup guides: one indexable page per client, with the real MCP URL and HowTo data", async () => {
  for (const slug of CLIENTS) {
    const res = await api("GET", `/connect/${slug}`, html);
    assert.equal(res.status, 200, slug);
    assert.match(res.headers.get("content-type"), /text\/html/);
    assert.match(res.headers.get("cache-control"), /public/);
    assert.equal(res.headers.get("x-robots-tag"), null);
    const page = res.data;
    assert.ok(!/name="robots"/.test(page), `${slug} must be indexable`);
    assert.match(page, new RegExp(`<link rel="canonical" href="https?://[^"]+/connect/${slug}">`));
    assert.match(page, /<title>[^<]+· Swish<\/title>/);
    assert.match(page, /<meta name="description" content="[^"]{60,}">/);
    assert.match(page, /https?:\/\/[^\s<"]+\/mcp/, `${slug} shows the MCP URL`);
    assert.ok(page.includes(`href="/try?ref=connect-${slug}"`), `${slug} links to /try with its tag`);
    for (const other of CLIENTS.filter((c) => c !== slug)) assert.ok(page.includes(`href="/connect/${other}"`), `${slug} links ${other}`);
    const ld = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(ld["@type"], "HowTo");
    assert.ok(ld.step.length >= 3 && ld.step.every((s) => s.text && !/[<>]/.test(s.text)), `${slug} steps are plain text`);
    assert.ok(!page.includes("\u2014"), `${slug}: no em-dashes`);
    assert.ok(!/<script(?! type="application\/ld\+json")/.test(page), `${slug}: no executable scripts`);
  }
  const cc = (await api("GET", "/connect/claude-code", html)).data;
  assert.ok(cc.includes("/plugin install swish@swish") && cc.includes("claude mcp add --transport http swish"));
  const cursor = (await api("GET", "/connect/cursor", html)).data;
  assert.match(cursor, /&quot;mcpServers&quot;/);
});

test("the guides index lists every guide; unknown guides 404", async () => {
  for (const path of ["/connect", "/connect/"]) {
    const res = await api("GET", path, html);
    assert.equal(res.status, 200, path);
    for (const slug of CLIENTS) assert.ok(res.data.includes(`href="/connect/${slug}"`), slug);
  }
  assert.equal((await api("GET", "/connect/nope", html)).status, 404);
  assert.equal((await api("GET", "/connect/claude/", html)).status, 200);
});

test("sitemap lists /try, the guides and the demo page; only the demo's public page is indexable", async () => {
  const sitemap = (await api("GET", "/sitemap.xml")).data;
  for (const p of ["/try", "/connect", ...CLIENTS.map((c) => `/connect/${c}`), "/u/swish-demo"]) assert.ok(sitemap.includes(`${p}</loc>`), p);

  const demo = (await api("GET", "/u/swish-demo", html)).data;
  assert.ok(!/name="robots" content="noindex"/.test(demo), "demo page is indexable");
  assert.match(demo, /<link rel="canonical" href="https?:\/\/[^"]+\/u\/swish-demo">/);

  const a = await register({ name: "Private Person" });
  await api("PATCH", "/api/me", { key: a.key, body: { public_page: true } });
  const mine = (await api("GET", `/u/${a.handle}`, html)).data;
  assert.match(mine, /<meta name="robots" content="noindex">/, "real people's pages stay out of search");
  assert.ok(!sitemap.includes(a.handle));
});

test("the landing page links the guides and describes Swish for search engines", async () => {
  const page = (await api("GET", "/", html)).data;
  assert.ok(page.includes('href="/connect"'));
  assert.match(page, /<link rel="canonical" href="https?:\/\/[^"]+\/">/);
  const ld = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(ld["@type"], "SoftwareApplication");
  assert.equal(ld.offers.price, "0");
});

const USE_CASES = ["group-dinner", "find-a-time-with-friends", "ai-agent-scheduling-with-friends", "when2meet-alternative",
  "group-poll-without-account", "weekend-trip-poll", "pick-a-time-in-the-group-chat", "game-night-scheduler"];

test("use-case pages: indexable, FAQ data, and every path leads to /try", async () => {
  for (const slug of USE_CASES) {
    const res = await api("GET", `/plan/${slug}`, html);
    assert.equal(res.status, 200, slug);
    assert.match(res.headers.get("cache-control"), /public/);
    const page = res.data;
    assert.ok(!/name="robots"/.test(page), `${slug} must be indexable`);
    assert.match(page, new RegExp(`<link rel="canonical" href="https?://[^"]+/plan/${slug}">`));
    assert.match(page, /<meta property="og:image" content="https?:\/\/[^"]+\/og-plan\.png">/, `${slug} uses the plan card`);
    assert.ok((page.match(new RegExp(`href="/try\\?ref=plan-${slug}"`, "g")) || []).length >= 2, `${slug} has tagged /try calls to action at the top and bottom`);
    assert.ok(page.includes('href="/connect"'), `${slug} links the setup guides`);
    for (const other of USE_CASES.filter((u) => u !== slug)) assert.ok(page.includes(`href="/plan/${other}"`), `${slug} links ${other}`);
    const ld = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(ld["@type"], "FAQPage");
    assert.ok(ld.mainEntity.length >= 4 && ld.mainEntity.every((q) => q.name && q.acceptedAnswer.text));
    // The visible FAQ matches the structured data, as search engines require.
    for (const q of ld.mainEntity) assert.ok(page.includes(`<summary>${q.name.replace(/'/g, "&#39;")}</summary>`), q.name);
    assert.ok(!page.includes("\u2014"), `${slug}: no em-dashes`);
    // Swish can't message friends who answer by link, so no page may promise that an agent chases them.
    assert.ok(!/follows? up|chase|sends the link|remind/i.test(page), `${slug}: no follow-up claims`);
    // Two executable scripts: the inline group-link widget and the one-tap feedback prompt, both following the
    // page script rules.
    const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.equal(scripts.length, 2, `${slug}: widget and feedback scripts`);
    assert.ok(scripts.every((s) => !s.includes("`")), `${slug}: no backticks in page scripts`);
    assert.ok(scripts.some((s) => s.includes(`"ref":"plan-${slug}"`)), `${slug}: widget signups are tagged`);
    assert.ok(scripts.some((s) => s.includes(`"page":"plan","context":"${slug}"`)), `${slug}: feedback is tagged with the page`);
    for (const id of ["w-name", "w-title", "w-times", "w-make", "w-wa", "w-sms", "w-native", "w-copy"]) assert.ok(page.includes(`id="${id}"`), `${slug}: #${id}`);
    const csp = res.headers.get("content-security-policy");
    assert.match(csp, /script-src 'unsafe-inline'/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /form-action 'none'/);
  }
  assert.equal((await api("GET", "/plan/nope", html)).status, 404);
});

test("use-case pages are in the sitemap and linked from the landing page", async () => {
  const sitemap = (await api("GET", "/sitemap.xml")).data;
  for (const slug of USE_CASES) assert.ok(sitemap.includes(`/plan/${slug}</loc>`), slug);
  const landing = (await api("GET", "/", html)).data;
  assert.ok(landing.includes('href="/plan/group-dinner"') && landing.includes('href="/plan/find-a-time-with-friends"'));
});

test("the guest-link promise on the page matches the server: up to 30 answers", async () => {
  const page = (await api("GET", "/plan/find-a-time-with-friends", html)).data;
  assert.match(page, /up to 30 people/);
  const src = await (await import("node:fs/promises")).readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(src, /const GROUP_MAX_GUESTS = 30;/);
});

test("the /plan widget's calls work as written: sign up tagged plan-<slug>, then a group link anyone can open", async () => {
  // Exactly the two requests the widget sends.
  const reg = await api("POST", "/api/register", { body: { owner: { name: "Widget User" }, via: "try", ref: "plan-weekend-trip-poll" } });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const sat = new Date(Date.now() + 7 * 86400000); sat.setUTCHours(17, 0, 0, 0);
  const slots = [0, 7, 14].map((d) => new Date(sat.getTime() + d * 86400000).toISOString());
  const g = await api("POST", "/api/group-plans", { key: reg.data.api_key, body: { title: "Weekend trip", timezone: "America/Los_Angeles", slots, duration_minutes: 1440 } });
  assert.equal(g.status, 201, JSON.stringify(g.data));
  assert.ok(g.data.group_plan.share_text.includes(g.data.group_plan.guest_link));
  const guest = await fetch(BASE + new URL(g.data.group_plan.guest_link).pathname, html);
  assert.equal(guest.status, 200);
  // Every widget config is a duration the API accepts.
  const src = await (await import("node:fs/promises")).readFile(new URL("../src/guides.ts", import.meta.url), "utf8");
  for (const m of src.matchAll(/durationMinutes: (\d+)/g)) assert.ok(Number(m[1]) >= 5 && Number(m[1]) <= 1440, m[0]);
});
