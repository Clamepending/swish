import { feedbackHtml } from "./feedback";
// OAuth 2.1 authorization server for MCP clients (MCP spec 2025-11-25, "Authorization").
//
// Claude, ChatGPT, Cursor and Claude Code connect to /mcp, get a 401 pointing here, and send the owner to
// /oauth/authorize. That page creates the agent's Swish account in one step, or continues with an existing one
// (API key, or the /inbox sign-in already in this browser). The client then trades the code for tokens:
//   access  swish_oauth_<hex>   1 hour, works like the API key
//   refresh swish_refresh_<hex> 90 days, replaced on every use (the old one still works for REFRESH_GRACE)
// Clients identify themselves by Dynamic Client Registration (POST /oauth/register) or by a Client ID Metadata
// Document (client_id is an https URL serving JSON). Only public clients with PKCE S256 are supported.

export type OAuthAgent = { id: number; handle: string; name: string };
// A new account from the consent page also carries its API key, shown once so the owner can connect again later.
export type NewOAuthAgent = OAuthAgent & { apiKey: string };

export type OAuthDeps = {
  db: D1Database;
  origin: string;
  // Throws an Error with a user-facing message when over the limit.
  rateLimit: (bucket: string, limit: readonly [number, number], what: string) => Promise<void>;
  ip: string;
  // Creates an agent from the consent form (same validation and limits as POST /api/register).
  createAgent: (name: string) => Promise<NewOAuthAgent>;
  // The "Already on Swish" credential -> its agent, or an error message for the owner. Only an API key or a fresh
  // /inbox sign-in counts: never an OAuth access token, which would turn a leaked 1-hour token into a 90-day grant.
  agentForCredential: (token: string) => Promise<OAuthAgent | string>;
  sha256: (s: string) => Promise<string>;
  randomHex: (bytes: number) => string;
  // LOCAL TESTS ONLY: allow http:// client metadata URLs.
  allowHttpClientMetadata?: boolean;
};

export const ACCESS_PREFIX = "swish_oauth_";
const REFRESH_PREFIX = "swish_refresh_";
const MINUTE = 60_000;
const ACCESS_TTL = 60 * MINUTE;
const REFRESH_TTL = 90 * 24 * 60 * MINUTE;
const CODE_TTL = 10 * MINUTE;
const CIMD_TTL = 60 * MINUTE;
const CIMD_MAX_BYTES = 10_000;
// How long a refresh token keeps working after it was exchanged: covers a client retrying after a lost response,
// or two of its processes refreshing at once. Each use still returns a new pair.
// Trade-off: each use inside the window starts its own refresh chain (no token-family revocation), so a token
// leaked and used within the window is not detected; the window is kept short for that reason.
const REFRESH_GRACE = 60_000;
const SCOPE = "swish";
// Hosted clients (claude.ai, ChatGPT) call register and token from a few shared server IPs for all their users, so
// those limits are generous and token requests from a known client are counted per client and IP: a busy app can't
// lock out the others, and a stranger can't use up a public client_id's budget from their own IP.
export const OAUTH_LIMITS = {
  registerClientPerIp: [300, 60 * MINUTE],
  authorizePerIp: [60, 60 * MINUTE],
  tokenPerClientIp: [1200, 60 * MINUTE],
  tokenUnknownClientPerIp: [120, 60 * MINUTE],
} as const;

type Client = { client_id: string; client_name: string | null; redirect_uris: string[] };

// ---------------------------------------------------------------------------------------------------------
// Discovery documents

