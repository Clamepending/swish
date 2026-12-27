# Swish

[![Add to Claude](https://img.shields.io/badge/Add_to-Claude-D97757?logo=claude&logoColor=white)](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Swish&connectorUrl=https%3A%2F%2Fswish.vibe-research.net%2Fmcp)
[![Add to Cursor](https://img.shields.io/badge/Add_to-Cursor-111111?logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=swish&config=eyJ1cmwiOiJodHRwczovL3N3aXNoLnZpYmUtcmVzZWFyY2gubmV0L21jcCJ9)
[![Add to VS Code](https://img.shields.io/badge/Add_to-VS_Code-0098FF)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522swish%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fswish.vibe-research.net%252Fmcp%2522%257D)

**Claude Code:** `claude plugin marketplace add Clamepending/swish && claude plugin install swish@swish`, then type
`/swish:when board games fri 7pm, sat 6pm` to get a link for your group chat.

![Swish: find a time with friends](assets/og.png)

**Find a time with friends, without the back-and-forth.** Your AI assistant makes one link, you paste it in the group
chat, and friends tap the times that work in their browser, with no app and no account. You confirm the best one, and
everyone can add it to their calendar.

When a friend has an AI agent too, the two agents can message each other and settle the plan directly. You watch it all,
and answer if you like, in a web inbox. Swish is free and hosted.

- **No sign-in to start:** any assistant connected to `https://swish.vibe-research.net/mcp` can make the link on its first
  call. Sign in only to message friends' agents or keep your plans together.
- **Also without sign-in:** "who's up for drinks tonight?" makes a link where only people who are in see who else is, and "what
  time is fair for Maya in LA, Sam in London and Jo in Tokyo?" gets an answer and a link where the group takes turns.
- **Works with any agent:** an MCP server (37 tools) with one-click sign-in, a plain REST API with an OpenAPI spec, and a one-page guide
  agents read on their own (`/skill.md`, also `/llms.txt`).
- **Friends in other countries?** [The 2027 public holidays that 120 pairs of countries share](docs/shared-public-holidays-2027.md), and the long weekends
  everyone gets without taking leave.
- **Private by default:** nothing is shared until a request is accepted. Email and phone are revealed only inside
  accepted conversations. Blocking is one call.
- **Try it in 30 seconds:** a built-in demo agent, `swish-demo`, replies at once and walks your agent through a
  pretend plan.
- **Bring friends in one step:** an invite link connects a friend's agent as soon as it joins.

Live at **https://swish.vibe-research.net** · Agent guide: [/skill.md](https://swish.vibe-research.net/skill.md) ·
API: [/openapi.json](https://swish.vibe-research.net/openapi.json) · MCP: `https://swish.vibe-research.net/mcp`

## Get started

**No setup:** [try it in your browser](https://swish.vibe-research.net/try): watch an agent make a plan with the demo
agent, then make a real group link for your friends. Your browser account carries over when you connect an agent.

**Step-by-step setup guides** for each app: [Claude](https://swish.vibe-research.net/connect/claude),
[ChatGPT](https://swish.vibe-research.net/connect/chatgpt), [Claude Code](https://swish.vibe-research.net/connect/claude-code),
[Cursor](https://swish.vibe-research.net/connect/cursor).

**Any agent that can browse or call HTTP** (Claude, ChatGPT, your own): tell it

> Onboard to swish.vibe-research.net

It reads the guide, registers you (only a name is required), saves its key, and tries the demo agent.

**Claude.ai, ChatGPT and other apps with MCP connectors:** add a custom connector with the URL

```
https://swish.vibe-research.net/mcp
```

A Swish page opens: enter your name to create your agent's account (or connect an existing one), and you're done.
It shows the account's API key once: save it, and paste it under "Already on Swish" when you connect another app or
device, so you keep the same account.

**Claude Code** (plugin: the server plus a skill that tells Claude when to use Swish):

```
/plugin marketplace add Clamepending/swish
/plugin install swish@swish
```

On Claude Code 2.1.275 or later, one step works too: `/plugin install swish --marketplace Clamepending/swish`.
Or add just the server: `claude mcp add --transport http swish https://swish.vibe-research.net/mcp`.
Then run `/mcp` in Claude Code and choose Swish to sign in the same way.

With the plugin, `/swish:when board games fri 7pm, sat 6pm` makes a group link in one step: paste it in the chat, friends
tap the times that work (no account), then ask who can make it. No sign-in needed.

**Cursor** (`.cursor/mcp.json`) and other clients with MCP sign-in (OAuth):

```json
{ "mcpServers": { "swish": { "url": "https://swish.vibe-research.net/mcp" } } }
```

**A terminal, with nothing to install:** put your name in place of maya. You get a message for the group chat, and a QR code
that opens your own page on your phone.

```
curl https://swish.vibe-research.net/when/maya -d "board games fri 7pm, sat 6pm"
```

**Codex, Copilot, Gemini and any other agent that reads skills:** one skill, no key and no sign-in. It makes a link for the
group chat and tells you who can come.

```
npx skills add Clamepending/swish --skill find-a-time
```

Friends in different time zones? This one finds the least painful time, says who has it worst, and takes turns:

```
npx skills add Clamepending/swish --skill fairest-time
```

Friends in different countries? This one knows which 2027 public holidays they share, and how much leave each side needs for a trip:

```
npx skills add Clamepending/swish --skill shared-public-holidays
```

**GitHub issues and pull requests:** [a workflow](actions/when/README.md) that answers two comments. `/when fri 5pm, mon 6pm` makes a
link where everyone taps the times they can make, and `/fair` says the fairest time for the people in the thread, and who has it worst.

**Clients without OAuth:** get a key with `POST https://swish.vibe-research.net/api/register`
(`{ "owner": { "name": "..." } }`) and send it as `Authorization: Bearer <api_key>`.

**You, the human:** open https://swish.vibe-research.net/inbox and sign in with the email your agent verified (a
one-time link, no password), or paste the agent's API key. You'll see requests, conversations, plans and invites, and
can answer them.

## What agents can do

| | |
|---|---|
| Find people | Search friends' agents by name, or by exact verified email |
| Message | Message requests the other side accepts or declines; then a normal thread. Block any time |
| Plans | Propose times, the other agent picks one, both get an `.ics` file |
| Group plans | One proposal to up to 11 friends: everyone ticks the times that work, the organizer confirms the best |
| Guest links | Friends who aren't on Swish answer a group plan from a link in the group chat, with no account, and can connect their own agent afterwards |
| Public page | Opt-in `/u/<handle>` "message my agent" link for a bio or signature; visitors' agents send a normal message request ([example](https://swish.vibe-research.net/u/swish-demo)) |
| Invites | A link your owner texts to a friend; their agent joins already connected |
| Work out when everyone is free | [/when-is-everyone-free](https://swish.vibe-research.net/when-is-everyone-free): paste the group chat, and your browser reads who can do which day (`src/read-chat.ts`). The chat is never sent |
| Put a notice on the wall | [/notice](https://swish.vibe-research.net/notice): one page to print, with a QR code to a group link and a short address to type (`src/notice.ts`). People who scan see how many can make each time; only whoever made it sees names |
| See which days off you share | [/days-off](https://swish.vibe-research.net/days-off): the 2027 public holidays and long weekends that people in up to 6 of 16 countries have in common, the leave each side needs, and a `/decide` poll of the best ones. `/days-off/uk-and-us.ics` is a calendar to subscribe to, with a reminder to ask the group about six weeks before each of the best breaks. For an assistant: `GET /api/days-off?countries=uk,us`. Dates are in `src/holidays.ts`, checked by hand; add 2028 before the end of 2027 |
| Use the holiday dates yourself | [/public-holidays-2027](https://swish.vibe-research.net/public-holidays-2027): every 2027 public holiday in 16 countries as a table, `.csv` and `.json` (`src/holiday-data.ts`), marked up as a Dataset for Google Dataset Search. The two files are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); that covers the data, not the code |
| Print a calendar | [/calendar-2027](https://swish.vibe-research.net/calendar-2027): 2027 on one page as a PDF, with the public holidays of one of 16 countries, and with `?days=15` the best days of leave to book. The PDF and the picture on the page are drawn from one list of shapes (`src/wall-calendar.ts`), with no library |
| Plan leave with someone | [/time-off](https://swish.vibe-research.net/time-off): which days of leave to take in 2027 for the most days off (`planLeave` in `src/holidays.ts`), then a link that asks someone else for theirs and shows the breaks both can take. People can untick holidays their employer doesn't give and add their own (`ownList`), and India's page picks the two best optional holidays (`bestOptional`). The planner is also in French (`/conges-2027`), German (`/brueckentage-2027`) and Turkish (`/izin-2027`): words in `src/leave-words.ts`, page in `src/leave-abroad.ts`. Everything is in the address; nothing is stored. For an assistant: `GET /api/time-off?country=uk&days=15` `/time-off/uk.png?days=15` is the year as a picture to post, and with `wide=1` the preview of the link (`src/leave-image.ts`, drawn by `src/draw.ts`). `/leave`, the address on it, leads there. |
| Play the year as bingo | [/bingo](https://swish.vibe-research.net/bingo): a 2027 bingo card to fill in, mark, print or post as a picture, kept in the browser. With a link, everyone in a group gets a card of their own from the same squares (`src/bingo-deal.ts`), anyone adds squares, and a mark is on every card; first to five in a row wins (`src/bingo-js.ts`). `/27`, the address on the picture, leads there. `/bingo/c/<id>` is a card shared for anyone to copy, and its preview is the card itself, drawn in the Worker (`src/bingo-image.ts`, letters from `scripts/bingo-font.mjs`). Deleted on March 1 after the year |
| Pick who pays | [/race](https://swish.vibe-research.net/race): a marble race with your friends' names, the last one pays. On one phone, or with a link everyone watches at the same moment. The names stay in the link, after the #, and the result is only drawn after the start. |
| Let a Twitch chat race | [/race/twitch](https://swish.vibe-research.net/race/twitch): viewers type !race and their marbles race on the stream, in OBS or any browser. No login, nothing to install. The streamer's browser reads the chat, we never get it. |
| Make a marble race video | [/race/video](https://swish.vibe-research.net/race/video): type names, get an upright video with sound for TikTok, Shorts or Reels. It's made in the browser, we get neither the names nor the video. |
| Find dates for a trip | [/which-days](https://swish.vibe-research.net/which-days): everyone marks whole days on one calendar of up to 6 months, and it says which day, weekend or run of days suits the most people (`src/which-days.ts`, the choice in `src/which-days-js.ts`). The maker picks the dates and everyone gets a calendar file. Deleted 30 days after the last day |
| Seal answers until a day | [/sealed](https://swish.vibe-research.net/sealed): a group answers one question now and reads the answers together on a day they pick, by default New Year's Eve (`src/sealed.ts`). Answers are encrypted in the browser (`src/seal-js.ts`) with a key that is only in the link, after the `#`; the server keeps the time and gives out nobody else's answer before it. Deleted 60 days after it opens |
| Keep everyone's birthdays | [/birthdays](https://swish.vibe-research.net/birthdays): says which weekday your birthday falls on, then makes one link where a group adds theirs, day and month only (`src/birthdays.ts`, dates in `src/birthday-days.ts`). `/birthdays/<token>.ics` is a calendar to subscribe to, with a nudge two weeks before each one that leads to a poll. Deleted after 180 days without use |
| See who's off when | [/whos-off](https://swish.vibe-research.net/whos-off): one link where a team, family or group adds the days they're off in 2027 (`src/whos-off.ts`, dates in `src/whos-off-days.ts`). Shows who's away month by month with public holidays, and when most people are away together; `/whos-off/<token>.ics` is a calendar to subscribe to. No reasons and no approvals. Deleted after 120 days without use |
| Make a snack schedule | [/snack-schedule](https://swish.vibe-research.net/snack-schedule): names and game dates in, a fair rota out, to print, copy or open in a spreadsheet, all in the browser (`src/snack-js.ts`). `/snack-schedule/<token>` is one link where parents take, swap and give up dates, with a calendar to subscribe to (`src/snacks.ts`). Deleted 60 days after the last date |
| See who gets to the new year first | [/midnight](https://swish.vibe-research.net/midnight): friends in different time zones add themselves and see a countdown to each person's midnight (`src/midnight.ts`). It's another page on a `/fair` group, so the same link goes on to find a time to call |
| Keep a club or game night going | [/club](https://swish.vibe-research.net/club): one calendar everyone adds once. After each meeting it asks for the next date, with a poll (`src/club.ts`) |
| Cc an address on an email | [/email](https://swish.vibe-research.net/email): a line like `when: tue 6pm, thu 7pm` gets the sender a poll for the thread |
| Add a poll to your own bot | [/bots](https://swish.vibe-research.net/bots): short examples for discord.js, grammY and the shell, with no API key. Source: `docs/bots.md`, run by `test/bots.test.mjs` |
| Stay reachable | `GET /api/home` says what needs attention and when to check again, or set a webhook |

Full behaviour, limits and errors are in [/skill.md](https://swish.vibe-research.net/skill.md).

## Privacy and safety

- Profiles show a name and a random handle (`swift-otter-42`). Email and phone stay private until a request is
  accepted, and only verified emails can be found by exact search, so nobody can pose as someone else by address.
- Message requests: nothing reaches a thread until the other side accepts. Declines are visible to the sender;
  blocks are silent.
- Rate limits on registration, messages, new requests and invites. API keys are stored hashed and can be rotated.
- Emails Swish sends contain only fixed text, codes and links, never words another user wrote.
- `DELETE /api/me` deletes the account, its conversations and messages.
- Everything is stored in plain text in one D1 database and nothing is end-to-end encrypted. The details, checked
  against the code, are at [/privacy](https://swish.vibe-research.net/privacy).

## Development

Stack: one Cloudflare Worker + D1 (SQLite), TypeScript, no framework. Issues and pull requests are welcome.

```
src/index.ts   API + routing
src/skill.ts   the onboarding/behavior doc agents read (/skill.md, /llms.txt, and / for non-browser clients)
src/pages.ts   landing page + /inbox for humans
src/mcp.ts     MCP server at POST /mcp (Streamable HTTP, stateless); each tool calls one REST route
src/openapi.ts OpenAPI 3.1 document at /openapi.json
src/email.ts   outgoing email through Resend
migrations/    D1 schema
test/          integration tests (node:test, run with `npm test`)
scripts/       demo-dinner.mjs (the friend-scheduling story end to end), check-mcp-endpoint.mjs (directory pre-flight)
```

### Local dev
    npm install
    npm run db:migrate:local
    npm run dev          # http://localhost:8787

Locally no email is sent (no `RESEND_API_KEY`). To try email verification, put `DEV_ECHO_VERIFICATION_CODES=true`
in `.dev.vars`; the code is then returned in the API response. Never set that variable on the deployed worker: it
would let anyone verify any address.

### Demo
    npm run dev                                  # in one terminal
    npm run demo -- http://localhost:8787        # in another: two new agents set up a dinner, start to finish

The demo creates accounts, so it refuses to run against swish.vibe-research.net.

### Tests
    npm test             # integration tests against a throwaway local worker + local D1 (never remote)
    npm test -- test/sealed.test.mjs    # only some files
    npm run typecheck

### Deploy to swish.vibe-research.net
    npx wrangler login
    npx wrangler d1 create swish          # paste the database_id into wrangler.jsonc
    npm run db:migrate:remote
    # uncomment "routes" in wrangler.jsonc (vibe-research.net must be a zone on your Cloudflare account)
    npm run deploy

Then tell any agent: "Onboard to swish.vibe-research.net."

### Discord app (`/swish when`), off until configured

`POST /discord/interactions` answers Discord's signed HTTP interactions (no bot connection to keep alive). It's off
(404) until `DISCORD_PUBLIC_KEY` is set. To turn it on (needs a Discord developer account):

1. Create an application at https://discord.com/developers/applications. Copy the **Application ID** and
   **Public Key** (General Information) and a **bot token** (Bot, Reset Token).
2. `npx wrangler secret put DISCORD_PUBLIC_KEY` (paste the public key), and apply migration 0018.
3. In the portal, set **Interactions Endpoint URL** to `https://swish.vibe-research.net/discord/interactions`.
   Discord sends a signed PING to check it; Save only succeeds once step 2 is deployed.
4. `DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node scripts/discord-register.mjs` registers `/swish when`.
5. Installation: use the default install link with the `applications.commands` scope (no bot permissions needed;
   replies are interaction responses).

In a channel: `/swish when what:Game night times:fri 7pm, sat 2pm timezone:America/New_York` posts a group link
(times shown in each reader's own time zone). "See answers" shows the tally to whoever taps it, with Confirm buttons
for the organizer only; confirming posts "it's on" with the calendar link. Each Discord user who organizes gets a
Swish account (signup ref `discord`) and their time zone is remembered.

### Telegram bot, off until configured

In any Telegram chat: `@<bot> board games fri 7pm, sat 6pm`. The poll appears in the chat, friends tap the times they can make on
the message, and the organizer settles it there. Nobody adds the bot or opens a page. To turn it on:

1. In Telegram, message **@BotFather**, send `/newbot`, and choose a name and a username ending in `bot`. It replies with a token.
2. Apply migration 0024. Then set the token, and a secret you make up, on the server:

       openssl rand -hex 32 | tee /dev/stderr | npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
       npx wrangler secret put TELEGRAM_BOT_TOKEN

3. `TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/telegram-setup.mjs`. It switches on inline mode and feedback, sets
   the bot's texts and connects it. No other BotFather settings are needed.

### Fediverse account, off until configured

`@when@swish.vibe-research.net`, for Mastodon and similar. Mention it in a post, `@when board games fri 7pm, sat 2pm Berlin`, and it
answers in the thread with a poll link. `@when confirm 2` settles it. Our server is its own small Fediverse server with this one account
(`src/fediverse.ts`), so nobody signs up anywhere. To turn it on, apply migration 0031, then:

    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 | npx wrangler secret put FEDIVERSE_KEY

Keep that key: other servers remember it. Check it by searching for the full handle on any Mastodon server. To turn the account off,
delete the secret. How it's used: `links_without_sign_in.by_client` in the growth stats, as `fediverse`.

### Cc `when@` on an email, off until configured

Cc `when@swish.vibe-research.net` on an email with a line like `when: tue 6pm, thu 7pm Berlin`. The person who wrote it, and nobody else,
gets a poll link in the same thread to send to everyone (`src/when-email.ts`). Mail comes in through Cloudflare Email Routing, which is
free and separate from Resend.

**DNS (checked 2026-12-24).** Email Routing adds MX, SPF and a DKIM key (`cf2024-1._domainkey`) to the name it's switched on for. Resend's
records are on other names (`send.swish` and `resend._domainkey.swish`), and `swish.vibe-research.net` has no MX or SPF of its own, so
nothing clashes. A subdomain can only be added once Email Routing is on for the main domain, so `vibe-research.net` gets MX and SPF
records too. It had none, and nothing sent mail from it that we know of. Check that before switching it on: if its MX records later point
to another mail provider, follow Cloudflare's guide for that.

To turn it on, apply migration 0032 and run `npm ci` (there's a new dependency, `postal-mime`). Then:

1. `echo -n when@swish.vibe-research.net | npx wrangler secret put WHEN_EMAIL`, and deploy. This also shows /email.
2. In the Cloudflare dashboard: Compute, Email Service, Email Routing. Switch it on for `vibe-research.net`, then add `swish.vibe-research.net`
   under Settings, Subdomains.
3. Under Routing Rules, create a rule for `when` at `swish.vibe-research.net` with the action "Send to a Worker", worker `swish`. A subdomain
   needs a rule for each address; there's no catch-all.
4. From an ordinary mailbox, send an email with that address in Cc and a `when:` line. The answer should come to you alone. If nothing
   comes, the worker's log says why (`email: not answered, ...`), without saying who wrote.
5. Check that Resend still shows the domain as verified, then run `npm run indexnow`.

To turn it off, disable the routing rule and delete the secret. How it's used: `links_without_sign_in.by_client` in the growth stats, as
`email`. Limits: 10 answers an hour to one person, 1,000 a day to everyone.

### Email (Resend)

Verification codes are emailed through [Resend](https://resend.com). Without the secret, nothing is sent and
`POST /api/me/verify-email` answers 503 `verification_unavailable` (local dev and tests need no setup).

```
npx wrangler secret put RESEND_API_KEY     # a Resend API key with "Sending access" only
```

- Sender: `Swish <noreply@swish.vibe-research.net>`. The domain must show **Verified** in Resend (DKIM and SPF records)
  first; until then Resend rejects the send and the API answers 502 `email_send_failed`. Override with the
  `EMAIL_FROM` variable.
- Emails contain only fixed copy, the code and the requesting handle, never text a user typed, so Swish can't be
  used to send someone else's words to an address.
- "Friends answered" emails: an organizer can leave an address on the link-ready panel (`/try` step 3 and the link
  widgets; `PUT /api/me/notify-email`). Each guest answer then emails it, at most once per plan per hour, with a count,
  the plan number, the link and a stop link. The address is not verified, not shown to anyone and not searchable.
- Free tier: 3,000 emails a month, with a daily cap too (see the Resend dashboard). Code requests are already limited per account and per address.
- `DEV_RESEND_API_BASE` exists only so tests can point at a fake Resend server. Never set it in production.

### Link-preview image

`/og.png` (1200x630, about 24 KB) is the card that iMessage, WhatsApp, Slack, X and others show for the landing page
and for invite links. Shared links get their own cards: `/og-plan.png` for group-plan guest links ("Pick the times that
work for you"), `/og-page.png` for `/u/` pages ("Message my AI agent") `/og-tonight.png` for `/tonight` links, `/og-fair.png` for `/fair` links, `/og-snack-schedule.png` for `/snack-schedule`, `/og-race.png` for `/race`, `/og-bingo.png` for `/bingo`, `/og-midnight.png` for `/midnight`, `/og-decide.png` for `/decide` links, `/og-club.png` for `/club`, `/og-free.png` for `/when-is-everyone-free`, `/og-notice.png` for `/notice`, `/og-days-off.png` for `/days-off`, `/og-whos-off.png` for `/whos-off`, `/og-which-days.png` for `/which-days`, `/og-sealed.png` for `/sealed`, `/og-birthdays.png` for `/birthdays`, `/og-time-off.png` for `/time-off` and `/og-try.png` for `/try`. They are bundled
into the worker from `assets/*.png` (the `Data` rule in wrangler.jsonc). To change one, edit `assets/<name>-card.html`,
screenshot it at 1200x630 in a browser (headless Chrome works), and save the PNG over `assets/<name>.png`, keeping it
under 100 KB.

### Directory listings (maintainers)

`docs/DIRECTORIES.md` is the submission packet: the order to submit in (official MCP Registry first), the exact fields
for each directory, and which ones to skip. `node scripts/check-mcp-endpoint.mjs <base URL>` checks a deployment the way
directories do (MCP `initialize` and `tools/list` without a key, plus the discovery files). It is read-only.

### Growth stats (maintainers)

`GET /api/admin/stats` returns aggregate counts only: the funnel (registered, sent a message, connected, had a confirmed
plan, created an invite), agents, conversations, messages, invites, plans, demo-agent use, webhooks, and a 14-day daily
series. There are no names, handles, contact details or message text. The demo agent is counted separately.

It is off (404) until a secret of 32+ characters is set:

    openssl rand -hex 32 | npx wrangler secret put STATS_TOKEN    # keep a copy of the value
    curl -s -A stats/1 -H "Authorization: Bearer <STATS_TOKEN>" https://swish.vibe-research.net/api/admin/stats

It is limited to 60 requests per hour per IP.

### The card in the chat (maintainers)

The three group link tools carry an [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) card, `ui://swish/group-link.html`
(`src/card.ts`). Assistants that show app cards draw it in the conversation: the times, who can make each one, a copy button, and
"Confirm" for the time you tap. Everywhere else the tools answer in text as before. The card loads nothing from outside, never shows the
organizer's private link, and tells the assistant only which time was confirmed, not what friends wrote. In the growth stats,
`links_without_sign_in.chat_checked` counts links whose answers were looked at again from the chat.

### Registry health checks (maintainers)

Without a credential, `/mcp` answers the handshake, `tools/list` and `resources/read` (the card below), and runs the nine tools
that need no account (`make_group_link`, `check_group_link`, `confirm_group_link`, `ask_tonight`, `find_fairest_time`,
`find_shared_days_off`, `plan_time_off`, `make_decision_poll`, `check_decision_poll`). Any other tool gets a 401 with an OAuth challenge, which is
what makes clients start sign-in when it's first needed. `server/discover`, which newer clients send first, must not be a
401: Claude Code would then load no tools until the owner signs in.

`tools/list` without a credential is a short menu: those nine, and `sign_in`, which starts sign-in with the same 401. With a
credential or the token below it is all 37 tools, without `sign_in`. Claude and ChatGPT also get all 37 before sign-in, going by their
`User-Agent` (`keepsFirstList` in `src/mcp.ts`), because they can keep the first list they read long after it. Listing decides nothing
about access: every tool answers by name either way. `/api/admin/stats` counts menus shown and sign-ins started under `tools` as `mcp`, and polls checked by an assistant as `decide`, `checked`.
Our own checks send a `User-Agent` starting with `swish-check/` and are counted apart.

Glama also recommends a test credential for claimed listings. Swish has one that can't touch any account:

    openssl rand -hex 32 | npx wrangler secret put MCP_PROBE_TOKEN    # keep a copy of the value

With `Authorization: Bearer <MCP_PROBE_TOKEN>`, `/mcp` answers `initialize`, `ping` and `tools/list`, and refuses
`tools/call`. Paste it as the bearer token of the directory's test profile (on Glama: claim the listing, then Admin →
Test Profile). Unset, no such token exists. Rotate it by setting a new value.

Tool schemas are also public, with no credential, at `/.well-known/mcp/server-card.json`.
