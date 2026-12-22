// Registers the /swish command with Discord (global, for every server the app is added to).
// Run by whoever owns the Discord app, after creating it in the developer portal:
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node scripts/discord-register.mjs
// Re-running replaces the command definition with src/discord-commands.json. Nothing else is sent.
import { readFileSync } from "node:fs";

const app = process.env.DISCORD_APP_ID;
const token = process.env.DISCORD_BOT_TOKEN;
if (!app || !token) {
  console.error("Set DISCORD_APP_ID and DISCORD_BOT_TOKEN (developer portal: General Information and Bot).");
  process.exit(1);
}
const commands = JSON.parse(readFileSync(new URL("../src/discord-commands.json", import.meta.url), "utf8"));
const res = await fetch(`https://discord.com/api/v10/applications/${app}/commands`, {
  method: "PUT",
  headers: { authorization: `Bot ${token}`, "content-type": "application/json", "user-agent": "DiscordBot (https://swish.vibe-research.net, 1)" },
  body: JSON.stringify(commands),
});
console.log(res.status, res.ok ? "registered: " + commands.map((c) => "/" + c.name).join(", ") : await res.text());
process.exit(res.ok ? 0 : 1);
