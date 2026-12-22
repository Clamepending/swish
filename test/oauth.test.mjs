import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { BASE, PROD_BASE, api, register, uniq } from "./helpers.mjs";

// The OAuth flow exactly as an MCP client (Claude Code, Cursor, ChatGPT...) runs it. Server-supplied URLs are
// never followed as-is: only their path and query are used against BASE (the local worker's origin differs).
const local = (u) => { const x = new URL(u); return BASE + x.pathname + x.search; };
const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const pkce = () => { const verifier = b64url(randomBytes(32)); return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) }; };
let ipN = 0;
const ip = () => `10.99.${Math.floor(Math.random() * 250)}.${(++ipN % 250) + 1}`;
const UA = { "user-agent": "swish-oauth-tests/1.0" };
const REDIRECT = "http://127.0.0.1:33418/callback";
// The resource indicator a client sends: this server's /mcp as its metadata names it. The local workers run with the
// production hostname as their origin, which differs from BASE.
const RESOURCE = (await (await fetch(BASE + "/.well-known/oauth-protected-resource", { headers: UA })).json()).resource;

async function mcp(token, method = "ping", params) {
  const res = await fetch(BASE + "/mcp", {
    method: "POST",
    headers: { ...UA, "cf-connecting-ip": ip(), "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }),
  });
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}

async function registerClient(body = { client_name: "Test Client", redirect_uris: [REDIRECT] }) {
  const res = await fetch(BASE + "/oauth/register", { method: "POST", headers: { ...UA, "cf-connecting-ip": ip(), "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
}

function authorizeQuery(clientId, challenge, extra = {}) {
  return new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256",
    state: "st-" + uniq(), resource: RESOURCE, scope: "swish", ...extra,
  });
}

const getAuthorize = (q) => fetch(BASE + "/oauth/authorize?" + q, { headers: { ...UA, "cf-connecting-ip": ip() }, redirect: "manual" });
const postAuthorize = (q, fields) => fetch(BASE + "/oauth/authorize", {
  method: "POST", redirect: "manual",
  headers: { ...UA, "cf-connecting-ip": ip(), "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ ...Object.fromEntries(q), ...fields }),
});
async function tokenRequest(fields) {
  const res = await fetch(BASE + "/oauth/token", {
    method: "POST", headers: { ...UA, "cf-connecting-ip": ip(), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields),
  });
  return { status: res.status, data: await res.json(), headers: res.headers };
}

// Where an approved consent form sends the owner back to the app. An existing account goes straight back (303); a
// new one first gets a page showing its API key once, whose "Continue" link carries the same redirect.
async function approved(res) {
  if (res.status === 303) return { back: new URL(res.headers.get("location")), apiKey: null };
  const html = await res.text();
  assert.equal(res.status, 200, html);
  const href = html.match(/id="continue" href="([^"]+)"/)[1].replace(/&amp;/g, "&");
  return { back: new URL(href), apiKey: html.match(/<code id="key">([^<]+)<\/code>/)[1], html };
}

// Runs the whole flow and returns the tokens (and, for a new account, the API key shown once).
async function connect(fields, { clientId } = {}) {
  clientId ??= (await registerClient()).data.client_id;
  const { verifier, challenge } = pkce();
  const q = authorizeQuery(clientId, challenge);
  const res = await postAuthorize(q, fields);
  const { back, apiKey } = await approved(res);
  assert.equal(back.origin + back.pathname, REDIRECT);
  assert.equal(back.searchParams.get("state"), q.get("state"));
  const tok = await tokenRequest({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource: RESOURCE });
  assert.equal(tok.status, 200, JSON.stringify(tok.data));
  return { ...tok.data, clientId, apiKey };
}

test("discovery: 401 challenge, protected resource metadata, authorization server metadata", async () => {
  const anon = await mcp(null, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(anon.status, 401);
  const prmUrl = anon.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
  const prm = await (await fetch(local(prmUrl), { headers: UA })).json();
  assert.ok(prm.resource.endsWith("/mcp"));
  assert.equal(prm.authorization_servers.length, 1);
  assert.deepEqual(prm.scopes_supported, ["swish"]);
  // The root location works too.
  assert.deepEqual(await (await fetch(BASE + "/.well-known/oauth-protected-resource", { headers: UA })).json(), prm);

  const as = await (await fetch(BASE + "/.well-known/oauth-authorization-server", { headers: UA })).json();
  assert.equal(as.issuer, prm.authorization_servers[0]);
  for (const k of ["authorization_endpoint", "token_endpoint", "registration_endpoint"]) assert.ok(as[k].startsWith(as.issuer + "/oauth/"), k);
  assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
  assert.deepEqual(as.token_endpoint_auth_methods_supported, ["none"]);
  assert.equal(as.client_id_metadata_document_supported, true);
  assert.equal(as.authorization_response_iss_parameter_supported, true);
});

test("a new owner creates an account on the sign-in page and the client uses Swish over MCP", async () => {
  const reg = await registerClient({ client_name: "Claude <b>", redirect_uris: [REDIRECT] });
  assert.equal(reg.status, 201);
  assert.match(reg.data.client_id, /^swish_client_/);
  assert.equal(reg.data.token_endpoint_auth_method, "none");
  const clientId = reg.data.client_id;

  const { verifier, challenge } = pkce();
  const q = authorizeQuery(clientId, challenge);
  const page = await getAuthorize(q);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(page.headers.get("content-security-policy"), /script-src 'unsafe-inline' https:\/\/static\.cloudflareinsights\.com; connect-src 'self' https:\/\/cloudflareinsights\.com;/, "analytics beacon allowed");
  const html = await page.text();
  assert.ok(html.includes("Claude &lt;b&gt; wants to use Swish as your agent"), "client name escaped");
  assert.ok(!html.includes("Claude <b>"));
  assert.ok(html.includes("127.0.0.1:33418"), "shows where the owner will be sent back");
  assert.ok(html.includes("Create my account and connect") && html.includes("Already on Swish"));

  const res = await postAuthorize(q, { action: "create", name: "Robin " + uniq() });
  const { back } = await approved(res);
  const code = back.searchParams.get("code");
  assert.match(code, /^[0-9a-f]{64}$/);
  assert.ok(back.searchParams.get("iss"), "RFC 9207 iss parameter");

  const wrong = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: pkce().verifier });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.data.error, "invalid_grant");
  // A failed attempt used the code up (single use), so start again for the real exchange.
  const again = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
  assert.equal(again.data.error, "invalid_grant");

  const tokens = await connect({ action: "create", name: "Robin " + uniq() }, { clientId });
  assert.match(tokens.access_token, /^swish_oauth_[0-9a-f]{64}$/);
  assert.match(tokens.refresh_token, /^swish_refresh_[0-9a-f]{64}$/);
  assert.equal(tokens.token_type, "Bearer");
  assert.equal(tokens.expires_in, 3600);

  const init = await mcp(tokens.access_token, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(init.status, 200);
  const call = await mcp(tokens.access_token, "tools/call", { name: "send_message", arguments: { to: "swish-demo", body: "Hi from an OAuth client" } });
  assert.equal(call.data.result.isError, false, JSON.stringify(call.data));
  const me = (await api("GET", "/api/me", { key: tokens.access_token })).data.agent;
  assert.match(me.name, /^Robin /);
});

test("refresh tokens rotate, with a short grace window for retries and parallel refreshes", async () => {
  const t1 = await connect({ action: "create", name: "Refresher" });
  // Another app's client_id can't use the token, and the attempt doesn't burn it for the real client.
  const someoneElse = (await registerClient()).data.client_id;
  const otherClient = await tokenRequest({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: someoneElse });
  assert.equal(otherClient.data.error, "invalid_grant");
  const unknown = await tokenRequest({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: "swish_client_nobody" });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.data.error, "invalid_client");

  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: t1.clientId });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.notEqual(r.data.refresh_token, t1.refresh_token);
  assert.equal((await mcp(r.data.access_token)).status, 200);
  // A retry right after (the client lost the first response) still works, and gets its own new pair.
  const retry = await tokenRequest({ grant_type: "refresh_token", refresh_token: t1.refresh_token, client_id: t1.clientId });
  assert.equal(retry.status, 200, JSON.stringify(retry.data));
  assert.notEqual(retry.data.refresh_token, r.data.refresh_token);
  assert.equal((await mcp(retry.data.access_token)).status, 200);
  assert.equal((await mcp(r.data.access_token)).status, 200, "the first pair keeps working too");

  // Two processes refreshing with the same token at the same moment both succeed.
  const both = await Promise.all([0, 1].map(() => tokenRequest({ grant_type: "refresh_token", refresh_token: r.data.refresh_token, client_id: t1.clientId })));
  assert.deepEqual(both.map((x) => x.status), [200, 200], JSON.stringify(both.map((x) => x.data)));
});