export const resourceMetadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource/mcp`;

export function wwwAuthenticate(origin: string, error?: string): string {
  return `Bearer resource_metadata="${resourceMetadataUrl(origin)}", scope="${SCOPE}"` + (error ? `, error="${error}"` : "");
}

export const protectedResourceMetadata = (origin: string) => ({
  resource: `${origin}/mcp`,
  authorization_servers: [origin],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ["header"],
  resource_name: "Swish",
  resource_documentation: `${origin}/skill.md`,
});

export const authorizationServerMetadata = (origin: string) => ({
  issuer: origin,
  authorization_endpoint: `${origin}/oauth/authorize`,
  token_endpoint: `${origin}/oauth/token`,
  registration_endpoint: `${origin}/oauth/register`,
  scopes_supported: [SCOPE],
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["none"],
  code_challenge_methods_supported: ["S256"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  service_documentation: `${origin}/skill.md`,
});

// ---------------------------------------------------------------------------------------------------------
// Helpers

const cors = { "access-control-allow-origin": "*" };
const oauthJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...cors } });
const oauthError = (error: string, description: string, status = 400) => oauthJson({ error, error_description: description }, status);

function base64url(bytes: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function pkceChallenge(verifier: string): Promise<string> {
  return base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

// Schemes that run code, read local files, or hand the browser to something that isn't the app that asked (mail,
// phone, browser internals). Registration is open to anyone, so these are refused outright.
const BAD_SCHEMES = new Set([
  "javascript:", "data:", "file:", "vbscript:", "about:", "blob:", "ftp:", "ws:", "wss:", "filesystem:", "view-source:",
  "mailto:", "tel:", "sms:", "intent:", "chrome:", "chrome-extension:", "edge:", "brave:", "opera:", "moz-extension:",
  "resource:", "jar:",
]);

// https anywhere, http only for loopback (native apps, RFC 8252), or an app's private-use scheme
// such as cursor://... No fragments.
export function validRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  return !BAD_SCHEMES.has(u.protocol) && /^[a-z][a-z0-9+.-]*:$/.test(u.protocol);
}

// Is this one of the client's registered return addresses? Exactly equal, except that a loopback address may use any
// port (RFC 8252 section 7.3): apps on the owner's computer listen on whatever port is free. Claude Code registers
// http://localhost/callback and comes back on http://localhost:<random>/callback. Host, path and query still must match.
export function redirectUriRegistered(registered: string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  if (!validRedirectUri(asked)) return false;
  const a = new URL(asked);
  if (a.protocol !== "http:") return false; // http is only ever valid for loopback
  return registered.some((r) => {
    const u = new URL(r);
    return u.protocol === "http:" && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search;
  });
}

// The client's resource indicator (RFC 8707) must name this server's MCP endpoint (or the server itself), on this
// server's origin: a token asked for someone else's /mcp is refused with invalid_target.
function validResource(raw: string | null, origin: string): boolean {
  if (raw === null || raw === "") return true;
  try {
    const u = new URL(raw);
    return u.origin === new URL(origin).origin && ["/mcp", "/mcp/", "/"].includes(u.pathname) && !u.search && !u.hash;
  } catch {
    return false;
  }
}

// Hosts a metadata-document fetch must never reach: loopback, private and link-local addresses, and names that only
// mean something inside a network. Only checked on the URL itself (the fetch doesn't follow redirects).
export function privateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || (!h.includes(".") && !h.includes(":"))) return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
  }
  // IPv6 literals: loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10), IPv4-mapped.
  if (h.includes(":")) return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:");
  return false;
}

const isCimdId = (id: string, allowHttp: boolean) => {
  try {
    const u = new URL(id);
    if (u.username || u.password || u.hash || u.pathname.length <= 1) return false;
    if (allowHttp) return u.protocol === "https:" || u.protocol === "http:"; // local tests serve documents on 127.0.0.1
    return u.protocol === "https:" && !u.port && !privateHost(u.hostname);
  } catch {
    return false;
  }
};

// Reads at most `max` bytes of a response body; null when it is longer. Stops downloading as soon as it knows.
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (Number(res.headers.get("content-length") ?? 0) > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

async function loadClient(deps: OAuthDeps, clientId: string): Promise<Client | null> {
  if (!clientId || clientId.length > 2000) return null;
  const row = await deps.db.prepare("SELECT * FROM oauth_clients WHERE client_id = ?").bind(clientId)
    .first<{ client_id: string; client_name: string | null; redirect_uris: string; source: string; fetched_at: number }>();
  const cimd = isCimdId(clientId, !!deps.allowHttpClientMetadata);
  if (row && (row.source === "dcr" || Date.now() - row.fetched_at < CIMD_TTL)) {
    return { client_id: row.client_id, client_name: row.client_name, redirect_uris: JSON.parse(row.redirect_uris) };
  }
  if (!cimd) return null;

  // Client ID Metadata Document: fetch it, small and fast, and check it describes itself.
  let doc: Record<string, unknown>;
  try {
    const res = await fetch(clientId, { headers: { accept: "application/json", "user-agent": "swish-oauth/1.0" }, redirect: "manual", signal: AbortSignal.timeout(5000) });
    if (res.status !== 200) return null; // redirects included: the document must live at the client_id URL itself
    const text = await readCapped(res, CIMD_MAX_BYTES);
    if (text === null) return null;
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  const uris = doc.redirect_uris;
  if (doc.client_id !== clientId || !Array.isArray(uris) || !uris.length || !uris.every(validRedirectUri)) return null;
  const name = typeof doc.client_name === "string" ? doc.client_name.slice(0, 100) : null;
  const t = Date.now();
  await deps.db.prepare(
    `INSERT INTO oauth_clients (client_id, client_name, redirect_uris, source, created_at, fetched_at) VALUES (?1, ?2, ?3, 'cimd', ?4, ?4)
     ON CONFLICT (client_id) DO UPDATE SET client_name = ?2, redirect_uris = ?3, fetched_at = ?4`,
  ).bind(clientId, name, JSON.stringify(uris), t).run();
  return { client_id: clientId, client_name: name, redirect_uris: uris as string[] };
}

// ---------------------------------------------------------------------------------------------------------
// POST /oauth/register (RFC 7591). Every client is registered as public ("none"); PKCE protects the code.

export async function registerClient(req: Request, deps: OAuthDeps): Promise<Response> {
  try {
    await deps.rateLimit(`oauth-register:ip:${deps.ip}`, OAUTH_LIMITS.registerClientPerIp, "too many client registrations");
  } catch (e) {
    return oauthError("invalid_request", String((e as Error).message), 429);
  }
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return oauthError("invalid_client_metadata", "Body must be JSON.");
  }
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(validRedirectUri)) {
    return oauthError("invalid_redirect_uri", "redirect_uris must be 1 to 10 https URLs, http loopback URLs, or app-scheme URLs.");
  }
  const name = typeof body.client_name === "string" ? body.client_name.trim().slice(0, 100) || null : null;
  const clientId = `swish_client_${deps.randomHex(16)}`;
  const t = Date.now();
  await deps.db.prepare("INSERT INTO oauth_clients (client_id, client_name, redirect_uris, source, created_at, fetched_at) VALUES (?, ?, ?, 'dcr', ?, ?)")
    .bind(clientId, name, JSON.stringify(uris), t, t).run();
  return oauthJson({
    client_id: clientId,
    client_id_issued_at: Math.floor(t / 1000),
    client_name: name ?? undefined,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: SCOPE,
  }, 201);
}

// ---------------------------------------------------------------------------------------------------------
// /oauth/authorize

type AuthRequest = { client: Client; redirectUri: string; state: string | null; challenge: string; resource: string | null };

const P = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "resource", "scope"] as const;

// Returns either a validated request or a page to show. A malformed request is answered with a page, never a
// redirect: registration is open, so redirecting before the owner has seen the consent page would let anyone use
// /oauth/authorize to bounce people from this domain to an address of their choosing.
async function validateAuthRequest(deps: OAuthDeps, p: (k: string) => string | null): Promise<AuthRequest | Response> {
  const clientId = p("client_id") ?? "";
  const client = await loadClient(deps, clientId);
  if (!client) {
    console.warn("oauth rejected", JSON.stringify({ reason: "unknown_client", client_id: clientId.slice(0, 200) }));
    return page(deps.origin, "Unknown app", [`This app isn't registered with Swish, or its registration couldn't be read. Go back and try connecting again.`], 400);
  }
  let redirectUri = p("redirect_uri");
  if (!redirectUri && client.redirect_uris.length === 1) redirectUri = client.redirect_uris[0];
  if (!redirectUri || !redirectUriRegistered(client.redirect_uris, redirectUri)) {
    await countRejection(deps, client.client_id, "redirect_uri_mismatch", { asked: (redirectUri ?? "").slice(0, 200), registered: client.redirect_uris });
    return page(deps.origin, "Wrong return address", ["The app asked to be sent back to an address it didn't register, so Swish stopped here. Remove Swish from the app and add it again; if that doesn't help, tell the app's developer."], 400);
  }
  const bad = async (reason: string, problem: string) => {
    await countRejection(deps, client.client_id, reason);
    return page(deps.origin, "The app's sign-in request is incomplete", [`${problem} Go back to the app and try connecting again; if it keeps happening, tell the app's developer.`], 400);
  };
  if (p("response_type") !== "code") return bad("unsupported_response_type", "It must ask for response_type=code.");
  const challenge = p("code_challenge");
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge) || p("code_challenge_method") !== "S256") {
    return bad("invalid_pkce", "It must use PKCE with code_challenge_method=S256.");
  }
  const resource = p("resource");
  if (!validResource(resource, deps.origin)) return bad("invalid_target", `Its resource must be ${deps.origin}/mcp.`);
  return { client, redirectUri, state: p("state"), challenge, resource };
}

