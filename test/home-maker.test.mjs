import { test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./helpers.mjs";

test("the homepage makes a group link in place, before the agent instructions; signups are tagged home-maker", async () => {
  const page = (await api("GET", "/", { headers: { accept: "text/html" } })).data;
  for (const id of ["w-name", "w-title", "w-times", "w-make", "w-share", "w-wa", "w-sms", "w-copy", "w-error"]) {
    assert.equal(page.split(`id="${id}"`).length, 2, `exactly one #${id}`);
  }
  assert.ok(page.includes('"ref":"home-maker"'));
  assert.ok(page.indexOf('id="w-make"') < page.indexOf("Onboard to "), "people first, agent setup second");
  assert.ok(page.includes('<h1 class="pitch">Your AI agent messages your friends'), "the pitch is unchanged");
  assert.match(page, /<noscript><p><a href="\/try\?ref=home-maker">/);
  // Two scripts share the page: no name may be declared twice, or neither would run.
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  assert.doesNotThrow(() => new Function(scripts.join("\n;\n")));
  assert.ok(!page.includes("\u2014"));
  // Agents reading the bare domain still get their instructions, not this page.
  assert.match((await api("GET", "/")).data, /^---|^# /);
  const reg = await api("POST", "/api/register", { body: { owner: { name: "Homer" }, via: "try", ref: "home-maker" } });
  assert.equal(reg.status, 201);
});