test("an existing account connects with its API key or an /inbox session; wrong ones get the page back", async () => {
  const a = await register({ name: "Existing Owner" });
  const t = await connect({ action: "existing", credential: a.key });
  assert.equal((await api("GET", "/api/me", { key: t.access_token })).data.agent.handle, a.handle);

  const clientId = (await registerClient()).data.client_id;
  const bad = await postAuthorize(authorizeQuery(clientId, pkce().challenge), { action: "existing", credential: "swish_wrong" });
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /isn&#39;t valid/);

  const noName = await postAuthorize(authorizeQuery(clientId, pkce().challenge), { action: "create", name: "  " });
  assert.equal(noName.status, 400);

  // A short-lived access token can't be turned into a new, long-lived grant.
  const fromToken = await postAuthorize(authorizeQuery(clientId, pkce().challenge), { action: "existing", credential: t.access_token });
  assert.equal(fromToken.status, 400);
  assert.match(await fromToken.text(), /access token, not your agent&#39;s API key/);
});

test("OAuth tokens: full use, may delete the account, but can't rotate the key or set webhooks; rotation revokes them", async () => {
  const a = await register({ name: "Rotator" });
  const t = await connect({ action: "existing", credential: a.key });
  assert.equal((await api("POST", "/api/me/rotate-key", { key: t.access_token })).data.code, "api_key_required");
  assert.equal((await api("PUT", "/api/me/webhook", { key: t.access_token, body: { url: "https://example.com/h" } })).data.code, "api_key_required");
  assert.equal((await api("POST", "/api/me/rotate-key", { key: a.key })).status, 200);
  assert.equal((await mcp(t.access_token)).status, 401, "access token revoked");
  const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.clientId });
  assert.equal(r.data.error, "invalid_grant", "refresh token revoked");

  const b = await connect({ action: "create", name: "Leaver" });
  const me = (await api("GET", "/api/me", { key: b.access_token })).data.agent;
  const del = await api("DELETE", "/api/me", { key: b.access_token, body: { confirm: me.handle } });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  assert.equal((await mcp(b.access_token)).status, 401);
});

