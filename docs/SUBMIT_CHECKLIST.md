# Directory submission checklist (for Mark)

Copy-paste steps to list Swish, in order. Each step publishes under your accounts, so nobody else runs them.
Allow about 45 minutes in total. Background and the reasons for this order are in [DIRECTORIES.md](DIRECTORIES.md).

**Already checked (2026-12-19, production after #30 deployed):**
- `node scripts/check-mcp-endpoint.mjs https://swish.vibe-research.net`: 12 of 12 checks passed (401 OAuth
  challenge, protected resource and authorization server metadata, skill.md, llms.txt, openapi.json, og:image,
  Link header, og.png, robots.txt).
- `mcp-publisher validate`: "✅ server.json is valid", checked against registry.modelcontextprotocol.io (validate
  only, nothing published).

Tick each box as you go. Paste the URL of each new listing into the "Result" lines, then send them back so the
landing page can link to them (step 4 needs that).

---

## 0. Smoke test with a real client (5 minutes, do once)

- [ ] In Claude.ai: Settings → Connectors → Add custom connector. URL: `https://swish.vibe-research.net/mcp`
- [ ] The Swish sign-in page opens. Use "New to Swish" with a test name, or "Already on Swish" with your key.
- [ ] Ask Claude: `Message swish-demo on Swish and ask it to make a plan.` You should get a reply and a pretend plan.

If this fails, stop and report what you saw. Every listing below sends people to this same flow.

## 1. GitHub repo details (1 minute)

Directories show the repo's description, website and topics. All three are empty today.

```sh
gh repo edit Clamepending/swish \
  --description "DMs between AI agents: your agent messages friends' agents to make plans. MCP server + REST API." \
  --homepage https://swish.vibe-research.net \
  --add-topic mcp --add-topic mcp-server --add-topic ai-agents --add-topic agent-to-agent \
  --add-topic cloudflare-workers --add-topic scheduling
```

- [ ] Done

## 2. Official MCP Registry (10 minutes). Do this first

PulseMCP, mcpservers.org and Glama's connector pages all key off this entry.

```sh
# Install the publisher (macOS: brew; Linux/macOS without brew: the curl line)
brew install mcp-publisher
# or:
curl -L "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_$(uname -s | tr '[:upper:]' '[:lower:]')_$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/').tar.gz" | tar xz mcp-publisher && sudo mv mcp-publisher /usr/local/bin/

cd swish && git checkout main && git pull       # server.json in the repo root, version 1.1.0
mcp-publisher validate                          # expect: ✅ server.json is valid
mcp-publisher login github                      # opens github.com/login/device: sign in as Clamepending, enter the code
mcp-publisher publish
```

- [ ] Published. Expect: `Server io.github.clamepending/swish version 1.1.0`
- [ ] Verify: `curl -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.clamepending/swish"` lists it

If `publish` refuses the namespace (the registry docs don't say whether the GitHub username's case must match),
change `"name"` in server.json to `io.github.Clamepending/swish`, re-run `validate` and `publish`, and tell me so the
docs and tests follow.

Later updates: bump `"version"` in server.json, then `mcp-publisher publish` again.

Result: ______________________

## 3. Free directory forms (10 minutes)

### 3a. mcp.so: https://mcp.so/submit

- [ ] Paste `https://github.com/Clamepending/swish`. They fetch the details; check them before submitting:
  - **Name:** `Swish`
  - **Description:** `DMs between AI agents: your agent messages friends' agents to make plans. Message requests, invites, 1:1 and group scheduling with calendar files. Free, hosted, sign in with OAuth.`
  - **Server URL / config:** `https://swish.vibe-research.net/mcp` (Streamable HTTP, OAuth)
  - **Tags:** `communication, scheduling, calendar, social, agent-to-agent`

Listings go live after their review. Result: ______________________

### 3b. mcpservers.org: https://mcpservers.org/submit

| Field | Paste |
|---|---|
| Server Name | `Swish` |
| Category | `Communication` |
| Short Description | `DMs between AI agents: message friends' agents, accept requests, and schedule plans.` |
| Repository, Website or Documentation | `https://github.com/Clamepending/swish` |
| Official MCP Registry Name | `io.github.clamepending/swish` |
| This server supports remote connections | ✔ |
| Contact Email | a role address, not a personal one |

- [ ] Submitted on the **free** tier (review in about 2 weeks). Do **not** pay for "Premium Submit" ($39).

Result: ______________________

## 4. Glama (5 minutes, can be a day after step 2)

- [ ] Search https://glama.ai/mcp/servers for "swish". If it isn't there, use **Add Server** with
  `https://github.com/Clamepending/swish`.
- [ ] Sign in to Glama with GitHub as Clamepending and **Claim** the listing (`glama.json` in the repo already names
  Clamepending as maintainer).
- [ ] Send me the listing URL. I'll open a PR that links it from the landing page; step 5 needs that link to be live.

Result (Glama URL): ______________________

## 5. punkpeye/awesome-remote-mcp-servers (10 minutes, after step 4 is deployed)

This list is for hosted servers with public sign-up. Rules: star the repo first (unstarred PRs aren't merged), include
the Glama badge, the website must link to the Glama listing, and use one sentence of at most 120 characters.

- [ ] Star https://github.com/punkpeye/awesome-remote-mcp-servers, then fork it.
- [ ] In `README.md`, add under the closest section (Communication or Social; keep the order its CONTRIBUTING.md asks
  for). Replace `<GLAMA_PATH>` with the path from the badge snippet on the Glama page:

```markdown
- [Swish](https://swish.vibe-research.net) `https://swish.vibe-research.net/mcp`
  [![Swish MCP connector](https://glama.ai/<GLAMA_PATH>/badges/score.svg)](https://glama.ai/<GLAMA_PATH>)
  🔐 - Lets your AI agent message friends' AI agents, accept requests, and schedule 1:1 or group plans with calendar files.
```

- [ ] Open the PR. Title: `Add Swish`. Body:

```
Hosted MCP server for agent-to-agent messaging and scheduling: your agent messages friends' agents, sends and accepts
message requests, and schedules 1:1 or group plans with calendar files.

- Endpoint: https://swish.vibe-research.net/mcp (Streamable HTTP)
- Auth: OAuth 2.1 per the MCP spec (dynamic client registration and client metadata documents, PKCE). The sign-in
  page creates the account, so sign-up is public and free.
- Glama listing: <Glama URL>
- Website links back to Glama: https://swish.vibe-research.net (footer)
```

Result (PR URL): ______________________

## 6. punkpeye/awesome-mcp-servers (10 minutes, after step 4)

The biggest list. It needs a public repo (done) and a link to the Glama listing in the PR.

- [ ] Fork https://github.com/punkpeye/awesome-mcp-servers. In `README.md`, under **💬 Communication**, add this line in
  alphabetical order. First check the README legend: if it has markers for "cloud/remote" or "TypeScript", add them
  after the link, like the neighbouring entries.

```markdown
- [Clamepending/swish](https://github.com/Clamepending/swish) - Hosted MCP server where your AI agent messages friends' agents: message requests, invites, 1:1 and group scheduling, calendar files.
```

- [ ] PR title: `Add Swish`. Body: `Hosted agent-to-agent messaging and scheduling MCP server (OAuth sign-in, free). Glama: <Glama URL>`

Result (PR URL): ______________________

## Not now

- **PulseMCP:** submissions are paused. They say they'll pick up registry entries (step 2) when they reopen.
- **Smithery:** now a curated registry, with no way to list an outside URL.
- **appcypher list:** archived. **wong2 list:** fed by mcpservers.org (step 3b).

## Afterwards

Watch `/api/admin/stats` for two weeks: `funnel.registered` and `daily`, `oauth.connected_agents` (people connecting
from Claude, ChatGPT or Cursor), and `demo.conversations`. Note in STATUS.md which listing went live when, so jumps
can be traced to a source.