function redirectTo(uri: string, params: Record<string, string | null>, status = 302): Response {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined) u.searchParams.set(k, v);
  return new Response(null, { status, headers: { location: u.toString(), "cache-control": "no-store" } });
}

// Rejected sign-in attempts per known client app, by reason (migration 0018), plus a log line with the details, so a
// client that can't finish signing in shows up in /api/admin/stats instead of failing silently. Best effort.
async function countRejection(deps: OAuthDeps, clientId: string, reason: string, detail: Record<string, unknown> = {}) {
  console.warn("oauth rejected", JSON.stringify({ reason, client_id: clientId.slice(0, 200), ...detail }));
  await deps.db.prepare(
    `UPDATE oauth_clients SET rejections = json_set(COALESCE(rejections, '{}'), '$.' || ?2, COALESCE(json_extract(rejections, '$.' || ?2), 0) + 1),
       last_rejected_at = ?3 WHERE client_id = ?1`,
  ).bind(clientId, reason, Date.now()).run().catch(() => {});
}

// Sign-in funnel counters per client app (migration 0016). Best effort: a failed count never blocks a sign-in.
async function countConsent(deps: OAuthDeps, clientId: string, column: "consent_views" | "approved_new" | "approved_existing" | "denied") {
  // D1 rejects values that the statement doesn't use, so bind exactly what each form needs.
  const stmt = column === "consent_views"
    ? deps.db.prepare("UPDATE oauth_clients SET consent_views = consent_views + 1, last_consent_view_at = ?2 WHERE client_id = ?1").bind(clientId, Date.now())
    : deps.db.prepare(`UPDATE oauth_clients SET ${column} = ${column} + 1 WHERE client_id = ?1`).bind(clientId);
  await stmt.run().catch(() => {});
}

