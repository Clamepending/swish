import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, api } from "./helpers.mjs";

// What chat apps' link-preview crawlers actually send: "Accept: */*" and their own user agent.
const BOTS = {
  whatsapp: "WhatsApp/2.23.20.0 A",
  imessage: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
  slack: "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  discord: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  telegram: "TelegramBot (like TwitterBot)",
  linkedin: "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
};
const as = (ua, path, method = "GET") => fetch(BASE + path, { method, headers: { "user-agent": ua, accept: "*/*" } });

async function links() {
  const reg = await api("POST", "/api/register", { body: { owner: { name: "Unfurl Host" } } });
  const key = reg.data.api_key;
  const slot = new Date(Date.now() + 3 * 86400000).toISOString();
  const g = await api("POST", "/api/group-plans", { key, body: { title: "Dinner next week", timezone: "UTC", slots: [slot] } });
  const inv = await api("POST", "/api/invites", { key, body: {} });
  return { guest: new URL(g.data.group_plan.guest_link).pathname, invite: new URL(inv.data.invite.url).pathname };
}

test("chat-app preview crawlers get HTML with a preview card for guest links, invites, the homepage and public pages", async () => {
  const { guest, invite } = await links();
  for (const path of [guest, invite, "/", "/u/swish-demo"]) {
    for (const [name, ua] of Object.entries(BOTS)) {
      const res = await as(ua, path);
      assert.equal(res.status, 200, `${name} ${path}`);
      assert.match(res.headers.get("content-type"), /text\/html/, `${name} ${path}`);
      const body = await res.text();
      const at = body.indexOf('property="og:image"');
      assert.ok(at > 0 && at < 32768, `${name} ${path}: og:image within the first 32 KB`);
    }
  }
  const page = await (await as(BOTS.whatsapp, guest)).text();
  assert.match(page, /<meta property="og:title" content="Dinner next week: pick the times that work for you">/);
});

test("agents still get markdown from the same links", async () => {
  const { guest, invite } = await links();
  for (const path of [guest, invite, "/"]) {
    for (const ua of ["", "curl/8.5.0", "python-httpx/0.27", "Claude-User (claude-code/2.0; +https://www.anthropic.com)"]) {
      const res = await fetch(BASE + path, { headers: { "user-agent": ua, accept: "*/*" } });
      assert.match(res.headers.get("content-type"), /text\/markdown/, `${ua || "(none)"} ${path}`);
    }
  }
});

// Search engines read the same pages people do. Several crawlers send "Accept: */*", like curl.
// Each visit here comes from its own address, so the per-address limits of this file's other tests don't count.
let visits = 0;
const crawl = (ua, path) => fetch(BASE + path, { headers: { "user-agent": ua, accept: "*/*", "cf-connecting-ip": `10.89.${Math.floor(++visits / 250)}.${(visits % 250) + 1}` } });
const SEARCH_BOTS = {
  google: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "google's test tool": "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
  bing: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/143.0.0.0 Safari/537.36",
  duckduckgo: "DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)",
  yandex: "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
  seznam: "Mozilla/5.0 (compatible; SeznamBot/4.0; +https://o-seznam.cz/napoveda/vyhledavani/en/seznambot-crawler/)",
  naver: "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
  mojeek: "Mozilla/5.0 (compatible; MojeekBot/0.11; +https://www.mojeek.com/bot.html)",
  chatgpt: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot",
  claude: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +searchbot@anthropic.com)",
  perplexity: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
};

