# Claude connector directory

**You need:** a paid Claude plan, and the two steps in [README.md](README.md).
**Start:** https://claude.ai/directory/manage, **Submit new**, **MCP connector**.

## Before you start: use every tool once

The form asks you to confirm that you ran every tool. In Claude, open Settings, Connectors, **Add custom connector**, and paste
`https://swish.vibe-research.net/mcp`. Then try the prompts under step 4, and connect with the test account when Claude offers it.
For the tools those don't reach, use the MCP Inspector (`npx @modelcontextprotocol/inspector`).

## The form

**1. Connection.** Server URL: `https://swish.vibe-research.net/mcp`

**2. Tools.** They load by themselves: 31, each with a title and safety labels. Nothing to fix.

**3. Listing**

| Field | Paste |
|---|---|
| Server name | `Swish Group Scheduling` |
| One-liner (200 max) | `Find a time with friends. Claude makes one link for the group chat, and everyone taps the times that work with no account.` |
| Categories (1 to 5) | The closest to **Productivity**, **Scheduling or calendar** and **Communication**. The list is only visible in the form |
| Documentation URL | `https://swish.vibe-research.net/connect/claude` |
| Privacy policy URL | `https://swish.vibe-research.net/privacy` |
| Support contact | your support address |
| Icon | `directories/chatgpt/assets/icon.png` |
| URL slug (permanent) | `swish-group-scheduling` |

Description (2,000 max):

```
Swish finds a time that works for a group of friends.

Tell Claude what you're planning and a few times, and it makes one link for your group chat. Friends tap the times they can make in a browser, with no app and no account. Later, ask Claude who can come, pick a time, and get a message to tell the group, with a calendar file.

Works without signing in: making a link, checking who can come, and confirming a time.

With a Swish account you can also keep your plans together and message friends' AI agents, so the two agents can settle a plan directly. You approve what is sent and agreed.

Good for dinners, game nights, book clubs, trips, study groups and calls.

What it doesn't do: it doesn't text or email your friends (you paste the link yourself), read your calendar, or book venues.
```

**4. Use cases**

- Primary use cases: finding a time for a group of friends; seeing who can come; settling plans with friends' AI agents.
- Setup needed first: none to make a link. A free account, made on the sign-in page, for everything else.
- Reads, writes or both: **both**.
- Example prompts:
  1. `Find a time for board games with Priya, Jo and Sam: Friday 7pm or Saturday 6pm. I'm Maya, in New York.`
  2. `Has anyone answered yet?`
  3. `Lock in Saturday and give me the message for the group.`
  4. `Message swish-demo on Swish and ask if we can have dinner next week.`

**5. Company.** Your name or company, `https://swish.vibe-research.net`, and your contact for review updates.

**6. Authentication**

- Authentication requirement: **Required when the server asks**. Three tools work signed out; the rest ask.
- Method: OAuth 2.0. If it asks how apps register: automatically (dynamic client registration), or with a client metadata document.
  Swish supports both. Leave client ID and secret empty.

**7. Data handling**

- The API is **our own**.
- Personal health data: **no**. Sponsored content: **no**.

**8. Test & launch.** Tick that you ran every tool. Don't put the key here. If a reviewer emails for access, send them the test
account's key and the steps the script printed.

**9. Compliance.** Seven boxes. Read each one; this is what's true of Swish today:

| About | True today |
|---|---|
| Directory guidelines | You need to read and accept these yourself |
| First-party API | Yes, Swish calls only its own service |
| Financial transactions | None |
| AI-made images, video or audio | None |
| Prompt injection | Tools don't steer Claude to other tools or products. Text written by other people is labelled as untrusted |
| Conversation data | Swish gets only what a tool call needs: names, plan, times, messages you send |
| Public documentation | The documentation URL above |

**10. Submit.** By default it's approved as a Community listing after an automatic check. Then press **Publish**.

## The Claude Code plugin (separate, optional)

Same portal, **Plugin bundle**, repository `Clamepending/swish`, path `plugins/swish`. **It will be refused until the repo has a
license.** Everything else passes: `claude plugin validate plugins/swish --profile directory --strict`.
