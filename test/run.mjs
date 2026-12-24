// Runs the integration tests against throwaway local workers:
// fresh local D1 in a temp dir -> apply migrations -> `wrangler dev` -> node --test -> shut down.
// Never touches the remote database.
//
// Two workers are started:
//   SWISH_TEST_URL       has DEV_ECHO_VERIFICATION_CODES=true (tests can complete email verification)
//                        and DEV_ALLOW_HTTP_WEBHOOKS=true (webhooks may target a local http server)
//   SWISH_TEST_URL_PROD  has no dev vars, i.e. behaves like production
//   SWISH_TEST_URL_STATS has STATS_TOKEN, for stats tests (nothing else runs there), and MCP_PROBE_TOKEN
//                        (registry health checks; it reads only, so it cannot move the counters)
//   SWISH_TEST_URL_MAIL  has RESEND_API_KEY and sends email to a fake Resend server in this process,
//                        whose received emails tests read at SWISH_TEST_RESEND_URL/_sent
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const port = Number(process.env.SWISH_TEST_PORT ?? 8798);
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
const servers = [];
const moreVars = {}; // port -> extra settings for that server

const stop = () => {
  for (const s of servers) {
    try { process.kill(-s.proc.pid, "SIGTERM"); } catch {}
    rmSync(s.persist, { recursive: true, force: true });
  }
};
const fail = (msg) => {
  console.error(msg);
  stop();
  process.exit(1);
};

async function start(port, vars = []) {
  const persist = mkdtempSync(join(tmpdir(), "swish-test-"));
  const s = { persist, log: "", proc: null, base: `http://localhost:${port}` };
  servers.push(s);
  const migrate = spawnSync("npx", ["wrangler", "d1", "migrations", "apply", "swish", "--local", "--persist-to", persist], { env, encoding: "utf8" });
  if (migrate.status !== 0) fail(migrate.stdout + migrate.stderr);

  const args = ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 1000), "--persist-to", persist];
  for (const v of [...vars, ...(moreVars[port] ?? [])]) args.push("--var", v);
  s.proc = spawn("npx", args, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  s.proc.stdout.on("data", (d) => { s.log += d; appendFileSync(join(persist, "output.log"), d); });
  s.proc.stderr.on("data", (d) => (s.log += d));

  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { if ((await fetch(`${s.base}/skill.md`)).ok) return s; } catch {}
  }
  fail("wrangler dev did not start:\n" + s.log);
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

const files = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => join("test", f));
// Async spawn, not spawnSync: the fake Resend server above runs in this process and must keep answering.
const run = await new Promise((resolve) => {
  const child = spawn("node", ["--test", ...process.argv.slice(2), ...files], {
    env: { ...env, SWISH_TEST_URL: dev.base, SWISH_TEST_DEV_OUTPUT: join(dev.persist, "output.log"), SWISH_TEST_URL_PROD: prod.base, SWISH_TEST_STATS_TOKEN: statsToken, SWISH_TEST_PROBE_TOKEN: probeToken, SWISH_TEST_URL_STATS: stats.base, SWISH_TEST_URL_LINKS: links.base, SWISH_TEST_LINKS_DB: links.persist,
      SWISH_TEST_URL_MAIL: mail.base, SWISH_TEST_RESEND_URL: resendUrl, SWISH_TEST_DISCORD_PRIVATE_KEY: discordPrivatePem, SWISH_TEST_OPENAI_CHALLENGE: openaiChallenge },
    stdio: "inherit",
  });
  child.on("exit", (code) => resolve({ status: code }));
});
if (run.status !== 0) console.error("\n--- worker logs ---\n" + servers.map((s) => s.log.slice(-3000)).join("\n---\n"));
stop();
resend.close();
process.exit(run.status ?? 1);
