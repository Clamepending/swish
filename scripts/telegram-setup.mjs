// Connects the Telegram bot to Swish. Run once by the bot's owner, after the two secrets are set on the server and deployed:
//   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/telegram-setup.mjs
// Turns on inline mode and inline feedback, sets the texts people see, and points Telegram at our webhook. Safe to run again.
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;
const site = process.env.SWISH_ORIGIN ?? "https://swish.vibe-research.net", api = process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org";
if (!/^\d+:[\w-]{30,}$/.test(token ?? "") || !/^[\w-]{24,256}$/.test(secret ?? "")) {
  console.error("Set TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_WEBHOOK_SECRET (24 or more letters and digits, the same as on the server).");
  process.exit(1);
}
const call = async (method, body = {}) => {
  const r = await fetch(`${api}/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!data.ok) { console.error(`${method} failed: ${data.description ?? r.status}`); process.exit(1); } // never print the address: it holds the token
  return data.result;
};
const ready = await fetch(`${site}/telegram/webhook`, { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret, "content-type": "application/json" }, body: "{}" });
if (ready.status !== 200) {
  console.error(ready.status === 404 ? `${site} doesn't have the two secrets yet. Set them and deploy first.` : `${site} has a different TELEGRAM_WEBHOOK_SECRET (${ready.status}).`);
  process.exit(1);
}
const me = await call("getMe");
await call("setMySettings", { supports_inline_queries: true, inline_query_placeholder: "dinner fri 7pm, sat 6pm", inline_feedback_share_denominator: 1, can_join_groups: false });
await call("setMyCommands", { commands: [{ command: "help", description: "How it works" }, { command: "timezone", description: "Where you are" }, { command: "privacy", description: "What's stored" }, { command: "forget", description: "Delete my time zone" }] });
await call("setMyShortDescription", { short_description: "Find a time with friends, right in your chat. Type my name, a plan and a few times." });
await call("setMyDescription", { description: `Find a time with friends without leaving the chat.\n\nIn any chat, type @${me.username} dinner fri 7pm, sat 6pm\n\nEveryone taps the times they can make, and you settle it with a tap.` });
await call("setWebhook", { url: `${site}/telegram/webhook`, secret_token: secret, allowed_updates: ["inline_query", "chosen_inline_result", "callback_query", "message"], drop_pending_updates: true });
const after = await call("getMe");
if (!after.supports_inline_queries) console.log("Inline mode is still off: send /setinline to @BotFather.");
console.log(`@${me.username} is connected. In any Telegram chat, type: @${me.username} dinner fri 7pm, sat 6pm`);
