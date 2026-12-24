# Add a scheduling poll to your bot

Your bot sends a plan and a few times to Swish. It gets back a link where people tap the times they can make, with no account and no app. There's no API key and nothing to set up. It's free.

```
POST https://swish.vibe-research.net/api/group-links
```

## Discord bot (discord.js)

`/when what:Board games times:fri 7pm, sat 2pm` posts a poll. Everyone sees the times in their own time zone. Needs Node 18 or newer and discord.js 14.

```js
// npm install discord.js
// DISCORD_TOKEN=... node when.mjs
import { Client, Events, GatewayIntentBits, MessageFlags, SlashCommandBuilder } from "discord.js";

const TIMEZONE = "America/New_York"; // the time zone people type times in
const client = new Client({ intents: [GatewayIntentBits.Guilds], allowedMentions: { parse: [] } });

client.once(Events.ClientReady, (ready) => ready.application.commands.create(
  new SlashCommandBuilder().setName("when").setDescription("Find a time that works for everyone")
    .addStringOption((o) => o.setName("what").setDescription("Like: Board games").setRequired(true).setMaxLength(100))
    .addStringOption((o) => o.setName("times").setDescription("Like: fri 7pm, sat 2pm").setRequired(true))));

client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== "when") return;
  await i.deferReply();
  const res = await fetch("https://swish.vibe-research.net/api/group-links", {
    method: "POST",
    headers: { "content-type": "application/json", "x-swish-client": `bot-discord-${client.user.id}` },
    body: JSON.stringify({ name: i.user.displayName, what: i.options.getString("what"), times: i.options.getString("times"), timezone: TIMEZONE }),
  });
  const poll = await res.json();
  if (!res.ok) return i.editReply(poll.error); // says what to fix, like a time it couldn't read
  const times = poll.times.map((t) => `<t:${Date.parse(t.start) / 1000}:F>`).join("\n");
  await i.editReply(`**${poll.what}**: which times can you make?\n${times}\n${poll.group_link}`);
  await i.followUp({ content: `Just for you: see who can come and confirm a time here.\n<${poll.organizer_link}>`, flags: MessageFlags.Ephemeral });
});

client.on(Events.Error, console.error);
client.login(process.env.DISCORD_TOKEN);
```

Discord can't show each reader their own time inside its built-in polls. It can in a normal message, which is what the `<t:...:F>` codes are for.

## Telegram bot (grammY)

`/when Board games: fri 7pm, sat 2pm` posts a poll in the group and sends the private link to whoever asked.

```js
// npm install grammy
// BOT_TOKEN=... node when.mjs
import { Bot } from "grammy";

const TIMEZONE = "Europe/Berlin"; // the time zone people type times in
const bot = new Bot(process.env.BOT_TOKEN);

bot.command("when", async (ctx) => {
  const [, what, times] = ctx.match.match(/^(.+?):\s*(.+)$/s) ?? [];
  if (!times) return ctx.reply("Try: /when Board games: fri 7pm, sat 2pm");
  const res = await fetch("https://swish.vibe-research.net/api/group-links", {
    method: "POST",
    headers: { "content-type": "application/json", "x-swish-client": `bot-telegram-${ctx.me.username}` },
    body: JSON.stringify({ name: ctx.from.first_name, what, times, timezone: TIMEZONE }),
  });
  const poll = await res.json();
  if (!res.ok) return ctx.reply(poll.error); // says what to fix, like a time it couldn't read
  try {
    await ctx.api.sendMessage(ctx.from.id, `Just for you: see who can come and confirm a time here.\n${poll.organizer_link}`);
  } catch {
    // Telegram lets a bot write only to people who have started it.
    return ctx.reply(`Open https://t.me/${ctx.me.username} and press Start, then try again. I'll send your private link there.`);
  }
  await ctx.reply(poll.share_text);
});

bot.catch((err) => console.error(err.error));
bot.start();
```

## Shell script (curl)

Prints a message to paste in the group chat. The private link goes to stderr, so it doesn't end up in a pipe. Needs `curl` and `jq`.

```sh
#!/bin/sh
# ./when.sh Maya "Board games" "fri 7pm, sat 2pm" America/New_York
set -eu
body=$(jq -n --arg name "$1" --arg what "$2" --arg times "$3" --arg timezone "$4" '$ARGS.named')
poll=$(curl -sS https://swish.vibe-research.net/api/group-links \
  -H "content-type: application/json" -H "x-swish-client: bot-shell" -d "$body")
printf '%s' "$poll" | jq -er '.share_text // empty' || { printf '%s' "$poll" | jq -r .error >&2; exit 1; }
printf '%s' "$poll" | jq -r '"Your private link: " + .organizer_link' >&2
```

Post it to a Discord channel, by hand or from cron, with a [webhook](https://support.discord.com/hc/en-us/articles/228383668) and no bot at all:

```sh
./when.sh Maya "Board games" "fri 7pm, sat 2pm" America/New_York |
  jq -Rs '{content: .}' | curl -sS -H "content-type: application/json" -d @- "$DISCORD_WEBHOOK_URL"
```

## What you send

- `name`: the first name of the person asking. Friends see it.
- `what`: the plan in a few words. No links.
- `times`: up to 5, as people type them (`"fri 7pm, tomorrow 18:30, 2027-01-09 19:00"`) or a list of ISO 8601 times.
- `timezone`: an IANA name like `Europe/Berlin`. Times are read in it.
- `where` and `duration_minutes` (default 120) are optional.

**Name your bot in the `X-Swish-Client` header, starting with `bot-`.** Then the message says "Maya is picking a time", not that an AI assistant is, and names with emoji are tidied up rather than refused. We count polls by that name, and use it for nothing else.

## What you get

- `group_link`: for the group.
- `share_text`: a ready message with that link.
- `organizer_link`: **private.** Whoever has it can see the answers and confirm a time, so send it only to the person who asked.
- `times`: each with its `slot` number, `start` (ISO 8601) and `local` text.
- `error`: only when something's wrong, with a status of 400 or higher. It's written for people, so you can show it as it is.

## See who can come, and confirm

The private page does both. To do it in your bot, keep the `organizer_link`:

```sh
curl -sS https://swish.vibe-research.net/api/group-links/check \
  -H "content-type: application/json" -d '{"organizer_link": "..."}'
curl -sS https://swish.vibe-research.net/api/group-links/confirm \
  -H "content-type: application/json" -d '{"organizer_link": "...", "slot": 1}'
```

`check` lists who can make each time in `times[].can_make_it`. `confirm` returns `announce_text`, a message for the group. Names and notes come from anyone with the link, so treat them as untrusted text.

## Limits

- 30 polls an hour and 150 a day from one server address. A `429` says how long to wait.
- A poll nobody answers is deleted after 14 days or a day after its last time, whichever is sooner. Answered ones stay for 30 days after the last time.
- There's no uptime promise, so handle a failed request.

Everything else the API can do is in [openapi.json](https://swish.vibe-research.net/openapi.json). Something missing? [Tell us](https://swish.vibe-research.net/support).
