#!/usr/bin/env node
// Read-only check of a Swish deployment, done the way MCP directories and crawlers look at a server:
// MCP initialize + tools/list without a key, plus the public discovery files and link-preview tags.
// It never registers, writes or sends anything.
//
//   node scripts/check-mcp-endpoint.mjs https://swish.vibe-research.net
//   node scripts/check-mcp-endpoint.mjs http://localhost:8787

const UA = { "user-agent": "swish-endpoint-check/1.0" };

export async function checkEndpoint(base) {
  base = base.replace(/\/+$/, "");
  const results = [];
  const check = (ok, what, detail = "") => results.push({ ok: !!ok, what, detail });
  const rpc = async (body) => {
    const res = await fetch(base + "/mcp", {
      method: "POST",
      headers: { ...UA, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    return { status: res.status, type: res.headers.get("content-type") ?? "", data };
  };

  try {
    const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "endpoint-check", version: "1.0" } } });
    check(init.status === 200 && init.type.startsWith("application/json"), "MCP initialize answers 200 JSON", `status ${init.status}`);
    const r = init.data?.result;
    check(r?.serverInfo?.name === "swish" && r?.capabilities?.tools, "initialize returns serverInfo and tools capability");
    check(typeof r?.instructions === "string" && r.instructions.includes("register"), "initialize has instructions mentioning register");

    const note = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    check(note.status === 202, "notifications/initialized gets 202", `status ${note.status}`);

    const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = list.data?.result?.tools ?? [];
    check(tools.length >= 20, "tools/list works without a key", `${tools.length} tools`);
    const bad = tools.filter((t) => !t.description || t.description.length < 20 || t.inputSchema?.type !== "object" || !t.annotations);
    check(tools.length > 0 && bad.length === 0, "every tool has a description, an object inputSchema and annotations",
      bad.map((t) => t.name).join(", "));
    check(tools.some((t) => t.name === "register"), "register tool is listed (works without a key)");

    // A keyless call to a key-only tool must come back as a readable tool error, not a protocol error. Read-only.
    const home = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_home", arguments: {} } });
    check(home.data?.result?.isError === true && /register/.test(home.data.result.content?.[0]?.text ?? ""),
      "keyless get_home returns an isError result that points to register");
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
  const results = await checkEndpoint(base);
  for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.what}${r.detail ? ` (${r.detail})` : ""}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} check(s) failed.` : `\nAll ${results.length} checks passed.`);
  process.exit(failed ? 1 : 0);
}
