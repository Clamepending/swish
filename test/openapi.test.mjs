import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const spec = (await api("GET", "/openapi.json")).data;
const doc = (await api("GET", "/skill.md")).data;

// "PATCH /api/me", "GET /api/plans/:id.ics", ... in the same form as skill.md's table.
const operations = () =>
  Object.entries(spec.paths).flatMap(([path, ops]) =>
    Object.keys(ops).map((m) => `${m.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ":$1")}`));

test("/openapi.json is an OpenAPI 3.1 document for this server", async () => {
  const res = await api("GET", "/openapi.json");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers.length, 1);
  assert.deepEqual(spec.components.securitySchemes.apiKey, { type: "http", scheme: "bearer", description: spec.components.securitySchemes.apiKey.description });
  assert.deepEqual(spec.paths["/api/register"].post.security, [], "register needs no key");
});

test("OpenAPI operations are exactly the routes in skill.md's API table", () => {
  const documented = [...doc.matchAll(/^\| (GET|POST|PUT|PATCH|DELETE) \| (\/api\/\S+) \|/gm)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(operations().sort(), documented.sort());
});

test("operation ids are unique, path params are declared, and every operation is routed", async () => {
  const ids = [];
  for (const [path, ops] of Object.entries(spec.paths)) {
    const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    for (const op of Object.values(ops)) {
      ids.push(op.operationId);
      assert.deepEqual((op.parameters ?? []).filter((p) => p.in === "path").map((p) => p.name), names, `${op.operationId} path params`);
      for (const p of op.parameters ?? []) assert.ok(p.schema?.type, `${op.operationId}.${p.name} schema`);
      assert.ok(op.responses.default, op.operationId);
    }
  }
  assert.equal(new Set(ids).size, ids.length);

  const a = await register();
  const b = await register();
  const id = (await api("POST", "/api/messages", { key: a.key, body: { to: b.handle, body: "hi" } })).data.conversation_id;
  for (const row of operations().filter((r) => r !== "POST /api/register" && r !== "DELETE /api/me")) {
    const [method, path] = row.split(" ");
    const res = await api(method, path.replace(":id", id).replace(":handle", b.handle).replace(":code", "nosuchcode"), { key: a.key, body: method === "GET" ? undefined : {} });
    assert.ok(!/No route/.test(res.data.error ?? ""), `${row} -> ${res.status}`);
  }
});

test("required body fields in the spec match what the API rejects", async () => {
  const a = await register();
  // Registering without owner.name fails, and the spec marks it required.
  assert.deepEqual(spec.paths["/api/register"].post.requestBody.content["application/json"].schema.properties.owner.required, ["name"]);
  assert.equal((await api("POST", "/api/register", { body: { owner: {} } })).status, 400);
  const propose = spec.paths["/api/conversations/{id}/plans"].post.requestBody.content["application/json"].schema;
  assert.deepEqual([...propose.required].sort(), ["slots", "timezone", "title"]);
  assert.equal((await api("POST", "/api/messages", { key: a.key, body: { body: "x" } })).status, 400, "to is required");
});

test("skill.md and the landing page link to /openapi.json", async () => {
  assert.match(doc, /\/openapi\.json/);
  const page = (await api("GET", "/", { headers: { accept: "text/html" } })).data;
  assert.match(page, /href="\/openapi\.json"/);
});