test("search engines get the page people see, not the instructions for agents", async () => {
  const people = await (await fetch(`${BASE}/`, { headers: { accept: "text/html" } })).text(), shape = (html) => [html.match(/<title>[^<]+/)?.[0], (html.match(/<a /g) ?? []).length];
  for (const path of ["/", "/when", "/u/swish-demo"]) for (const [name, ua] of Object.entries(SEARCH_BOTS)) {
    const res = await crawl(ua, path);
    assert.match(res.headers.get("content-type"), /text\/html/, `${name} ${path}`);
    if (path === "/") assert.deepEqual(shape(await res.text()), shape(people), name);
  }
  for (const accept of ["*/*", "text/html"]) assert.match((await fetch(`${BASE}/`, { headers: { accept, "user-agent": "curl/8.5.0" } })).headers.get("vary") ?? "", /accept, user-agent/i, "a cache must not mix the two");
});

test("a search engine that starts at the homepage and follows links finds every page in the sitemap", async () => {
  const read = async (path) => { const res = await crawl(SEARCH_BOTS.bing, path); return { res, html: /text\/html/.test(res.headers.get("content-type")) ? await res.text() : "" }; };
  const listed = [...(await (await crawl(SEARCH_BOTS.bing, "/sitemap.xml")).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(listed.length > 90, `${listed.length}`);
  const seen = new Set(["/"]), queue = ["/"], wrong = [];
  while (queue.length) {
    const batch = await Promise.all(queue.splice(0, 6).map(async (path) => ({ path, ...(await read(path)) })));
    for (const { path, res, html } of batch) {
      if (res.status !== 200) wrong.push(`${path}: ${res.status}`);
      if (!html) continue;
      const own = html.match(/<link rel="canonical" href="https?:\/\/[^/"]+([^"]*)"/)?.[1];
      if (own === undefined || (own || "/") !== path) wrong.push(`${path}: its canonical address is ${own}`); // links carry ?ref=, so a page has to say which address counts
      if (!/<title>[^<]{10,}/.test(html) || !/<meta name="description" content="[^"]{40,}/.test(html)) wrong.push(`${path}: no title or description`);
      if (/noindex/.test(res.headers.get("x-robots-tag") ?? "") || /name="robots" content="noindex/.test(html)) wrong.push(`${path}: noindex`);
      for (const [, href] of html.matchAll(/<a [^>]*href="([^"]+)"/g)) {
        const to = new URL(href.replaceAll("&amp;", "&"), new URL(path, "https://swish.vibe-research.net"));
        if (to.hostname === "swish.vibe-research.net" && listed.includes(to.pathname) && !seen.has(to.pathname)) { seen.add(to.pathname); queue.push(to.pathname); }
      }
    }
  }
  assert.deepEqual(wrong, []);
  const forAgents = /\.(md|txt|json)$/;
  assert.deepEqual(listed.filter((p) => !seen.has(p) && !forAgents.test(p)), [], "in the sitemap, but no page links to it");
});

test("HEAD answers like GET without a body, for pages and images", async () => {
  const { guest } = await links();
  for (const path of [guest, "/", "/og-plan.png", "/favicon.ico"]) {
    const res = await as(BOTS.slack, path, "HEAD");
    assert.equal(res.status, 200, path);
    assert.equal((await res.arrayBuffer()).byteLength, 0, path);
  }
  assert.equal((await as(BOTS.slack, "/g/" + "0".repeat(32), "HEAD")).status, 404);
});

test("favicon and home-screen icon are served as PNGs", async () => {
  for (const path of ["/favicon.ico", "/favicon.png", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png"]) {
    const res = await fetch(BASE + path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("content-type"), "image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual([...bytes.slice(1, 4)], [0x50, 0x4e, 0x47], `${path} is a PNG`);
  }
});

test("text fields are at least 16px so iOS Safari doesn't zoom in when one is tapped", async () => {
  const html = { headers: { accept: "text/html" } };
  const tryHtml = (await api("GET", "/try", html)).data;
  assert.match(tryHtml, /input, textarea, select \{ font-size: 16px; \}/);
  const plan = (await api("GET", "/plan/group-dinner", html)).data;
  assert.match(plan, /\.widget input \{ font: inherit; font-size: 16px;/);
  assert.match(plan, /\.fb textarea, \.fb input \{ font: inherit; font-size: 16px;/);
});
