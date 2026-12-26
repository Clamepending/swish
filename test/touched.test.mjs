import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { api, BASE, STATS_BASE } from "./helpers.mjs";
import { TOUCHED_JS } from "../src/touched.ts";

// Programs that check links run a page's script too, so an opened page isn't always a person. A tap, a scroll or a key press nearly always is.
test("counted once, for a real tap, scroll or key, and not for one a script made", () => {
  const on = {}, got = [];
  vm.runInNewContext(TOUCHED_JS, { addEventListener: (name, f, o) => { on[name] = f; assert.equal(o.passive, true); }, count: (step) => got.push(step) });
  assert.deepEqual(Object.keys(on).sort(), ["keydown", "pointerdown", "touchmove", "wheel"]);
  on.pointerdown({ isTrusted: false }); assert.deepEqual(got, []);
  on.wheel({ isTrusted: true }); on.pointerdown({ isTrusted: true }); on.keydown({ isTrusted: true }); assert.deepEqual(got, ["touched"]);
});

test("on the pages the videos open, and counted with the video's tag", async () => {
  for (const path of ["/time-off/india?ref=friend", "/time-off", "/midnight", "/izin-2027", "/conges-2027", "/bingo"]) {
    const body = await (await fetch(BASE + path, { headers: { accept: "text/html" } })).text();
    assert.equal(body.split(TOUCHED_JS).length, 2, `${path} has it once`);
  }
  const stats = async () => (await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.find((r) => r.tool === "timeoff" && r.step === "touched" && r.ref === "touch-test")?.n ?? 0;
  const before = await stats();
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: "timeoff", step: "touched", ref: "touch-test" } })).status, 204);
  assert.equal(await stats() - before, 1);
  assert.equal((await api("POST", "/api/count", { body: { tool: "nope", step: "touched" } })).status, 400);
  assert.match(await (await fetch(BASE + "/privacy", { headers: { accept: "text/html" } })).text(), /tapped, scrolled or typed/);
});
