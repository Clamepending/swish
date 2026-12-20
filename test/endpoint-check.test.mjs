import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, register } from "./helpers.mjs";
import { checkEndpoint } from "../scripts/check-mcp-endpoint.mjs";

test("the read-only directory check passes against a local worker", async () => {
  const results = await checkEndpoint(BASE, (await register()).key);
  const failed = results.filter((r) => !r.ok);
  assert.deepEqual(failed, [], JSON.stringify(failed, null, 2));
  assert.ok(results.length >= 17);
});