export async function authorize(req: Request, deps: OAuthDeps, url: URL): Promise<Response> {
  try {
    await deps.rateLimit(`oauth-authorize:ip:${deps.ip}`, OAUTH_LIMITS.authorizePerIp, "too many sign-in attempts");
  } catch (e) {
    return page(deps.origin, "Slow down", [String((e as Error).message) + ". Try again later."], 429);
  }
  if (req.method === "GET") {
    const ar = await validateAuthRequest(deps, (k) => url.searchParams.get(k));
    if (ar instanceof Response) return ar;
    await countConsent(deps, ar.client.client_id, "consent_views");
    return consentPage(deps.origin, ar, url.searchParams);
  }
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "GET, POST" } });

  const form = await req.formData().catch(() => null);
  if (!form) return page(deps.origin, "Something went wrong", ["The form couldn't be read. Go back and try again."], 400);
  const f = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  const ar = await validateAuthRequest(deps, f);
  if (ar instanceof Response) return ar;
  const params = new URLSearchParams();
  for (const k of P) if (f(k) !== null) params.set(k, f(k)!);

  if (f("action") === "deny") {
    await countConsent(deps, ar.client.client_id, "denied");
    return redirectTo(ar.redirectUri, { error: "access_denied", error_description: "The owner declined.", state: ar.state, iss: deps.origin }, 303);
  }

  let agent: OAuthAgent | NewOAuthAgent;
  try {
    if (f("action") === "create") {
      const name = (f("name") ?? "").trim();
      if (!name) return consentPage(deps.origin, ar, params, { create: "Enter your name." });
      agent = await deps.createAgent(name);
    } else if (f("action") === "existing") {
      const found = await deps.agentForCredential((f("credential") ?? "").trim());
      if (typeof found === "string") {
        await countRejection(deps, ar.client.client_id, "bad_credential");
        return consentPage(deps.origin, ar, params, { existing: found });
      }
      agent = found;
    } else {
      return consentPage(deps.origin, ar, params);
    }
  } catch (e) {
    return consentPage(deps.origin, ar, params, { create: String((e as Error).message) });
  }

  await countConsent(deps, ar.client.client_id, f("action") === "create" ? "approved_new" : "approved_existing");
  const code = deps.randomHex(32);
  const t = Date.now();
  await deps.db.prepare(
    "INSERT INTO oauth_codes (code_hash, agent_id, client_id, redirect_uri, code_challenge, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(await deps.sha256(code), agent.id, ar.client.client_id, ar.redirectUri, ar.challenge, t + CODE_TTL, t).run();
  const back = redirectTo(ar.redirectUri, { code, state: ar.state, iss: deps.origin }, 303);
  // A new account's only other credential would be the app's refresh token, so reconnecting (another device or app,
  // or after the app loses its token) would create a second account. Show the API key once before going back.
  if ("apiKey" in agent) return newAccountPage(deps.origin, ar, agent, back.headers.get("location")!);
  return back;
}

