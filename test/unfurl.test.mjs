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
