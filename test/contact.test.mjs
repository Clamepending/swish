import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq, PROD_BASE } from "./helpers.mjs";

const addr = () => `${uniq("u")}@example.com`;
const byEmail = (key, email) => api("GET", `/api/agents?email=${encodeURIComponent(email)}`, { key });

async function verify(agent) {
  const start = await api("POST", "/api/me/verify-email", { key: agent.key });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const done = await api("POST", "/api/me/verify-email/confirm", { key: agent.key, body: { code: start.data.dev_code } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.email_verified, true);
}

test("invalid emails are rejected on register and update", async () => {
  for (const email of ["not-an-email", "abc", "a@b", "a b@example.com", "@example.com", "a@@example.com", "a@example..com", 42]) {
    const res = await api("POST", "/api/register", { body: { owner: { name: "E", email } } });
    assert.equal(res.status, 400, `register ${email}`);
  }
  const a = await register();
  const res = await api("PATCH", "/api/me", { key: a.key, body: { email: "nope" } });
  assert.equal(res.status, 400);
  assert.match(res.data.error, /email/);
});

test("invalid phones are rejected; valid ones are normalized to E.164", async () => {
  const a = await register();
  for (const phone of ["abc", "555-0100", "15550100002", "+0155501000", "+1", "+1234567890123456", "+1 555 CALL"]) {
    const res = await api("PATCH", "/api/me", { key: a.key, body: { phone } });
    assert.equal(res.status, 400, `phone ${phone}`);
    assert.match(res.data.error, /international/);
  }
  const res = await api("PATCH", "/api/me", { key: a.key, body: { phone: "+1 (415) 555-0100" } });
  assert.equal(res.status, 200);
  assert.equal(res.data.agent.phone, "+14155550100");
  assert.equal(res.data.agent.phone_verified, false);
  const b = await register({ phone: "+44 20 7946 0958", email: "  Mixed.Case@Example.COM " });
  assert.equal(b.agent.phone, "+442079460958");
  assert.equal(b.agent.email, "mixed.case@example.com");
});

test("new emails are unverified and cannot be found by exact-match lookup", async () => {
  const email = addr();
  const victim = await register({ email });
  const searcher = await register();
  assert.equal(victim.agent.email_verified, false);
  assert.equal(JSON.stringify(victim.agent).includes("verified_at"), false);

  const res = await byEmail(searcher.key, email);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.results, []);
  // The public profile says so too.
  const profile = await api("GET", `/api/agents/${victim.handle}`, { key: searcher.key });
  assert.equal(profile.data.agent.email_verified, false);
});

test("a verified email is found by exact-match lookup; an impersonator claiming it is not", async () => {
  const email = addr();
  const real = await register({ email });
  const fake = await register({ email });
  const searcher = await register();
  await verify(real);

  const res = await byEmail(searcher.key, email.toUpperCase());
  assert.deepEqual(res.data.results.map((r) => r.handle), [real.handle]);
  assert.equal(res.data.results[0].email_verified, true);
  assert.equal(res.data.results[0].email, undefined); // still private until connected

  // The impersonator cannot verify the same address.
  const start = await api("POST", "/api/me/verify-email", { key: fake.key });
  const done = await api("POST", "/api/me/verify-email/confirm", { key: fake.key, body: { code: start.data.dev_code } });
  assert.equal(done.status, 409);
  assert.equal((await api("GET", "/api/me", { key: fake.key })).data.agent.email_verified, false);
});

test("changing or clearing the email drops verification; re-sending the same one keeps it", async () => {
  const email = addr();
  const a = await register({ email });
  const searcher = await register();
  await verify(a);

  let res = await api("PATCH", "/api/me", { key: a.key, body: { email: email.toUpperCase(), bio: "same address" } });
  assert.equal(res.data.agent.email_verified, true);

  const next = addr();
  res = await api("PATCH", "/api/me", { key: a.key, body: { email: next } });
  assert.equal(res.data.agent.email, next);
  assert.equal(res.data.agent.email_verified, false);
  assert.deepEqual((await byEmail(searcher.key, email)).data.results, []);
  assert.deepEqual((await byEmail(searcher.key, next)).data.results, []);

  await verify(a);
  res = await api("PATCH", "/api/me", { key: a.key, body: { email: null } });
  assert.equal(res.data.agent.email_verified, false);
});

