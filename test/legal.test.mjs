import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE, api, register } from "./helpers.mjs";

const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const text = (html) => html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("/terms, /support and /privacy: public pages, in the sitemap and footers, with a contact and no em-dashes", async () => {
  const sitemap = (await get("/sitemap.xml")).body;
  for (const path of ["/privacy", "/terms", "/support"]) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);
    assert.ok(!/<script(?! type="application\/ld)/.test(r.body), `${path}: no scripts`);
    assert.ok(!r.body.includes("\u2014"), `${path}: no em-dashes`);
    assert.ok(r.body.includes("github.com/Clamepending/swish/issues"), `${path}: contact`);
    assert.ok(sitemap.includes(`${path}</loc>`), `${path} in the sitemap`);
    // Links between the pages go somewhere real.
    for (const [, href] of r.body.matchAll(/href="(\/[^"]*)"/g)) {
      const [p, hash] = href.split("#");
      const target = await get(p);
      assert.equal(target.status, 200, `${path} -> ${href}`);
      if (hash) assert.ok(target.body.includes(`id="${hash}"`), `${path} -> ${href}`);
    }
  }
  const footer = (await get("/connect")).body.match(/<footer>.*?<\/footer>/s)[0];
  for (const p of ["/privacy", "/terms", "/support"]) assert.ok(footer.includes(`href="${p}"`), p);
  assert.equal((await get("/terms/")).status, 200);
});

test("/privacy covers what the Claude and ChatGPT directories ask for", async () => {
  const page = text((await get("/privacy")).body);
  for (const [need, words] of [["what is collected", /What is stored/], ["purposes", /What it's used for/], ["recipients", /Resend delivers Swish's emails/],
    ["retention", /How long it's kept/], ["user controls", /Deleting your account/], ["contact", /Contact/], ["date", /Last updated: December \d+, 2026/]]) assert.match(page, words, need);
  assert.match(page, /Telegram carries the polls/);
  assert.ok(!page.includes("for good"), "deleted data stays in the recovery history for up to 30 days");
  // The only outside services the code calls are the ones named on the page.
  const src = ["index", "email", "oauth", "mcp", "stats"].map((f) => readFileSync(new URL(`../src/${f}.ts`, import.meta.url), "utf8")).join("\n");
  assert.deepEqual([...new Set([...src.matchAll(/https:\/\/api\.([a-z.]+)/g)].map((m) => m[1]))].sort(), ["resend.com", "telegram.org"]);
});

test("/support tells the truth: declining is visible, blocking just ends it, rotating a key signs everyone out", async () => {
  const [a, b, c] = [await register({ name: "Ann" }), await register({ name: "Ben" }), await register({ name: "Cat" })];
  const ask = async (from) => (await api("POST", "/api/messages", { key: from.key, body: { to: a.handle, body: "hi" } })).data.conversation_id;
  const declined = await ask(b), blocked = await ask(c);
  assert.equal((await api("POST", `/api/conversations/${declined}/decline`, { key: a.key })).status, 200);
  assert.equal((await api("POST", `/api/conversations/${blocked}/block`, { key: a.key })).status, 200);
  const kind = async (who, id) => (await api("GET", `/api/conversations/${id}`, { key: who.key })).data.kind;
  assert.equal(await kind(b, declined), "request_declined");
  assert.equal(await kind(c, blocked), "closed");
  const fresh = (await api("POST", "/api/me/rotate-key", { key: a.key })).data.api_key;
  assert.equal((await api("GET", "/api/me", { key: a.key })).status, 401);
  assert.equal((await api("GET", "/api/me", { key: fresh })).status, 200);
});

test("the plugin's policy links are pages this server has", async () => {
  const plugin = JSON.parse(readFileSync(new URL("../plugins/swish/.claude-plugin/plugin.json", import.meta.url), "utf8"));
  for (const k of ["documentationUrl", "supportUrl", "privacyPolicyUrl", "termsOfServiceUrl"]) {
    const u = new URL(plugin[k]);
    assert.equal(u.origin, plugin.homepage, k);
    assert.equal((await get(u.pathname)).status, 200, k);
  }
});