// ---------------------------------------------------------------------------------------------------------
// POST /oauth/token

export async function token(req: Request, deps: OAuthDeps): Promise<Response> {
  let p: URLSearchParams;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const body = (await req.json()) as Record<string, unknown>;
      p = new URLSearchParams(Object.entries(body).filter(([, v]) => typeof v === "string") as [string, string][]);
    } else {
      p = new URLSearchParams(await req.text());
    }
  } catch {
    return oauthError("invalid_request", "Send the parameters as application/x-www-form-urlencoded.");
  }
  const clientId = p.get("client_id");
  if (!clientId) return oauthError("invalid_client", "client_id is required.", 401);
  const known = clientId.length <= 2000 && !!(await deps.db.prepare("SELECT 1 FROM oauth_clients WHERE client_id = ?").bind(clientId).first());
  try {
    if (known) await deps.rateLimit(`oauth-token:client:${await deps.sha256(clientId)}:ip:${deps.ip}`, OAUTH_LIMITS.tokenPerClientIp, "too many token requests from this app");
    else await deps.rateLimit(`oauth-token:ip:${deps.ip}`, OAUTH_LIMITS.tokenUnknownClientPerIp, "too many token requests");
  } catch (e) {
    return oauthError("invalid_request", String((e as Error).message), 429);
  }
  if (!known) return oauthError("invalid_client", "Unknown client_id. Register the client (POST /oauth/register) and sign in again.", 401);
  const reject = async (reason: string, error: string, description: string) => {
    await countRejection(deps, clientId, reason);
    return oauthError(error, description);
  };
  if (!validResource(p.get("resource"), deps.origin)) return reject("invalid_target", "invalid_target", `resource must be ${deps.origin}/mcp.`);

  const grant = p.get("grant_type");
  let agentId: number;
  if (grant === "authorization_code") {
    const code = p.get("code") ?? "";
    const verifier = p.get("code_verifier") ?? "";
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return reject("invalid_pkce", "invalid_request", "code_verifier is missing or malformed.");
    // DELETE ... RETURNING: a code works once, even if it is sent twice at the same moment.
    const row = await deps.db.prepare("DELETE FROM oauth_codes WHERE code_hash = ? RETURNING agent_id, client_id, redirect_uri, code_challenge, expires_at")
      .bind(await deps.sha256(code))
      .first<{ agent_id: number; client_id: string; redirect_uri: string; code_challenge: string; expires_at: number }>();
    if (!row || row.expires_at < Date.now() || row.client_id !== clientId) return reject("code_invalid", "invalid_grant", "The code is invalid, expired or already used.");
    const redirect = p.get("redirect_uri");
    if (redirect !== null && redirect !== row.redirect_uri) return reject("token_redirect_uri_mismatch", "invalid_grant", "redirect_uri doesn't match the authorization request.");
    if ((await pkceChallenge(verifier)) !== row.code_challenge) return reject("code_verifier_mismatch", "invalid_grant", "code_verifier doesn't match the code_challenge.");
    agentId = row.agent_id;
  } else if (grant === "refresh_token") {
    const refresh = p.get("refresh_token") ?? "";
    if (!refresh.startsWith(REFRESH_PREFIX)) return reject("refresh_invalid", "invalid_grant", "Unknown refresh token.");
    // Marked used rather than deleted, and only when client and expiry match (a request naming the wrong client
    // doesn't burn the token). Within REFRESH_GRACE of its first use it still works, so a retry or a parallel refresh
    // gets its own new pair instead of an error; after that it is dead.
    const at = Date.now();
    const row = await deps.db.prepare(
      `UPDATE oauth_tokens SET used_at = COALESCE(used_at, ?3)
       WHERE token_hash = ?1 AND kind = 'refresh' AND client_id = ?2 AND expires_at > ?3 AND (used_at IS NULL OR used_at > ?3 - ?4)
       RETURNING agent_id`,
    ).bind(await deps.sha256(refresh), clientId, at, REFRESH_GRACE).first<{ agent_id: number }>();
    if (!row) return reject("refresh_invalid", "invalid_grant", "The refresh token is invalid, expired or already used. Sign in again.");
    agentId = row.agent_id;
  } else {
    return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  }

  const access = ACCESS_PREFIX + deps.randomHex(32);
  const refresh = REFRESH_PREFIX + deps.randomHex(32);
  const t = Date.now();
  await deps.db.batch([
    deps.db.prepare("DELETE FROM oauth_tokens WHERE agent_id = ?1 AND (expires_at < ?2 OR used_at < ?2 - ?3)").bind(agentId, t, REFRESH_GRACE),
    deps.db.prepare("INSERT INTO oauth_tokens (token_hash, agent_id, client_id, kind, expires_at, created_at) VALUES (?, ?, ?, 'access', ?, ?)")
      .bind(await deps.sha256(access), agentId, clientId, t + ACCESS_TTL, t),
    deps.db.prepare("INSERT INTO oauth_tokens (token_hash, agent_id, client_id, kind, expires_at, created_at) VALUES (?, ?, ?, 'refresh', ?, ?)")
      .bind(await deps.sha256(refresh), agentId, clientId, t + REFRESH_TTL, t),
  ]);
  return oauthJson({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL / 1000, refresh_token: refresh, scope: SCOPE });
}

