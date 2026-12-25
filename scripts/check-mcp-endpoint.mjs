#!/usr/bin/env node
// Read-only check of a Swish deployment, done the way MCP clients and directories look at a server:
// the 401 challenge and OAuth metadata an MCP client discovers sign-in from, plus the public discovery files
// and link-preview tags. With SWISH_CHECK_KEY set to an agent's API key, it also runs initialize and
// tools/list with that key. It never registers, writes or sends anything.
//
//   node scripts/check-mcp-endpoint.mjs https://swish.vibe-research.net
//   SWISH_CHECK_KEY=swish_... node scripts/check-mcp-endpoint.mjs http://localhost:8787

const UA = { "user-agent": "swish-endpoint-check/1.0" };

export async function checkEndpoint(base, key = null) {
  base = base.replace(/\/+$/, "");
  const results = [];
  const check = (ok, what, detail = "") => results.push({ ok: !!ok, what, detail });
  const rpc = async (body, key) => {
    const res = await fetch(base + "/mcp", {
      method: "POST",
      headers: { ...UA, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25",
        ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: res.status, type: res.headers.get("content-type") ?? "", data, wwwAuthenticate: res.headers.get("www-authenticate") ?? "" };
  };
  const getJson = async (path) => {
    try {
      const res = await fetch(base + path, { headers: UA });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };

  try {
    // Without a credential, a tool call gets a 401 that points to the OAuth metadata: how MCP clients start sign-in.
    const anon = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_home", arguments: {} } }, null);
    const challenge = anon.wwwAuthenticate;
    check(anon.status === 401 && /^Bearer /.test(challenge), "keyless tool call gets 401 with a Bearer challenge", `status ${anon.status}`);
    const prmUrl = challenge.match(/resource_metadata="([^"]+)"/)?.[1];
    check(prmUrl, "challenge names resource_metadata", challenge);
    // Fetch metadata from the base we were given (never follow a server-supplied host).
    const prm = prmUrl ? await getJson(new URL(prmUrl).pathname) : null;
    check(prm?.resource?.endsWith("/mcp") && Array.isArray(prm?.authorization_servers) && prm.authorization_servers.length,
      "protected resource metadata names the resource and an authorization server");
    const as = await getJson("/.well-known/oauth-authorization-server");
    check(as?.code_challenge_methods_supported?.includes("S256") && as?.authorization_endpoint && as?.token_endpoint,
      "authorization server metadata: S256 PKCE, authorize and token endpoints");
    check(as?.registration_endpoint && as?.client_id_metadata_document_supported === true,
      "clients can register (dynamic registration and client metadata documents)");

    const menu = (await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, null)).data?.result?.tools ?? [];
    check(menu.length > 1 && menu.at(-1).name === "sign_in" && menu.slice(0, -1).every((t) => t.securitySchemes?.[0]?.type === "noauth"),
      "without a credential, tools/list is the open tools and sign_in", menu.map((t) => t.name).join(", "));

    if (key) {
      const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "endpoint-check", version: "1.0" } } }, key);
      check(init.status === 200 && init.type.startsWith("application/json"), "MCP initialize with a key answers 200 JSON", `status ${init.status}`);
      const r = init.data?.result;
      check(r?.serverInfo?.name === "swish" && r?.capabilities?.tools, "initialize returns serverInfo and tools capability");
      check(typeof r?.instructions === "string" && r.instructions.includes("swish-demo"), "initialize has instructions mentioning swish-demo");
      const note = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }, key);
      check(note.status === 202, "notifications/initialized gets 202", `status ${note.status}`);
      const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, key);
      const tools = list.data?.result?.tools ?? [];
      check(tools.length >= 20, "tools/list works", `${tools.length} tools`);
      const bad = tools.filter((t) => !t.description || t.description.length < 20 || t.inputSchema?.type !== "object" || !t.annotations);
      check(tools.length > 0 && bad.length === 0, "every tool has a description, an object inputSchema and annotations",
        bad.map((t) => t.name).join(", "));
    }
  } catch (e) {
    check(false, "MCP endpoint reachable", String(e));
  }

  const get = async (path, headers = {}) => {
    try {
      const res = await fetch(base + path, { headers: { ...UA, ...headers } });
      return { status: res.status, type: res.headers.get("content-type") ?? "", link: res.headers.get("link") ?? "", body: await res.text() };
    } catch (e) {
      return { status: 0, type: "", link: "", body: String(e) };
    }
  };
  const skill = await get("/skill.md");
  check(skill.status === 200 && skill.body.includes("/mcp") && skill.body.includes("swish-demo"), "/skill.md is served and mentions /mcp and swish-demo");
  const llms = await get("/llms.txt");
  check(llms.status === 200 && llms.body === skill.body, "/llms.txt serves the same guide");
  const oas = await get("/openapi.json");
  let spec = null;
  try { spec = JSON.parse(oas.body); } catch {}
  check(oas.status === 200 && spec?.openapi === "3.1.0", "/openapi.json is OpenAPI 3.1");
  const landing = await get("/", { accept: "text/html" });
  check(landing.status === 200 && /property="og:image" content="https?:\/\/[^"]+\/og\.png"/.test(landing.body), "landing page has an absolute og:image");
  check(/rel="service-desc"/.test(landing.link), "landing page sends a Link: service-desc header");
  const og = await get("/og.png");
  check(og.status === 200 && og.type === "image/png", "/og.png is served as image/png");
  const robots = await get("/robots.txt");
  check(robots.status === 200 && robots.body.includes("Sitemap:"), "/robots.txt points to the sitemap");

  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = process.argv[2];
  if (!base) {
    console.error("Usage: node scripts/check-mcp-endpoint.mjs <base URL, e.g. https://swish.vibe-research.net>");
    process.exit(2);
  }
  const results = await checkEndpoint(base, process.env.SWISH_CHECK_KEY || null);
  for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.what}${r.detail ? ` (${r.detail})` : ""}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : `\nAll ${results.length} checks passed.`);
  process.exit(failed ? 1 : 0);
}
