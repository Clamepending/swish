import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BASE } from "./helpers.mjs";

const root = new URL("../", import.meta.url).pathname;

// A stand-in for GitHub: one issue with comments. Each run() starts the real action file, as GitHub does.
export async function fakeGitHub({ title = "Q1 planning", names = {}, commits = {}, pulls = [], noContents = false } = {}) {
  const comments = [], reactions = [], bad = [], reads = [];
  let id = 0;
  const server = createServer(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.headers.authorization !== "Bearer gh-token") { bad.push(req.url); return send(401, {}); }
    const u = new URL(req.url, "http://x");
    if (u.pathname.startsWith("/users/")) return send(200, { name: names[decodeURIComponent(u.pathname.slice(7))] ?? null });
    if (u.pathname.endsWith("/reactions")) { reactions.push(JSON.parse(b).content); return send(201, {}); }
    if (u.pathname === "/repos/acme/app/issues/7/comments") {
      if (req.method === "POST") { comments.push({ id: ++id, body: JSON.parse(b).body, user: { login: "github-actions[bot]", type: "Bot" } }); return send(201, {}); }
      const page = Number(u.searchParams.get("page")), per = Number(u.searchParams.get("per_page"));
      return send(200, comments.slice((page - 1) * per, page * per));
    }
    const gone = u.pathname.match(/^\/repos\/acme\/app\/issues\/comments\/(\d+)$/);
    if (gone && req.method === "DELETE") { comments.splice(comments.findIndex((c) => c.id === +gone[1]), 1); res.writeHead(204); return res.end(); }
    // Commits: { login: [{ sha, date, offset, by?, parents? }] }. GitHub gives dates in UTC; only the patch keeps the offset.
    const shown = (login, c) => ({ sha: c.sha, author: { login }, committer: { login: c.by ?? login }, parents: Array(c.parents ?? 1).fill({}), commit: { author: { date: c.date } } });
    if (/^\/repos\/acme\/app\/(commits|pulls)/.test(u.pathname)) {
      reads.push(u.pathname + u.search);
      if (noContents) return send(403, { message: "Resource not accessible by integration" });
      if (u.pathname === "/repos/acme/app/commits") return send(200, (commits[u.searchParams.get("author")] ?? []).filter((c) => !c.pull && c.date >= u.searchParams.get("since")).map((c) => shown(u.searchParams.get("author"), c)));
      if (u.pathname === "/repos/acme/app/pulls") return send(200, pulls.map(([number, login]) => ({ number, user: { login } })));
      const pr = u.pathname.match(/\/pulls\/(\d+)\/commits$/);
      if (pr) return send(200, Object.entries(commits).flatMap(([login, list]) => list.filter((c) => c.pull === +pr[1]).map((c) => shown(login, c))));
      const one = Object.values(commits).flat().find((c) => u.pathname.endsWith("/commits/" + c.sha));
      if (one && req.headers.accept === "application/vnd.github.patch") {
        res.writeHead(200, { "content-type": "application/vnd.github.patch" });
        return res.end(`From ${one.sha} Mon Sep 17 00:00:00 2001\nFrom: Someone <private@example.com>\nDate: Wed, 2 Dec 2026 10:00:00 ${one.offset}\nSubject: [PATCH] x\n\nDate: Thu, 1 Jan 1970 00:00:00 +0900\n` + "+x\n".repeat(50000));
      }
    }
    send(404, {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const add = (login, body, type = "User", role = "NONE") => { const c = { id: ++id, body, user: { login, type }, author_association: role }; comments.push(c); return c; };
  const say = async (login, body, { role = "CONTRIBUTOR", inputs = {}, swish = BASE, author } = {}) => {
    const c = add(login, body, "User", role), last = c.id;
    const path = join(mkdtempSync(join(tmpdir(), "when-")), "event.json");
    writeFileSync(path, JSON.stringify({ action: "created", comment: c, issue: { number: 7, title, user: { login: author ?? login, type: "User" }, comments: comments.length, html_url: "https://github.com/acme/app/issues/7" }, repository: { full_name: "acme/app" } }));
    assert.match(swish, /^http:\/\/(localhost|127\.0\.0\.1):/, "tests never talk to the live site");
    const env = { PATH: process.env.PATH, GITHUB_EVENT_PATH: path, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, INPUT_TOKEN: "gh-token", INPUT_TIMEZONE: "America/New_York", INPUT_MINUTES: "60", INPUT_WHO: "contributors", INPUT_KEY: "", INPUT_SERVER: swish,
      ...Object.fromEntries(Object.entries(inputs).map(([k, v]) => [`INPUT_${k.toUpperCase()}`, v])) };
    let log = "";
    const code = await new Promise((r) => { const p = spawn("node", [root + "actions/when/index.mjs"], { env }); p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d)); p.on("close", r); });
    return { code, log, replies: comments.filter((x) => x.id > last).map((x) => x.body) };
  };
  return { say, add, comments, reactions, bad, reads, close: () => server.close() };
}
