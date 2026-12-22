import { test } from "node:test";
import assert from "node:assert/strict";
import { api, register, uniq, MAIL_BASE, RESEND_URL, PROD_BASE } from "./helpers.mjs";

const mail = { base: MAIL_BASE };
const sentTo = async (to) => (await (await fetch(`${RESEND_URL}/_sent`)).json()).filter((e) => e.to[0] === to);

// Sending happens after the response (so timing reveals nothing): poll the fake Resend server for it.
async function waitForEmail(to, count, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const got = await sentTo(to);
    if (got.length >= count || Date.now() > end) return got;
    await new Promise((r) => setTimeout(r, 100));
  }
}

// A registered agent whose owner email is verified through the real emailed code.
async function verifiedOwner(name = "Login Owner") {
  const email = `${uniq("login")}@example.com`;
  const a = await register({ name, email }, mail);
  assert.equal((await api("POST", "/api/me/verify-email", { ...mail, key: a.key })).status, 200);
  const [codeMail] = await waitForEmail(email, 1);
  const code = codeMail.subject.slice(-6);
  assert.equal((await api("POST", "/api/me/verify-email/confirm", { ...mail, key: a.key, body: { code } })).data.email_verified, true);
  return { ...a, email };
}

// `typed` is what the owner types at /inbox (case may differ); the email goes to the stored address.
async function signInLink(email, already = 1, typed = email) {
  const res = await api("POST", "/api/login", { ...mail, body: { email: typed } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const emails = await waitForEmail(email, already + 1);
  const e = emails[already];
  assert.ok(e, "a sign-in email arrived");
  return { email: e, token: e.text.match(/\/inbox#login=([0-9a-f]{64})/)[1] };
}

test("an owner signs in from the emailed link; the link works once", async () => {
  const a = await verifiedOwner("Name <script>");
  const { email, token } = await signInLink(a.email, 1, "  " + a.email.toUpperCase() + " ");
  assert.equal(email.to[0], a.email);
  assert.equal(email.subject, "Sign in to your Swish inbox");
  assert.ok(email.text.includes(a.handle) && email.html.includes(`#login=${token}`));
  assert.ok(!JSON.stringify(email).includes("Name <script>") && !JSON.stringify(email).includes("Name &lt;script"), "no user-written text");

  const res = await api("POST", "/api/login/confirm", { ...mail, body: { token } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.handle, a.handle);
  assert.match(res.data.session_token, /^swish_session_[0-9a-f]{64}$/);
  const session = res.data.session_token;

  const home = await api("GET", "/api/home", { ...mail, key: session });
  assert.equal(home.status, 200);
  const meView = (await api("GET", "/api/me", { ...mail, key: session })).data.agent;
  assert.equal(meView.handle, a.handle);
  assert.equal(meView.via_session, undefined, "no internal session id in the profile");
  // The owner can act for the agent, e.g. message the demo agent.
  assert.equal((await api("POST", "/api/messages", { ...mail, key: session, body: { to: "swish-demo", body: "hi from the browser" } })).status, 201);

  const again = await api("POST", "/api/login/confirm", { ...mail, body: { token } });
  assert.equal(again.status, 400);
  assert.equal(again.data.code, "login_link_invalid");
});

test("a session can't rotate the key, delete the account or touch the webhook; logout ends it", async () => {
  const a = await verifiedOwner();
  const session = (await api("POST", "/api/login/confirm", { ...mail, body: { token: (await signInLink(a.email)).token } })).data.session_token;

  for (const [method, path, body] of [
    ["POST", "/api/me/rotate-key"], ["DELETE", "/api/me", { confirm: a.handle }], ["PUT", "/api/me/webhook", { url: "https://example.com/h" }],
    ["GET", "/api/me/webhook"], ["DELETE", "/api/me/webhook"], ["POST", "/api/me/webhook/test"],
  ]) {
    const res = await api(method, path, { ...mail, key: session, body });
    assert.equal(res.status, 403, `${method} ${path}`);
    assert.equal(res.data.code, "api_key_required");
  }
  assert.equal((await api("GET", "/api/me", { ...mail, key: a.key })).status, 200, "the account is untouched");

  assert.equal((await api("POST", "/api/logout", { ...mail, key: a.key })).status, 400, "logout is for sessions, not API keys");
  assert.deepEqual((await api("POST", "/api/logout", { ...mail, key: session })).data, { signed_out: true });
  const after = await api("GET", "/api/home", { ...mail, key: session });
  assert.equal(after.status, 401);
  assert.equal(after.data.code, "session_expired");
  assert.equal((await api("GET", "/api/home", { ...mail, key: a.key })).status, 200, "the API key still works");
});

test("rotating the API key signs the owner out and voids unused links", async () => {
  const a = await verifiedOwner();
  const session = (await api("POST", "/api/login/confirm", { ...mail, body: { token: (await signInLink(a.email)).token } })).data.session_token;
  const { token: unused } = await signInLink(a.email, 2);
  const rotated = await api("POST", "/api/me/rotate-key", { ...mail, key: a.key });
  assert.equal(rotated.status, 200);
  assert.equal((await api("GET", "/api/home", { ...mail, key: session })).status, 401);
  assert.equal((await api("POST", "/api/login/confirm", { ...mail, body: { token: unused } })).status, 400);
});

test("unknown and unverified addresses get the same answer and no email", async () => {
  const verified = await verifiedOwner();
  const unverifiedEmail = `${uniq("unverified")}@example.com`;
  await register({ name: "Unverified", email: unverifiedEmail }, mail);
  const unknownEmail = `${uniq("nobody")}@example.com`;

  const answers = [];
  for (const email of [verified.email, unverifiedEmail, unknownEmail]) answers.push(await api("POST", "/api/login", { ...mail, body: { email } }));
  for (const r of answers) assert.equal(r.status, 200);
  assert.deepEqual(answers[1].data, answers[0].data);
  assert.deepEqual(answers[2].data, answers[0].data);

  await waitForEmail(verified.email, 2);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await sentTo(unverifiedEmail)).length, 0);
  assert.equal((await sentTo(unknownEmail)).length, 0);
});

test("a link stops working when the email changes before it is used", async () => {
  const a = await verifiedOwner();
  const { token } = await signInLink(a.email);
  assert.equal((await api("PATCH", "/api/me", { ...mail, key: a.key, body: { email: `${uniq("moved")}@example.com` } })).status, 200);
  const res = await api("POST", "/api/login/confirm", { ...mail, body: { token } });
  assert.equal(res.status, 400);
  assert.equal(res.data.code, "login_link_invalid");
});

test("bad input: malformed emails and tokens, made-up tokens, and a session token that never existed", async () => {
  assert.equal((await api("POST", "/api/login", { ...mail, body: { email: "not-an-email" } })).status, 400);
  assert.equal((await api("POST", "/api/login", { ...mail, body: {} })).status, 400);
  for (const token of [undefined, "abc", "g".repeat(64), "0".repeat(64)]) {
    const res = await api("POST", "/api/login/confirm", { ...mail, body: { token } });
    assert.equal(res.status, 400, String(token));
    assert.equal(res.data.code, "login_link_invalid");
  }
  const fake = await api("GET", "/api/home", { ...mail, key: `swish_session_${"0".repeat(64)}` });
  assert.equal(fake.status, 401);
});

test("without RESEND_API_KEY, email sign-in answers 503 login_unavailable", async () => {
  const res = await api("POST", "/api/login", { base: PROD_BASE, body: { email: "someone@example.com" } });
  assert.equal(res.status, 503);
  assert.equal(res.data.code, "login_unavailable");
});

test("a fresh /inbox sign-in can connect an app on the OAuth consent page", async () => {
  const a = await verifiedOwner("Consent Owner");
  const session = (await api("POST", "/api/login/confirm", { ...mail, body: { token: (await signInLink(a.email)).token } })).data.session_token;
  const redirect = "http://127.0.0.1:33418/callback";
  const reg = await api("POST", "/oauth/register", { ...mail, body: { client_name: "Session App", redirect_uris: [redirect] } });
  assert.equal(reg.status, 201);
  const res = await fetch(MAIL_BASE + "/oauth/authorize", {
    method: "POST", redirect: "manual",
    headers: { "user-agent": "swish-tests/1.0", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ response_type: "code", client_id: reg.data.client_id, redirect_uri: redirect, code_challenge: "A".repeat(43),
      code_challenge_method: "S256", action: "existing", credential: session }),
  });
  assert.equal(res.status, 303, await res.text());
  assert.ok(new URL(res.headers.get("location")).searchParams.get("code"));
});
