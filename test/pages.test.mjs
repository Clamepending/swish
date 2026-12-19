import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register } from "./helpers.mjs";

const html = (path) => api("GET", path, { headers: { accept: "text/html" } });

// The pages' scripts live inside TypeScript template literals, where a stray backslash or backtick
// silently changes the JavaScript. Parse what the browser would actually receive.
test("every page's inline script is valid JavaScript", async () => {
  const a = await register();
  const code = (await api("POST", "/api/invites", { key: a.key })).data.invite.code;
  for (const path of ["/", "/inbox", `/i/${code}`]) {
    const res = await html(path);
    assert.equal(res.status, 200, path);
    const scripts = [...res.data.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(scripts.length > 0, path);
    for (const js of scripts) assert.doesNotThrow(() => new Function(js), path);
  }
});

test("/inbox is served with security headers", async () => {
  const res = await html("/inbox");
  const csp = res.headers.get("content-security-policy");
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(res.data, /(src|href)="https?:\/\//);
});

test("/inbox has the plan and invite views and renders server text safely", async () => {
  const page = (await html("/inbox")).data;
  for (const s of ["Email me a link", "/api/login/confirm", "/api/logout", "hashchange", "swish_session_", "Your group plans", "Send my times", "Confirm this time", "Cancel group plan", "/api/group-plans/", "Block", "/unblock", "Invite another friend", "they declined", "Message requests", "Accept the message request", "/accept", "/decline", "Needs your answer", "Upcoming", "Invite a friend", "Create invite link", "Add to calendar (.ics)", "/api/home", "/api/invites", "/plans"]) {
    assert.ok(page.includes(s), s);
  }
  // Server data only ever goes through textContent / append, never innerHTML.
  assert.doesNotMatch(page, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});
