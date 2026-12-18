import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq, MAIL_BASE, RESEND_URL, PROD_BASE } from "./helpers.mjs";

const sent = async () => (await fetch(`${RESEND_URL}/_sent`)).json();
const mail = { base: MAIL_BASE };

test("with RESEND_API_KEY, verify-email sends the code through Resend and the emailed code verifies", async () => {
  const address = `${uniq("owner")}@example.com`;
  const a = await register({ name: "Mail Owner <b>", email: address }, mail);
  const before = (await sent()).length;

  const start = await api("POST", "/api/me/verify-email", { ...mail, key: a.key });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  assert.equal(start.data.dev_code, undefined, "the code is never in the API response");

  const emails = (await sent()).slice(before).filter((e) => e.to[0] === address);
  assert.equal(emails.length, 1);
  const e = emails[0];
  assert.equal(e.from, "Swish <noreply@swish.vibe-research.net>");
  assert.match(e.subject, /^Your Swish verification code: \d{6}$/);
  const code = e.subject.slice(-6);
  assert.ok(e.text.includes(code) && e.html.includes(code));
  assert.ok(e.text.includes(a.handle), "names the handle that asked");
  // Only fixed copy: the owner-chosen name never reaches the email.
  assert.ok(!JSON.stringify(e).includes("Mail Owner"), "user-written text is not emailed");

  const done = await api("POST", "/api/me/verify-email/confirm", { ...mail, key: a.key, body: { code } });
  assert.equal(done.status, 200);
  assert.equal(done.data.email_verified, true);
});

test("a Resend rejection is a 502 email_send_failed, and the API key never leaks", async () => {
  const a = await register({ name: "Bouncer", email: `${uniq("bounce")}@example.com` }, mail);
  const res = await api("POST", "/api/me/verify-email", { ...mail, key: a.key });
  assert.equal(res.status, 502);
  assert.equal(res.data.code, "email_send_failed");
  assert.ok(!JSON.stringify(res.data).includes("test-resend-"));
});

test("without RESEND_API_KEY (production-like worker), verification is 503 and uses no rate-limit budget", async () => {
  const a = await register({ name: "No Mail", email: `${uniq("nomail")}@example.com` }, { base: PROD_BASE });
  for (let i = 0; i < 5; i++) {
    const res = await api("POST", "/api/me/verify-email", { base: PROD_BASE, key: a.key });
    assert.equal(res.status, 503);
    assert.equal(res.data.code, "verification_unavailable");
  }
});
