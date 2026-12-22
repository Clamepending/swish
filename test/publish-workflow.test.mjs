import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("publishing to the MCP Registry only ever happens by hand, from main, with pinned tools and no stored secret", () => {
  const yml = readFileSync(new URL("../.github/workflows/publish-mcp-registry.yml", import.meta.url), "utf8");
  const triggers = yml.slice(yml.indexOf("\non:"), yml.indexOf("\npermissions:"));
  assert.match(triggers, /workflow_dispatch:/);
  assert.doesNotMatch(triggers, /\b(push|pull_request\w*|schedule|release|workflow_run|repository_dispatch):/);
  assert.match(yml, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(yml, /^permissions: \{\}$/m);
  assert.doesNotMatch(yml, /secrets\./);
  for (const [, ref] of yml.matchAll(/uses: \S+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/, "actions are pinned to a commit");
  // What someone types reaches the shell only as an environment variable, never as part of the script.
  for (const [, script] of yml.matchAll(/run: \|\n((?: {10}.*\n)+)/g)) assert.doesNotMatch(script, /\$\{\{/);
  assert.ok(yml.indexOf("cosign verify-blob") < yml.indexOf("tar xzf"), "verified before it is unpacked");
});
