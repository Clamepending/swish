// Runs the integration tests against throwaway local workers:
// fresh local D1 in a temp dir -> apply migrations -> start the workers -> node --test -> shut down.
// Never touches the remote database. To run only some files: npm test -- test/sealed.test.mjs
//
// The workers run in Miniflare, Wrangler's own local runtime, and not under `wrangler dev`. That puts a proxy in front of the
// worker, and the two close unused connections after the same 5 seconds. A request sent on a connection that was just closed
// got a 503 "Your worker restarted mid-request" (POST) or waited for a later request (GET), so random tests failed.
//
// The workers:
//   SWISH_TEST_URL       has DEV_ECHO_VERIFICATION_CODES=true (tests can complete email verification)
//                        and DEV_ALLOW_HTTP_WEBHOOKS=true (webhooks may target a local http server)
//   SWISH_TEST_URL_PROD  has no dev vars, i.e. behaves like production
//   SWISH_TEST_URL_STATS has STATS_TOKEN, for stats tests (nothing else runs there), and MCP_PROBE_TOKEN
//                        (registry health checks; it reads only, so it cannot move the counters)
//   SWISH_TEST_URL_MAIL  has RESEND_API_KEY and sends email to a fake Resend server in this process,
//                        whose received emails tests read at SWISH_TEST_RESEND_URL/_sent
import { spawn } from "node:child_process";
import { appendFileSync, copyFileSync, cpSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const port = Number(process.env.SWISH_TEST_PORT ?? 8798);
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
const servers = [];
const moreVars = {}; // port -> extra settings for that server

const { unstable_getMiniflareWorkerOptions } = await import("wrangler");
// The Miniflare that this Wrangler uses, wherever npm put it.
const { Miniflare, Log, LogLevel } = createRequire(createRequire(import.meta.url).resolve("wrangler"))("miniflare");

const work = mkdtempSync(join(tmpdir(), "swish-test-")); // the built worker, an empty database, and each worker's own copy
let testing; // the `node --test` process
const stop = () => Promise.allSettled(servers.map((s) => s.mf.dispose()));
// Also when stopped early (Ctrl-C, a timeout): the tests end with this process, and Miniflare ends its servers itself.
process.on("exit", () => {
  try { process.kill(-testing.pid, "SIGKILL"); } catch {}
  rmSync(work, { recursive: true, force: true });
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
const fail = async (msg) => {
  console.error(msg);
  await stop();
  process.exit(1);
};

const wrangler = (...args) => new Promise((resolve) => {
  const p = spawn("npx", ["wrangler", ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", async (code) => { if (code !== 0) await fail(`wrangler ${args.join(" ")}:\n${out}`); resolve(); });
});
const built = join(work, "built"), emptyDb = join(work, "empty-db");
await Promise.all([
  wrangler("deploy", "--dry-run", "--outdir", built),
  wrangler("d1", "migrations", "apply", "swish", "--local", "--persist-to", emptyDb),
]);
copyFileSync("test/front.js", join(built, "front.js"));
const { workerOptions } = unstable_getMiniflareWorkerOptions("wrangler.jsonc");
const module = (name) => ({ path: join(built, name), type: name.endsWith(".js") ? "ESModule" : name.endsWith(".md") ? "Text" : "Data" });
const modules = ["front.js", ...readdirSync(built).filter((f) => f !== "front.js" && f !== "README.md" && !f.endsWith(".map"))].map(module);

async function start(port, vars = []) {
  const persist = join(work, String(port));
  cpSync(emptyDb, persist, { recursive: true });
  const s = { persist, log: "", mf: null, base: `http://localhost:${port}` };
  const keep = (line) => { s.log += line + "\n"; appendFileSync(join(persist, "output.log"), line + "\n"); };
  keep("");
  const { modulesRules, ...options } = workerOptions;
  s.mf = new Miniflare({
    ...options, name: "swish", modules, modulesRoot: built,
    bindings: Object.fromEntries([...vars, ...(moreVars[port] ?? [])].map((v) => [v.slice(0, v.indexOf(":")), v.slice(v.indexOf(":") + 1)])),
    host: "localhost", port, defaultPersistRoot: join(persist, "v3"),
    unsafeTriggerHandlers: true, // /cdn-cgi/handler/scheduled and /cdn-cgi/handler/email
    log: Object.assign(new Log(LogLevel.INFO), { log: keep }),
    handleStructuredLogs: ({ level, message }) => keep(`[${level}] ${message}`),
  });
  servers.push(s);
  try { await s.mf.ready; } catch (e) { await fail(`the worker on port ${port} did not start: ${e.stack}\n${s.log}`); }
  return s;
}

// A stand-in for api.telegram.org: remembers each call and answers ok. Tests read them at /_calls.
const telegramToken = `123456:${"t".repeat(35)}`, telegramSecret = `tg-${crypto.randomUUID()}`, telegramCalls = [];
const telegramApi = createServer(async (req, res) => {
  let b = ""; for await (const c of req) b += c;
  if (req.url === "/_calls") return res.end(JSON.stringify(telegramCalls));
  const [, token, method] = req.url.match(/^\/bot([^/]+)\/(\w+)$/) ?? [];
  const ok = token === telegramToken;
  if (ok) telegramCalls.push({ method, body: JSON.parse(b || "{}") });
  res.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
  res.end(JSON.stringify(ok ? { ok, result: method === "getMe" ? { username: "swish_test_bot", supports_inline_queries: true } : true } : { ok, description: "Unauthorized" }));
});
await new Promise((r) => telegramApi.listen(0, "127.0.0.1", r));
const telegramUrl = `http://127.0.0.1:${telegramApi.address().port}`;
moreVars[port] = [`TELEGRAM_BOT_TOKEN:${telegramToken}`, `TELEGRAM_WEBHOOK_SECRET:${telegramSecret}`, `DEV_TELEGRAM_API_BASE:${telegramUrl}`];
// The Fediverse account's key (test/fediverse.test.mjs plays the other servers).
const fediverseKey = (await import("node:crypto")).generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
moreVars[port].push(`FEDIVERSE_KEY:${fediverseKey}`);
// The address people cc (test/when-email.test.mjs). The local runtime saves each reply to a file and prints where.
moreVars[port].push("WHEN_EMAIL:when@swish.example");
env.SWISH_TEST_TELEGRAM = JSON.stringify({ token: telegramToken, secret: telegramSecret, url: telegramUrl });

// Stats tests compare global counters before and after a scenario, so they get their own worker and database:
// other test files delete accounts, which would lower the counters mid-test. Only that worker has a STATS_TOKEN;
// the production-like one keeps the route off.
const openaiChallenge = `test-challenge-${crypto.randomUUID()}`;
const statsToken = `test-stats-${crypto.randomUUID()}`;
const probeToken = `test-probe-${crypto.randomUUID()}`;

// A fake Resend API: records what the worker sends, and rejects recipients containing "bounce" like Resend would.
const resendKey = `test-resend-${crypto.randomUUID()}`;
const sentEmails = [];
const resend = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    const reply = (status, data) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.method === "GET" && req.url === "/_sent") return reply(200, sentEmails);
    if (req.method !== "POST" || req.url !== "/emails") return reply(404, { name: "not_found", message: "Not found" });
    if (req.headers.authorization !== `Bearer ${resendKey}`) return reply(401, { name: "missing_api_key", message: "Invalid API key" });
    const email = JSON.parse(body);
    if (email.to.some((t) => t.includes("bounce"))) return reply(422, { name: "validation_error", message: "Invalid `to` field." });
    const id = `fake-${sentEmails.length + 1}`;
    sentEmails.push({ id, ...email });
    reply(200, { id });
  });
});
await new Promise((r) => resend.listen(0, "127.0.0.1", r));
const resendUrl = `http://127.0.0.1:${resend.address().port}`;

