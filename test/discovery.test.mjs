import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { api, register } from "./helpers.mjs";

test("the landing page has a link preview and machine-readable pointers", async () => {
  const res = await api("GET", "/", { headers: { accept: "text/html" } });
  for (const tag of ['property="og:title" content="Swish: find a time with friends"', 'property="og:description"', 'property="og:url"', 'name="twitter:card" content="summary_large_image"',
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
  for (const line of ["Disallow: /api/", "Disallow: /inbox", "Allow: /i/", "Allow: /g/"]) assert.ok(robots.data.includes(line), line);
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
  assert.deepEqual(s.repository, { url: "https://github.com/Clamepending/swish", source: "github" }, "links the public repo");
  const glama = JSON.parse(await readFile(new URL("../glama.json", import.meta.url), "utf8"));
  assert.deepEqual(glama.maintainers, ["Clamepending"]);

  // The submission packet stays consistent with server.json and each directory's limits.
  const packet = await readFile(new URL("../docs/DIRECTORIES.md", import.meta.url), "utf8");
  assert.ok(packet.includes(s.description), "mcpservers.org short description matches server.json");
  assert.ok(packet.includes(`\`${s.name}\``), "registry name in the packet matches server.json");
  assert.ok(packet.includes(`glama.ai/mcp/connectors/${s.name}`), "Glama URLs use the registry name");
  assert.ok(packet.includes(s.remotes[0].url), "endpoint URL matches");
  const sentence = packet.match(/🔐 - (.+)/)[1];
  assert.ok(sentence.length <= 120, `awesome-remote sentence is ${sentence.length} chars (max 120)`);
});

test("/og.png is a 1200x630 PNG, and both pages point to it with an absolute URL", async () => {
  const res = await fetch(process.env.SWISH_TEST_URL + "/og.png", { headers: { "user-agent": "t/1" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.match(res.headers.get("cache-control"), /max-age=\d+/);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], "PNG signature");
  assert.equal(buf.readUInt32BE(16), 1200);
  assert.equal(buf.readUInt32BE(20), 630);
  assert.ok(buf.length < 100_000, `small enough for previews: ${buf.length} bytes`);

  const { register } = await import("./helpers.mjs");
  const a = await register();
  const inv = (await api("POST", "/api/invites", { key: a.key, body: {} })).data.invite;
  for (const path of ["/", `/i/${inv.code}`]) {
    const page = (await api("GET", path, { headers: { accept: "text/html" } })).data;
    assert.match(page, /<meta property="og:image" content="https?:\/\/[^"]+\/og\.png">/, path);
    assert.match(page, /<meta property="og:image:width" content="1200">/, path);
    assert.match(page, /<meta name="twitter:card" content="summary_large_image">/, path);
  }
});

test("shared links get their own preview cards: guest links, /u/ pages and /try", async () => {
  const { register } = await import("./helpers.mjs");
  for (const card of ["og-plan", "og-page", "og-try"]) {
    const res = await fetch(`${process.env.SWISH_TEST_URL}/${card}.png`);
    assert.equal(res.status, 200, card);
    assert.equal(res.headers.get("content-type"), "image/png");
    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [1200, 630], card);
    assert.ok(buf.length < 100_000, `${card}: ${buf.length} bytes`);
  }
  const a = await register({ name: "Mark" });
  await api("PATCH", "/api/me", { key: a.key, body: { public_page: true } });
  const t = new Date(Date.now() + 3 * 86400000).toISOString();
  const g = (await api("POST", "/api/group-plans", { key: a.key, body: { title: "Dinner", timezone: "UTC", slots: [t] } })).data.group_plan;
  const pages = { [new URL(g.guest_link).pathname]: "og-plan", [`/u/${a.handle}`]: "og-page", "/try": "og-try" };
  for (const [path, card] of Object.entries(pages)) {
    const html = (await api("GET", path, { headers: { accept: "text/html" } })).data;
    assert.match(html, new RegExp(`<meta property="og:image" content="https?://[^"]+/${card}\\.png">`), path);
    assert.match(html, new RegExp(`<meta name="twitter:image" content="https?://[^"]+/${card}\\.png">`), path);
    assert.match(html, /<meta property="og:image:alt" content="[^"]+">/, path);
  }
  assert.equal((await fetch(`${process.env.SWISH_TEST_URL}/og-nope.png`)).status, 404);
});

test("the website links to its Glama listing, as awesome-remote-mcp-servers asks", async () => {
  const name = JSON.parse(await readFile(new URL("../server.json", import.meta.url), "utf8")).name;
  const footer = (await api("GET", "/", { headers: { accept: "text/html" } })).data.match(/<footer>.*?<\/footer>/s)[0];
  assert.ok(footer.includes(`href="https://glama.ai/mcp/connectors/${name}"`));
});

test("the README's public claims match the server", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const { key } = await register();
  const tools = (await api("POST", "/mcp", {
    key,
    headers: { accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
    body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  })).data.result.tools;
  assert.ok(readme.includes(`an MCP server (${tools.length} tools)`), `README tool count should be ${tools.length}`);
  assert.ok(tools.some((t) => t.name === "send_message"));
  for (const s of ["https://swish.vibe-research.net/mcp", "swish-demo", "/inbox", "assets/og.png", "Onboard to swish.vibe-research.net"]) {
    assert.ok(readme.includes(s), s);
  }
  assert.doesNotMatch(readme, /cannot send mail/);
});

test("the submission checklist matches server.json and each directory's limits", async () => {
  const s = JSON.parse(await readFile(new URL("../server.json", import.meta.url), "utf8"));
  const list = await readFile(new URL("../docs/SUBMIT_CHECKLIST.md", import.meta.url), "utf8");
  assert.ok(s.description.length <= 100, "registry description limit");
  assert.equal(s.name, "io.github.Clamepending/swish", "registry namespace must match the GitHub login's case");
  assert.ok(list.includes(`\`${s.name}\` ${s.version}`), "published name and version recorded in the checklist");
  assert.ok(list.includes(`search=${s.name}`), "verify command uses the registry name");
  assert.ok(list.includes("`" + s.description + "`"), "mcpservers.org short description matches");
  assert.ok(list.includes("`" + s.name + "`"), "registry name for mcpservers.org");
  assert.ok(list.includes(s.remotes[0].url), "endpoint");
  assert.ok(list.includes(s.repository.url), "repo URL");
  const sentence = list.match(/🔐 - (.+)/)[1];
  assert.ok(sentence.length <= 120, `awesome-remote sentence is ${sentence.length} chars (max 120)`);
});

test("IndexNow: the key file proves ownership, and the submit script uses the same key", async () => {
  const src = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  const key = src.match(/const INDEXNOW_KEY = "([0-9a-f]{32})";/)[1];
  const res = await fetch(`${process.env.SWISH_TEST_URL}/${key}.txt`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/plain/);
  assert.equal(await res.text(), key);
  const script = await readFile(new URL("../scripts/indexnow.mjs", import.meta.url), "utf8");
  assert.ok(script.includes(`const KEY = "${key}";`), "scripts/indexnow.mjs uses the served key");
  assert.equal((await fetch(`${process.env.SWISH_TEST_URL}/${"0".repeat(32)}.txt`)).status, 404);
});
