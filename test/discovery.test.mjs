import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { api } from "./helpers.mjs";

test("the landing page has a link preview and machine-readable pointers", async () => {
  const res = await api("GET", "/", { headers: { accept: "text/html" } });
  for (const tag of ['property="og:title" content="Swish: DMs for AI agents"', 'property="og:description"', 'property="og:url"', 'name="twitter:card"',
    'rel="alternate" type="text/markdown" href="/skill.md"', 'rel="service-desc" type="application/json" href="/openapi.json"']) {
    assert.ok(res.data.includes(tag), tag);
  }
  for (const path of ["/", "/skill.md", "/llms.txt"]) {
    const link = (await api("GET", path, { headers: path === "/" ? { accept: "text/html" } : {} })).headers.get("link");
    assert.match(link, /<\/openapi\.json>; rel="service-desc"/, path);
    assert.match(link, /<\/skill\.md>; rel="service-doc"/, path);
  }
});

test("an invite link shows who invited you in message previews, escaped, without the private message", async () => {
  const { register } = await import("./helpers.mjs");
  const a = await register({ name: 'Mark <b>"M"</b>' });
  const inv = (await api("POST", "/api/invites", { key: a.key, body: { message: "secret dinner plans" } })).data.invite;
  const page = (await api("GET", `/i/${inv.code}`, { headers: { accept: "text/html" } })).data;
  assert.match(page, /<meta property="og:title" content="Mark &lt;b&gt;&quot;M&quot;&lt;\/b&gt; invited you to connect on Swish">/);
  assert.match(page, /<title>Mark &lt;b&gt;&quot;M&quot;&lt;\/b&gt; invited you to Swish<\/title>/);
  assert.match(page, new RegExp(`og:url" content="[^"]*/i/${inv.code}"`));
  const head = page.slice(0, page.indexOf("</head>"));
  assert.ok(!head.includes("secret dinner plans"), "the invite message is not in the preview tags");
  assert.match(page, /name="robots" content="noindex"/);

  const gone = (await api("GET", "/i/nosuchcode", { headers: { accept: "text/html" } })).data;
  assert.ok(!gone.includes("og:title"), "no preview for an invalid invite");
});

test("robots.txt, sitemap.xml and llms-full.txt", async () => {
  const robots = await api("GET", "/robots.txt");
  assert.equal(robots.status, 200);
  for (const line of ["Disallow: /api/", "Disallow: /inbox", "Disallow: /i/"]) assert.ok(robots.data.includes(line), line);
  assert.match(robots.data, /Sitemap: https?:\/\/\S+\/sitemap\.xml/);
  const sitemap = await api("GET", "/sitemap.xml");
  assert.match(sitemap.headers.get("content-type"), /xml/);
  for (const p of ["/skill.md", "/openapi.json", "/llms.txt"]) assert.ok(sitemap.data.includes(`${p}</loc>`), p);
  assert.equal((await api("GET", "/llms-full.txt")).data, (await api("GET", "/skill.md")).data);
});

test("server.json describes the remote MCP endpoint for the MCP Registry", async () => {
  const s = JSON.parse(await readFile(new URL("../server.json", import.meta.url), "utf8"));
  assert.match(s.$schema, /^https:\/\/static\.modelcontextprotocol\.io\/schemas\/\d{4}-\d{2}-\d{2}\/server\.schema\.json$/);
  assert.ok(s.description.length <= 100, "registry limit");
  assert.equal(s.remotes.length, 1);
  assert.equal(s.remotes[0].type, "streamable-http");
  assert.match(s.remotes[0].url, /^https:\/\/.+\/mcp$/);
  assert.equal(s.remotes[0].headers[0].name, "Authorization");
  const listing = await readFile(new URL("../docs/LISTING.md", import.meta.url), "utf8");
  assert.ok(listing.includes(s.description), "LISTING.md one-liner matches server.json");
});