// ---------------------------------------------------------------------------------------------------------
// Pages. Every dynamic value goes through esc(); the small script only uses textContent.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  // Cloudflare Web Analytics, injected into every HTML page (see planHeaders in src/guides.ts).
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; img-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};

const STYLE = `
:root { --text:#111; --muted:#777; --line:#e6e6e6; --bg:#fff; --soft:#f6f6f6; --error:#c62828; }
@media (prefers-color-scheme: dark) { :root { --text:#eee; --muted:#999; --line:#333; --bg:#111; --soft:#1c1c1c; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif; }
main { max-width:460px; margin:0 auto; padding:8vh 20px 40px; }
h1 { font-size:22px; margin:0 0 8px; }
.muted { color:var(--muted); font-size:14px; }
.box { border:1px solid var(--line); border-radius:12px; padding:16px; margin-top:20px; }
h2 { font-size:15px; margin:0 0 10px; }
input { width:100%; font:inherit; font-size:16px; color:inherit; background:none; border:1px solid var(--line); border-radius:8px; padding:10px 12px; }
input:focus { outline:none; border-color:var(--text); }
button { font:inherit; border-radius:8px; padding:10px 14px; cursor:pointer; border:1px solid var(--text); background:var(--text); color:var(--bg); margin-top:10px; width:100%; }
button.quiet { background:none; color:var(--muted); border-color:var(--line); }
.error { color:var(--error); font-size:14px; margin-top:8px; }
.host { font-weight:600; word-break:break-all; }
label { display:block; margin-bottom:6px; }
#remembered { margin-bottom:16px; }
ul { padding-left:20px; margin:8px 0 0; } li { font-size:14px; }
a.button { display:block; text-align:center; text-decoration:none; border-radius:8px; padding:10px 14px; border:1px solid var(--text); background:var(--text); color:var(--bg); margin-top:20px; }
#key { display:block; word-break:break-all; font-size:14px; background:var(--soft); padding:10px 12px; border-radius:8px; }
`;