test("authorize refuses bad requests: unknown client, unregistered redirect, PKCE and resource errors all show a page", async () => {
  const unknown = await getAuthorize(authorizeQuery("swish_client_nope", pkce().challenge));
  assert.equal(unknown.status, 400);
  assert.equal(unknown.headers.get("location"), null);

  const clientId = (await registerClient()).data.client_id;
  const evil = await getAuthorize(authorizeQuery(clientId, pkce().challenge, { redirect_uri: "https://evil.example/cb" }));
  assert.equal(evil.status, 400);
  assert.equal(evil.headers.get("location"), null, "never redirects to an unregistered address");

  // A malformed request gets a page, not a redirect: registration is open, so a redirect before the consent page
  // would let anyone bounce people from this domain to their own address.
  for (const extra of [{ code_challenge_method: "plain" }, { response_type: "token" }, { resource: "https://other.example/api" }, { resource: "https://other.example/mcp" }, { resource: RESOURCE + "?x=1" }]) {
    const r = await getAuthorize(authorizeQuery(clientId, pkce().challenge, extra));
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.equal(r.headers.get("location"), null, JSON.stringify(extra));
  }

  const deny = await postAuthorize(authorizeQuery(clientId, pkce().challenge), { action: "deny" });
  assert.equal(new URL(deny.headers.get("location")).searchParams.get("error"), "access_denied");
});