// A Discord app key pair for this run: the dev worker gets the public key, tests sign interactions with the private one.
const discordKeys = (await import("node:crypto")).generateKeyPairSync("ed25519");
const discordPublicHex = Buffer.from(discordKeys.publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const discordPrivatePem = discordKeys.privateKey.export({ format: "pem", type: "pkcs8" });

const [dev, prod, stats, mail, links] = await Promise.all([
  start(port, ["DEV_ECHO_VERIFICATION_CODES:true", `OPENAI_APPS_CHALLENGE:${openaiChallenge}`, "DEV_ALLOW_HTTP_WEBHOOKS:true", "DEV_ALLOW_HTTP_CLIENT_METADATA:true", `DISCORD_PUBLIC_KEY:${discordPublicHex}`]),
  start(port + 1),
  start(port + 2, [`STATS_TOKEN:${statsToken}`, `MCP_PROBE_TOKEN:${probeToken}`]),
  start(port + 3, [`RESEND_API_KEY:${resendKey}`, `DEV_RESEND_API_BASE:${resendUrl}`]),
  // For test/open-links.test.mjs alone. It edits the database from a second process to make time pass, and that can lock
  // it for a moment, so no other test may depend on this one.
  start(port + 4, [`STATS_TOKEN:${statsToken}`]),
]);

const args = process.argv.slice(2), only = args.filter((a) => a.endsWith(".test.mjs"));
const files = only.length ? only : readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => join("test", f));
// Async spawn, not spawnSync: the fake Resend server above runs in this process and must keep answering.
const run = await new Promise((resolve) => {
  testing = spawn("node", ["--test", ...args.filter((a) => !only.includes(a)), ...files], {
    env: { ...env, SWISH_TEST_URL: dev.base, SWISH_TEST_DEV_OUTPUT: join(dev.persist, "output.log"), SWISH_TEST_URL_PROD: prod.base, SWISH_TEST_STATS_TOKEN: statsToken, SWISH_TEST_PROBE_TOKEN: probeToken, SWISH_TEST_URL_STATS: stats.base, SWISH_TEST_URL_LINKS: links.base, SWISH_TEST_LINKS_DB: links.persist,
      SWISH_TEST_URL_MAIL: mail.base, SWISH_TEST_RESEND_URL: resendUrl, SWISH_TEST_DISCORD_PRIVATE_KEY: discordPrivatePem, SWISH_TEST_OPENAI_CHALLENGE: openaiChallenge },
    stdio: "inherit", detached: true, // a process group of its own, so that everything in it can be ended at once
  });
  testing.on("exit", (code) => resolve({ status: code }));
});
if (run.status !== 0) console.error("\n--- worker logs ---\n" + servers.map((s) => s.log.slice(-3000)).join("\n---\n"));
await stop();
resend.close();
process.exit(run.status ?? 1);