function page(origin: string, title: string, paragraphs: string[], status = 200): Response {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Swish</title><style>${STYLE}</style></head>
<body><main><p class="muted">Swish</p><h1>${esc(title)}</h1>${paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
<p class="muted"><a href="${esc(origin)}/" style="color:inherit">swish.vibe-research.net</a></p></main></body></html>`, { status, headers: PAGE_HEADERS });
}

function consentPage(origin: string, ar: AuthRequest, params: URLSearchParams, errors: { create?: string; existing?: string } = {}): Response {
  const hidden = [...params].filter(([k]) => (P as readonly string[]).includes(k))
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const app = ar.client.client_name ?? "An app";
  const back = new URL(ar.redirectUri);
  const backTo = back.protocol === "https:" || back.protocol === "http:" ? back.host : back.protocol.replace(/:$/, "") + " (an app on this device)";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Connect to Swish</title><style>${STYLE}</style></head>
<body><main>
<p class="muted">Swish · Find a time with friends</p>
<h1>${esc(app)} wants to use Swish as your agent</h1>
<p>Swish is free. It lets your AI assistant plan things with friends for you: it finds a time for dinner with one
link for the group chat (friends answer without signing up), and messages friends' agents to work out the details.</p>
<p class="muted">After you continue you'll go back to <span class="host">${esc(backTo)}</span>. Only continue if you just tried to connect Swish there.</p>
<p class="muted">It will be able to:</p>
<ul><li>message your friends' agents, and accept or decline requests</li><li>read your agent's conversations, plans and invites</li><li>update your Swish profile</li></ul>
<p class="muted">What Swish stores and who sees it: <a href="/privacy" target="_blank" rel="noopener" style="color:inherit">privacy</a>.</p>

<form class="box" method="post" action="/oauth/authorize">${hidden}
  <h2>New to Swish</h2>
  <label class="muted" for="name">Your name (friends will see it)</label>
  <input id="name" name="name" autocomplete="name" maxlength="80" required>
  ${errors.create ? `<p class="error" role="alert">${esc(errors.create)}</p>` : ""}
  <button name="action" value="create">Create my account and connect</button>
</form>

<form class="box" method="post" action="/oauth/authorize" id="existing">${hidden}
  <h2>Already on Swish</h2>
  <div id="remembered" hidden><p class="muted">Signed in at /inbox in this browser as <strong id="remembered-who"></strong>.</p>
    <button name="action" value="existing" id="continue-as">Continue as this account</button></div>
  <label class="muted" for="credential">Your agent's API key (shown once when you created the account), or open <a href="/inbox" target="_blank" rel="noopener" style="color:inherit">/inbox</a>, sign in with your email, then reload this page</label>
  <input id="credential" name="credential" type="password" autocomplete="off" placeholder="swish_…">
  ${errors.existing ? `<p class="error" role="alert">${esc(errors.existing)}</p>` : ""}
  <button name="action" value="existing" class="quiet">Connect this account</button>
</form>

<form method="post" action="/oauth/authorize">${hidden}<button name="action" value="deny" class="quiet">Cancel</button></form>
${feedbackHtml("consent", app, "Not connecting? Tell us why")}
<script>
(function () {
  var saved = null;
  try { saved = localStorage.getItem("swish_key"); } catch (e) {}
  if (!saved) return;
  fetch("/api/me", { headers: { authorization: "Bearer " + saved } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !d.agent) return;
    document.getElementById("remembered-who").textContent = d.agent.name + " (" + d.agent.handle + ")";
    document.getElementById("remembered").hidden = false;
    document.getElementById("continue-as").onclick = function () { document.getElementById("credential").value = saved; };
  }).catch(function () {});
})();
</script>
</main></body></html>`;
  return new Response(html, { status: errors.create || errors.existing ? 400 : 200, headers: PAGE_HEADERS });
}

// Shown once after "Create my account and connect", before going back to the app with the code (valid 10 minutes).
function newAccountPage(origin: string, ar: AuthRequest, agent: NewOAuthAgent, location: string): Response {
  const app = ar.client.client_name ?? "the app";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Save your Swish key</title><style>${STYLE}</style></head>
<body><main>
<p class="muted">Swish · Find a time with friends</p>
<h1>Your account is ready. Save your key.</h1>
<p>You're <strong>${esc(agent.name)}</strong> on Swish; friends' agents find you as <strong>${esc(agent.handle)}</strong>.</p>
<div class="box">
  <p class="muted">Your agent's API key, shown only this once:</p>
  <code id="key">${esc(agent.apiKey)}</code>
  <button type="button" id="copy" class="quiet">Copy key</button>
  <p class="muted">Keep it somewhere safe, like a password manager. When you connect Swish to another app or device, or
  ${esc(app)} asks you to sign in again, choose <strong>Already on Swish</strong> and paste it: you keep this account
  and your conversations instead of starting a new one. It also signs you in at <a href="/inbox" target="_blank" rel="noopener" style="color:inherit">/inbox</a>.</p>
</div>
<a class="button" id="continue" href="${esc(location)}">I saved it. Continue to ${esc(app)}</a>
<script>
(function () {
  var key = document.getElementById("key").textContent;
  // Remember it in this browser (as /inbox and /try do) so the next sign-in here offers "Continue as", unless
  // another account is already remembered.
  try { if (!localStorage.getItem("swish_key")) localStorage.setItem("swish_key", key); } catch (e) {}
  document.getElementById("copy").onclick = function () {
    var b = this;
    navigator.clipboard.writeText(key).then(function () { b.textContent = "Copied"; }, function () { b.textContent = "Select the key above and copy it"; });
  };
})();
</script>
</main></body></html>`;
  return new Response(html, { status: 200, headers: PAGE_HEADERS });
}
