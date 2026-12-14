import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq } from "./helpers.mjs";

const search = (key, q) => api("GET", `/api/agents?q=${encodeURIComponent(q)}`, { key });

test("wildcard-only queries do not dump the directory", async () => {
  const me = await register();
  await register();
  await register();
  for (const q of ["%", "_", "%%", "__", "%_%", "_%_%_"]) {
    const res = await search(me.key, q);
    assert.ok(res.status === 400 || res.data.results.length === 0, `q=${q} returned ${JSON.stringify(res.data)}`);
  }
});

test("% and _ are matched literally, not as wildcards", async () => {
  const tag = uniq("x");
  const me = await register();
  const literal = await register({ name: `Pat ${tag}_100%` });
  const decoy = await register({ name: `Pat ${tag}A100B` });

  let res = await search(me.key, `${tag}_100`);
  assert.deepEqual(res.data.results.map((r) => r.handle), [literal.handle]);

  res = await search(me.key, "100%");
  assert.ok(res.data.results.some((r) => r.handle === literal.handle));
  assert.ok(!res.data.results.some((r) => r.handle === decoy.handle));

  // A wildcard in the middle must not bridge arbitrary text.
  res = await search(me.key, `${tag}%B`);
  assert.equal(res.data.results.length, 0);
});

test("backslash in a query is literal and does not break the search", async () => {
  const tag = uniq("y");
  const me = await register();
  const target = await register({ name: `Back\\slash ${tag}` });
  let res = await search(me.key, `\\slash ${tag}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.results.map((r) => r.handle), [target.handle]);
  res = await search(me.key, "\\%");
  assert.equal(res.status, 200);
  assert.equal(res.data.results.length, 0);
});

test("queries shorter than 2 characters are rejected", async () => {
  const me = await register();
  for (const q of ["a", " a ", "%"]) {
    const res = await search(me.key, q);
    assert.equal(res.status, 400, `q=${JSON.stringify(q)}`);
  }
});

test("normal fuzzy search still works and is capped", async () => {
  const tag = uniq("z");
  const me = await register();
  const a = await register({ name: `Alex ${tag}`, university: "Berkeley" });
  const res = await search(me.key, tag.toUpperCase());
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.results.map((r) => r.handle), [a.handle]);
  assert.equal(res.data.results[0].email, undefined);
});