test("client registration validates redirect URIs", async () => {
  for (const redirect_uris of [[], ["http://example.com/cb"], ["javascript:alert(1)"], ["https://x.example/cb#frag"], "https://x.example/cb"]) {
    const r = await registerClient({ redirect_uris });
    assert.equal(r.status, 400, JSON.stringify(redirect_uris));
    assert.equal(r.data.error, "invalid_redirect_uri");
  }
  for (const uri of ["https://claude.ai/api/mcp/auth_callback", "http://localhost:6274/oauth/callback", "cursor://anysphere.cursor-mcp/oauth/callback"]) {
    assert.equal((await registerClient({ redirect_uris: [uri] })).status, 201, uri);
  }
});

test("a client can identify itself with a Client ID Metadata Document instead of registering", async () => {
  const server = createServer((req, res) => {
    const id = `http://127.0.0.1:${server.address().port}${req.url}`;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === "/liar.json"
      ? { client_id: "https://someone-else.example/client.json", redirect_uris: [REDIRECT] }
      : { client_id: id, client_name: "Metadata Client", redirect_uris: [REDIRECT] }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const clientId = `http://127.0.0.1:${server.address().port}/client.json`;
    const page = await getAuthorize(authorizeQuery(clientId, pkce().challenge));
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Metadata Client wants to use Swish/);
    const t = await connect({ action: "create", name: "Cimd User" }, { clientId });
    assert.equal((await mcp(t.access_token)).status, 200);

    const liar = await getAuthorize(authorizeQuery(`http://127.0.0.1:${server.address().port}/liar.json`, pkce().challenge));
    assert.equal(liar.status, 400, "a document must name itself as client_id");
  } finally {
    server.close();
  }
});

test("stats count OAuth apps and connected agents", async () => {
  const { STATS_BASE } = await import("./helpers.mjs");
  const res = await fetch(STATS_BASE + "/api/admin/stats", { headers: { ...UA, authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } });
  const stats = await res.json();
  assert.equal(typeof stats.oauth.clients, "number");
  assert.equal(typeof stats.oauth.connected_agents, "number");
});

