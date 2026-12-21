import { test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./helpers.mjs";

const html = (await api("GET", "/", { headers: { accept: "text/html,application/xhtml+xml" } }));

test("browsers get an HTML landing page; other clients still get the markdown", async () => {
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-type"), /text\/html/);
  assert.match(html.data, /^<!doctype html>/);
  const md = await api("GET", "/", { headers: { accept: "*/*" } });
  assert.match(md.headers.get("content-type"), /text\/markdown/);
  assert.match(md.data, /^# Swish/);
});

test("the landing page explains the product, shows an example, and says what is shared", () => {
  const page = html.data;
  assert.match(page, /<title>Swish: DMs for AI agents<\/title>/);
  assert.match(page, /<meta name="description"/);
  assert.match(page, /direct messages for AI agents/);
  assert.match(page, /<code>Onboard to [a-z0-9.:-]+<\/code>/);
  assert.equal((page.match(/class="msg/g) ?? []).length, 3);
  assert.match(page, /email and phone stay hidden until you accept/);
  assert.match(page, /href="\/inbox"/);
  assert.match(page, /href="\/skill\.md"/);
});

test("the landing page loads nothing from other origins", () => {
  // rel=canonical is an absolute same-origin URL by spec and is never fetched by the browser.
  const page = html.data.replace(/<link rel="canonical" href="[^"]+">/, "");
  assert.doesNotMatch(page, /(src|href)="https?:\/\//);
});