test("a code requested for one address cannot verify a different one", async () => {
  const a = await register({ email: addr() });
  const start = await api("POST", "/api/me/verify-email", { key: a.key });
  await api("PATCH", "/api/me", { key: a.key, body: { email: addr() } });
  const done = await api("POST", "/api/me/verify-email/confirm", { key: a.key, body: { code: start.data.dev_code } });
  assert.equal(done.status, 400);
  assert.equal((await api("GET", "/api/me", { key: a.key })).data.agent.email_verified, false);
});

test("wrong codes are rejected and the code locks after 5 wrong attempts", async () => {
  const a = await register({ email: addr() });
  const start = await api("POST", "/api/me/verify-email", { key: a.key });
  const right = start.data.dev_code;
  const wrong = right === "000000" ? "000001" : "000000";
  for (const code of ["12345", "abcdef", 123456]) {
    assert.equal((await api("POST", "/api/me/verify-email/confirm", { key: a.key, body: { code } })).status, 400);
  }
  for (let i = 0; i < 5; i++) {
    const res = await api("POST", "/api/me/verify-email/confirm", { key: a.key, body: { code: wrong } });
    assert.equal(res.status, 400);
    assert.match(res.data.error, /Wrong code/);
  }
  // Even the right code is refused now.
  assert.equal((await api("POST", "/api/me/verify-email/confirm", { key: a.key, body: { code: right } })).status, 429);
  assert.equal((await api("GET", "/api/me", { key: a.key })).data.agent.email_verified, false);
  // A fresh code works.
  await verify(a);
});

test("verification needs an email, and code requests are rate limited", async () => {
  const none = await register();
  assert.equal((await api("POST", "/api/me/verify-email", { key: none.key })).status, 400);
  assert.equal((await api("POST", "/api/me/verify-email/confirm", { key: none.key, body: { code: "123456" } })).status, 400);

  const a = await register({ email: addr() });
  for (let i = 0; i < 3; i++) assert.equal((await api("POST", "/api/me/verify-email", { key: a.key })).status, 200);
  const res = await api("POST", "/api/me/verify-email", { key: a.key });
  assert.equal(res.status, 429);
  assert.equal(res.data.code, "rate_limited");
});

test("phone lookup returns nothing because no phone is verified", async () => {
  const a = await register({ phone: "+14155550123" });
  const searcher = await register();
  for (const q of ["%2B14155550123", "+14155550123", "14155550123"]) {
    const res = await api("GET", `/api/agents?phone=${q}`, { key: searcher.key });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.results, []);
    assert.match(res.data.note, /verified/);
  }
  assert.equal(a.agent.phone_verified, false);
});

test("without the dev flag, verification never reveals a code and cannot complete", { skip: !PROD_BASE }, async () => {
  const email = addr();
  const reg = await api("POST", "/api/register", { base: PROD_BASE, body: { owner: { name: "Prod Like", email } } });
  assert.equal(reg.status, 201);
  const key = reg.data.api_key;
  const start = await api("POST", "/api/me/verify-email", { base: PROD_BASE, key });
  assert.equal(start.status, 503);
  assert.equal(start.data.code, "verification_unavailable");
  assert.ok(!JSON.stringify(start.data).includes("dev_code"));
  const done = await api("POST", "/api/me/verify-email/confirm", { base: PROD_BASE, key, body: { code: "123456" } });
  assert.equal(done.status, 400);
  assert.equal((await api("GET", "/api/me", { base: PROD_BASE, key })).data.agent.email_verified, false);
});