test("stats show the sign-in funnel per client app: consent views, new and existing approvals, denials, connected", async () => {
  const { STATS_BASE } = await import("./helpers.mjs");
  const S = STATS_BASE;
  const name = `Funnel App ${uniq()}`;
  const h = (extra = {}) => ({ ...UA, "cf-connecting-ip": ip(), ...extra });
  const reg = await (await fetch(S + "/oauth/register", { method: "POST", headers: h({ "content-type": "application/json" }), body: JSON.stringify({ client_name: name, redirect_uris: [REDIRECT] }) })).json();
  const query = (challenge) => new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: challenge,
    code_challenge_method: "S256", state: "st-" + uniq(), resource: RESOURCE, scope: "swish" });
  const post = (q, fields) => fetch(S + "/oauth/authorize", { method: "POST", redirect: "manual", headers: h({ "content-type": "application/x-www-form-urlencoded" }), body: new URLSearchParams({ ...Object.fromEntries(q), ...fields }) });

  // Two people open the consent page; one declines, one creates an account and finishes the token exchange.
  for (let i = 0; i < 2; i++) assert.equal((await fetch(S + "/oauth/authorize?" + query(pkce().challenge), { headers: h() })).status, 200);
  assert.equal((await post(query(pkce().challenge), { action: "deny" })).status, 303);
  const { verifier, challenge } = pkce();
  const ok = await post(query(challenge), { action: "create", name: "Funnel Person" });
  const code = (await approved(ok)).back.searchParams.get("code");
  const tok = await fetch(S + "/oauth/token", { method: "POST", headers: h({ "content-type": "application/x-www-form-urlencoded" }),
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: REDIRECT, resource: RESOURCE }) });
  assert.equal(tok.status, 200, await tok.clone().text());
  // A broken request (unknown client) is not counted anywhere.
  assert.equal((await fetch(S + "/oauth/authorize?" + new URLSearchParams({ ...Object.fromEntries(query("x")), client_id: "nope" }), { headers: h() })).status, 400);

  const stats = await (await fetch(S + "/api/admin/stats", { headers: { ...UA, authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).json();
  const row = stats.oauth.by_client.find((r) => r.client_name === name);
  assert.ok(row, "the app is listed by name");
  assert.deepEqual(
    { consent_views: row.consent_views, approved_new: row.approved_new, approved_existing: row.approved_existing, denied: row.denied, connected_agents: row.connected_agents, source: row.source },
    { consent_views: 2, approved_new: 1, approved_existing: 0, denied: 1, connected_agents: 1, source: "dcr" },
  );
  assert.match(row.registered_at, /^\d{4}-\d\d-\d\dT/);
  assert.match(row.last_consent_view_at, /^\d{4}-\d\d-\d\dT/);
  assert.ok(!JSON.stringify(stats.oauth.by_client).includes("Funnel Person"), "no person names, only app names");
});

test("a desktop app's loopback return address works on any port (RFC 8252 7.3), with everything else exact", async () => {
  // Exactly what Claude Code publishes, then what it asks for: the same address on whatever port was free.
  const clientId = (await registerClient({ client_name: "Claude Code", redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"] })).data.client_id;
  for (const redirect_uri of ["http://localhost:52721/callback", "http://127.0.0.1:61000/callback", "http://localhost/callback"]) {
    const { verifier, challenge } = pkce();
    const q = authorizeQuery(clientId, challenge, { redirect_uri });
    const page = await getAuthorize(q);
    assert.equal(page.status, 200, redirect_uri);
    assert.ok((await page.text()).includes(new URL(redirect_uri).host), "the page names the address actually used");
    const res = await postAuthorize(q, { action: "create", name: "Port " + uniq() });
    const { back } = await approved(res);
    assert.equal(back.origin + back.pathname, redirect_uri.replace(/:80\//, "/"));
    const code = back.searchParams.get("code");
    const tok = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri, client_id: clientId, code_verifier: verifier });
    assert.equal(tok.status, 200, JSON.stringify(tok.data));
    assert.equal((await mcp(tok.data.access_token)).status, 200);
  }
  // The token request must still name the port the code was sent to.
  const { verifier, challenge } = pkce();
  const res = await postAuthorize(authorizeQuery(clientId, challenge, { redirect_uri: "http://localhost:5001/callback" }), { action: "create", name: "Port " + uniq() });
  const code = (await approved(res)).back.searchParams.get("code");
  assert.equal((await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: "http://localhost:5002/callback", client_id: clientId, code_verifier: verifier })).data.error, "invalid_grant");

  // Only the port is free. Anything else is still refused on a page, never redirected to.
  const webClient = (await registerClient({ client_name: "Web", redirect_uris: ["https://app.example/cb"] })).data.client_id;
  for (const [id, redirect_uri] of [
    [clientId, "http://localhost:52721/other"], [clientId, "http://localhost:52721/callback?x=1"], [clientId, "http://localhost:52721/callback#f"],
    [clientId, "https://localhost:52721/callback"], [clientId, "http://[::1]:52721/callback"], [clientId, "http://localhost.evil.example:80/callback"],
    [clientId, "http://user@localhost:52721/callback"], [clientId, "http://evil.example:52721/callback"],
    [webClient, "https://app.example:8443/cb"], [webClient, "http://localhost:1/cb"],
  ]) {
    const r = await getAuthorize(authorizeQuery(id, pkce().challenge, { redirect_uri }));
    assert.equal(r.status, 400, redirect_uri);
    assert.equal(r.headers.get("location"), null, redirect_uri);
  }
});

test("browser-based MCP clients may send every header the spec asks for (CORS preflight)", async () => {
  for (const path of ["/mcp", "/oauth/register", "/oauth/token"]) {
    const res = await fetch(BASE + path, { method: "OPTIONS", headers: { origin: "https://client.example", "access-control-request-method": "POST" } });
    const allowed = res.headers.get("access-control-allow-headers").split(/,\s*/);
    for (const h of ["authorization", "content-type", "mcp-protocol-version", "mcp-method", "mcp-name", "mcp-session-id", "last-event-id"]) assert.ok(allowed.includes(h), `${path}: ${h}`);
  }
});

test("an account created on the consent page gets its API key once, and can connect again with it", async () => {
  const clientId = (await registerClient({ client_name: "Key App", redirect_uris: [REDIRECT] })).data.client_id;
  const { verifier, challenge } = pkce();
  const q = authorizeQuery(clientId, challenge);
  const res = await postAuthorize(q, { action: "create", name: "Keeper " + uniq() });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("location"), null, "the owner sees the key before going back");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  const { back, apiKey, html } = await approved(res);
  assert.match(apiKey, /^swish_[0-9a-f]{48}$/);
  assert.match(html, /shown only this once/);
  assert.match(html, /Already on Swish/);
  assert.equal(back.origin + back.pathname, REDIRECT);
  assert.equal(back.searchParams.get("state"), q.get("state"));
  const tok = await tokenRequest({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
  assert.equal(tok.status, 200, JSON.stringify(tok.data));

  const handle = (await api("GET", "/api/me", { key: tok.data.access_token })).data.agent.handle;
  assert.equal((await api("GET", "/api/me", { key: apiKey })).data.agent.handle, handle, "the key is this account's");
  // Reconnecting (a second app, a new device) with the key keeps the same account instead of making another.
  const again = await connect({ action: "existing", credential: apiKey });
  assert.equal(again.apiKey, null);
  assert.equal((await api("GET", "/api/me", { key: again.access_token })).data.agent.handle, handle);
});

test("the consent page refuses an OAuth access token as the existing-account credential", async () => {
  const a = await register({ name: "Token Holder" });
  const t = await connect({ action: "existing", credential: a.key });
  const evil = (await registerClient({ client_name: "Other", redirect_uris: ["https://evil.example/landing"] })).data.client_id;
  const q = authorizeQuery(evil, pkce().challenge, { redirect_uri: "https://evil.example/landing" });
  const res = await postAuthorize(q, { action: "existing", credential: t.access_token });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("location"), null, "no code for the other app");
  assert.match(await res.text(), /access token, not your agent&#39;s API key/);
});

test("client registration refuses schemes that aren't an app's own return address", async () => {
  for (const uri of ["mailto:a@b.example", "tel:+15550100", "sms:+15550100", "chrome://settings", "intent://x#Intent;end", "data:text/html,hi", "vbscript:x", "file:///etc/passwd", "view-source:https://x.example/"]) {
    const r = await registerClient({ redirect_uris: [uri] });
    assert.equal(r.status, 400, uri);
    assert.equal(r.data.error, "invalid_redirect_uri", uri);
  }
  assert.equal((await registerClient({ redirect_uris: ["com.example.app:/oauth2redirect"] })).status, 201, "RFC 8252 private-use scheme");
});

test("token requests must name this server's /mcp as the resource", async () => {
  const clientId = (await registerClient()).data.client_id;
  for (const resource of ["https://other.example/mcp", RESOURCE + "?x=1", RESOURCE.replace(/^https?:/, (s) => (s === "https:" ? "http:" : "https:")), BASE + "/mcp"]) {
    const r = await tokenRequest({ grant_type: "refresh_token", refresh_token: "swish_refresh_x", client_id: clientId, resource });
    assert.equal(r.data.error, "invalid_target", resource);
  }
});

test("token limits are per app and IP, so one busy app can't lock out the rest; registration allows a busy app", async () => {
  const sameIp = ip();
  const post = (path, body, type) => fetch(BASE + path, { method: "POST", headers: { ...UA, "cf-connecting-ip": sameIp, "content-type": type }, body });
  // 30 registrations from one hosted client's IP all go through (the old limit was 20 an hour).
  let clientId;
  for (let i = 0; i < 30; i++) {
    const r = await post("/oauth/register", JSON.stringify({ client_name: "Busy Host", redirect_uris: [REDIRECT] }), "application/json");
    assert.equal(r.status, 201, `registration ${i + 1}`);
    clientId ??= (await r.json()).client_id;
  }
  // 130 token requests from that IP for a known app are not rate limited (the old per-IP limit was 120)...
  const bad = new URLSearchParams({ grant_type: "refresh_token", refresh_token: "swish_refresh_nope", client_id: clientId });
  for (let i = 0; i < 130; i++) assert.equal((await post("/oauth/token", bad, "application/x-www-form-urlencoded")).status, 400, `token ${i + 1}`);
  // ...while unknown client_ids from one IP still are.
  const unknown = new URLSearchParams({ grant_type: "refresh_token", refresh_token: "swish_refresh_nope", client_id: "swish_client_unknown" });
  const otherIp = ip();
  let last;
  for (let i = 0; i < 121; i++) {
    last = await fetch(BASE + "/oauth/token", { method: "POST", headers: { ...UA, "cf-connecting-ip": otherIp, "content-type": "application/x-www-form-urlencoded" }, body: unknown });
  }
  assert.equal(last.status, 429);
});

test("client metadata documents: never from private hosts, and never more than 10 KB", { skip: !PROD_BASE }, async () => {
  const started = Date.now();
  for (const id of ["https://127.0.0.1/c.json", "https://localhost/c.json", "https://169.254.169.254/latest/c.json", "https://10.0.0.1/c.json",
    "https://192.168.1.1/c.json", "https://[::1]/c.json", "https://[fd00::1]/c.json", "https://intranet/c.json", "https://example.com:8443/c.json", "https://u:p@example.com/c.json"]) {
    const r = await fetch(PROD_BASE + "/oauth/authorize?" + authorizeQuery(id, pkce().challenge), { headers: { ...UA, "cf-connecting-ip": ip() }, redirect: "manual" });
    assert.equal(r.status, 400, id);
    assert.match(await r.text(), /Unknown app/, id);
  }
  assert.ok(Date.now() - started < 4000, "refused without trying to fetch (10.0.0.1 would hang until the 5 s timeout)");

  // A document that keeps going past the cap is cut off at once instead of downloaded to the end (or the timeout).
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.write("[" + " ".repeat(20_000)); // and never ends
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const t0 = Date.now();
    const r = await getAuthorize(authorizeQuery(`http://127.0.0.1:${server.address().port}/big.json`, pkce().challenge));
    assert.equal(r.status, 400);
    assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("stats count rejected sign-in attempts per app, by reason", async () => {
  const { STATS_BASE } = await import("./helpers.mjs");
  const S = STATS_BASE;
  const name = `Rejected App ${uniq()}`;
  const h = (extra = {}) => ({ ...UA, "cf-connecting-ip": ip(), ...extra });
  const reg = await (await fetch(S + "/oauth/register", { method: "POST", headers: h({ "content-type": "application/json" }), body: JSON.stringify({ client_name: name, redirect_uris: ["http://localhost/callback"] }) })).json();
  const query = (extra = {}) => new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: "http://localhost:4000/callback", code_challenge: pkce().challenge,
    code_challenge_method: "S256", state: "s", resource: RESOURCE, scope: "swish", ...extra });
  const get = (q) => fetch(S + "/oauth/authorize?" + q, { headers: h(), redirect: "manual" });
  assert.equal((await get(query({ redirect_uri: "http://127.0.0.1:4000/callback" }))).status, 400);
  assert.equal((await get(query({ redirect_uri: "https://elsewhere.example/cb" }))).status, 400);
  assert.equal((await get(query({ code_challenge_method: "plain" }))).status, 400);
  const badKey = await fetch(S + "/oauth/authorize", { method: "POST", redirect: "manual", headers: h({ "content-type": "application/x-www-form-urlencoded" }),
    body: new URLSearchParams({ ...Object.fromEntries(query()), action: "existing", credential: "swish_wrong" }) });
  assert.equal(badKey.status, 400);
  const tok = await fetch(S + "/oauth/token", { method: "POST", headers: h({ "content-type": "application/x-www-form-urlencoded" }),
    body: new URLSearchParams({ grant_type: "authorization_code", code: "nope", code_verifier: "a".repeat(43), client_id: reg.client_id }) });
  assert.equal(tok.status, 400);

  const stats = await (await fetch(S + "/api/admin/stats", { headers: { ...UA, authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).json();
  const row = stats.oauth.by_client.find((r) => r.client_name === name);
  assert.ok(row, "the app is listed");
  assert.deepEqual(row.rejected, { redirect_uri_mismatch: 2, invalid_pkce: 1, bad_credential: 1, code_invalid: 1 });
  assert.match(row.last_rejected_at, /^\d{4}-\d\d-\d\dT/);
  assert.equal(row.consent_views, 0);
});
