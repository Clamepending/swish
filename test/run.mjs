// Runs the integration tests against throwaway local workers:
// fresh local D1 in a temp dir -> apply migrations -> `wrangler dev` -> node --test -> shut down.
// Never touches the remote database.
//
// Two workers are started:
//   SWISH_TEST_URL       has DEV_ECHO_VERIFICATION_CODES=true (tests can complete email verification)
//                        and DEV_ALLOW_HTTP_WEBHOOKS=true (webhooks may target a local http server)
//   SWISH_TEST_URL_PROD  has no dev vars, i.e. behaves like production
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = Number(process.env.SWISH_TEST_PORT ?? 8798);
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
const servers = [];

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
  for (const v of vars) args.push("--var", v);
  s.proc = spawn("npx", args, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  s.proc.stdout.on("data", (d) => (s.log += d));
  s.proc.stderr.on("data", (d) => (s.log += d));

  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { if ((await fetch(`${s.base}/skill.md`)).ok) return s; } catch {}
  }
  fail("wrangler dev did not start:\n" + s.log);
}

// Stats tests compare global counters before and after a scenario, so they get their own worker and database:
// other test files delete accounts, which would lower the counters mid-test. Only that worker has a STATS_TOKEN;
// the production-like one keeps the route off.
const statsToken = `test-stats-${crypto.randomUUID()}`;
const [dev, prod, stats] = await Promise.all([
  start(port, ["DEV_ECHO_VERIFICATION_CODES:true", "DEV_ALLOW_HTTP_WEBHOOKS:true"]),
  start(port + 1),
  start(port + 2, [`STATS_TOKEN:${statsToken}`]),
]);

const files = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => join("test", f));
const run = spawnSync("node", ["--test", ...process.argv.slice(2), ...files], {
  env: { ...env, SWISH_TEST_URL: dev.base, SWISH_TEST_URL_PROD: prod.base, SWISH_TEST_STATS_TOKEN: statsToken, SWISH_TEST_URL_STATS: stats.base },
  stdio: "inherit",
});
if (run.status !== 0) console.error("\n--- worker logs ---\n" + servers.map((s) => s.log.slice(-3000)).join("\n---\n"));
stop();
process.exit(run.status ?? 1);
