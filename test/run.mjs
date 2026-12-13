// Runs the integration tests against a throwaway local worker:
// fresh local D1 in a temp dir -> apply migrations -> `wrangler dev` -> node --test -> shut down.
// Never touches the remote database. To test a server you started yourself:
//   SWISH_TEST_URL=http://localhost:8787 node --test test/
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = process.env.SWISH_TEST_PORT ?? "8798";
const persist = mkdtempSync(join(tmpdir(), "swish-test-"));
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };

const migrate = spawnSync("npx", ["wrangler", "d1", "migrations", "apply", "swish", "--local", "--persist-to", persist], { env, encoding: "utf8" });
if (migrate.status !== 0) {
  console.error(migrate.stdout, migrate.stderr);
  process.exit(1);
}

const server = spawn("npx", ["wrangler", "dev", "--port", port, "--persist-to", persist], { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

const stop = () => {
  try { process.kill(-server.pid, "SIGTERM"); } catch {}
  rmSync(persist, { recursive: true, force: true });
};

const base = `http://localhost:${port}`;
let ready = false;
for (let i = 0; i < 120 && !ready; i++) {
  await new Promise((r) => setTimeout(r, 500));
  try { ready = (await fetch(`${base}/skill.md`)).ok; } catch {}
}
if (!ready) {
  console.error("wrangler dev did not start:\n" + log);
  stop();
  process.exit(1);
}

const files = readdirSync("test").filter((f) => f.endsWith(".test.mjs")).map((f) => join("test", f));
const run = spawnSync("node", ["--test", ...process.argv.slice(2), ...files], { env: { ...env, SWISH_TEST_URL: base }, stdio: "inherit" });
if (run.status !== 0) console.error("\n--- worker log ---\n" + log.slice(-4000));
stop();
process.exit(run.status ?? 1);
