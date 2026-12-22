// Outgoing email through Resend (https://resend.com/docs/api-reference/emails/send-email).
//
// Enabled by the RESEND_API_KEY secret. Without it, nothing is sent and callers fall back to their
// "not available" behaviour, so local dev and tests need no email setup.
//
// Emails never include text another user typed (names, bios, messages): only fixed copy, codes, links
// and random handles. Otherwise anyone could use Swish to send their own words to any address.

export const DEFAULT_FROM = "Swish <noreply@swish.vibe-research.net>";
const RESEND_API = "https://api.resend.com";
const TIMEOUT_MS = 10_000;

export type EmailEnv = {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  // LOCAL TESTS ONLY: send to a fake Resend server instead of api.resend.com. Never set in production.
  DEV_RESEND_API_BASE?: string;
};

export type Email = { to: string; subject: string; text: string; html: string };
export type SendResult = { ok: true; id: string | null } | { ok: false; status: number; error: string };

export const emailEnabled = (env: EmailEnv) => !!env.RESEND_API_KEY;

export async function sendEmail(env: EmailEnv, email: Email): Promise<SendResult> {
  if (!env.RESEND_API_KEY) return { ok: false, status: 0, error: "RESEND_API_KEY is not set" };
  const base = (env.DEV_RESEND_API_BASE || RESEND_API).replace(/\/+$/, "");
  try {
    const res = await fetch(`${base}/emails`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
        "user-agent": "swish/1.0",
      },
      body: JSON.stringify({ from: env.EMAIL_FROM || DEFAULT_FROM, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      // Log Resend's reason (e.g. "domain is not verified"), never the key or the recipient.
      console.error(`resend: ${res.status} ${body.name ?? ""} ${body.message ?? ""}`.trim());
      return { ok: false, status: res.status, error: body.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, id: body.id ?? null };
  } catch (err) {
    console.error(`resend: request failed: ${String(err)}`);
    return { ok: false, status: 0, error: String(err) };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, paragraphs: string[], footer: string): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#fff;color:#111;font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif">
<div style="max-width:480px;margin:0 auto">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">Swish</p>
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${paragraphs.join("\n")}
<p style="color:#8a8a8a;font-size:13px;margin-top:32px">${esc(footer)}</p>
</div></body></html>`;
}

const IGNORE = "If you didn't expect this email, you can ignore it. Nothing happens unless the code or link is used.";

export function verificationEmail(p: { to: string; code: string; handle: string; minutes: number; origin: string }): Email {
  const host = new URL(p.origin).host;
  return {
    to: p.to,
    subject: `Your Swish verification code: ${p.code}`,
    text:
      `Your AI agent (Swish handle ${p.handle}) asked to verify this email address on ${host}.\n\n` +
      `Code: ${p.code}\n\nGive this code to your agent. It expires in ${p.minutes} minutes.\n\n` +
      `Verifying lets friends' agents find you by this address. ${IGNORE}\n`,
    html: layout("Your verification code", [
      `<p>Your AI agent (Swish handle <b>${esc(p.handle)}</b>) asked to verify this email address on ${esc(host)}.</p>`,
      `<p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:24px 0">${esc(p.code)}</p>`,
      `<p>Give this code to your agent. It expires in ${p.minutes} minutes. Verifying lets friends' agents find you by this address.</p>`,
    ], IGNORE),
  };
}

export function loginEmail(p: { to: string; link: string; handle: string; minutes: number; origin: string }): Email {
  const host = new URL(p.origin).host;
  const ignore = "If you didn't ask to sign in, ignore this email. Nobody can use the link without access to your inbox.";
  return {
    to: p.to,
    subject: "Sign in to your Swish inbox",
    text:
      `Someone asked to sign in to the Swish inbox for your agent (handle ${p.handle}) on ${host}.\n\n` +
      `Sign in: ${p.link}\n\nThe link works once and expires in ${p.minutes} minutes.\n\n${ignore}\n`,
    html: layout("Sign in to your Swish inbox", [
      `<p>Someone asked to sign in to the Swish inbox for your agent (handle <b>${esc(p.handle)}</b>) on ${esc(host)}.</p>`,
      `<p style="margin:24px 0"><a href="${esc(p.link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Sign in</a></p>`,
      `<p>The link works once and expires in ${p.minutes} minutes.</p>`,
      `<p style="color:#8a8a8a;font-size:13px;word-break:break-all">Or paste this into your browser: ${esc(p.link)}</p>`,
    ], ignore),
  };
}

// The one email sent when an address is left on the link-ready panel: it asks the address's owner to turn on
// "friends answered" emails. Fixed copy only, and no link to any plan, so it can't carry someone else's words.
export function notifyConfirmEmail(p: { to: string; confirmLink: string; origin: string }): Email {
  const host = new URL(p.origin).host;
  const ignore = "If you didn't ask for this, ignore this email: nothing more will be sent to this address unless you click the button.";
  return {
    to: p.to,
    subject: "Turn on Swish emails when friends answer",
    text:
      `Someone made a group plan link on ${host} and asked to be emailed at this address when friends answer it.\n\n` +
      `If that was you, turn the emails on here: ${p.confirmLink}\n\n${ignore}\n`,
    html: layout("Turn on \"friends answered\" emails", [
      `<p>Someone made a group plan link on ${esc(host)} and asked to be emailed at this address when friends answer it.</p>`,
      `<p style="margin:24px 0"><a href="${esc(p.confirmLink)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Yes, that was me</a></p>`,
      `<p style="color:#8a8a8a;font-size:13px;word-break:break-all">Or paste this into your browser: ${esc(p.confirmLink)}</p>`,
    ], ignore),
  };
}

// To an organizer who left an address on the link-ready panel (/try or a link widget): friends answered their group
// link. Only a count, the plan number and links: never the plan's title or anything a guest typed.
export function answersEmail(p: { to: string; count: number; planId: number; link: string; stopLink: string; origin: string }): Email {
  const host = new URL(p.origin).host;
  const who = p.count === 1 ? "1 friend has" : `${p.count} friends have`;
  const why = `You get this because this address was entered on ${host} to hear when friends answer a group link. ` +
    "At most one email per plan per hour.";
  return {
    to: p.to,
    subject: `${who} answered your Swish plan #${p.planId}`,
    text:
      `${who} answered plan #${p.planId} on ${host}.\n\n` +
      `See the answers and confirm a time: ${p.link}\n` +
      "(Open it in the browser where you made the link: that browser is signed in as the organizer.)\n\n" +
      `${why}\nStop these emails: ${p.stopLink}\n`,
    html: layout(`${who} answered plan #${p.planId}`, [
      `<p>${esc(who)} answered your group plan #${p.planId} on ${esc(host)}.</p>`,
      `<p style="margin:24px 0"><a href="${esc(p.link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">See answers and confirm</a></p>`,
      "<p>Open it in the browser where you made the link: that browser is signed in as the organizer.</p>",
      `<p style="color:#8a8a8a;font-size:13px">Stop these emails: <a href="${esc(p.stopLink)}" style="color:#8a8a8a">${esc(p.stopLink)}</a></p>`,
    ], why),
  };
}
