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

## 1. GitHub repo details ✅ done (2026-12-19)

Description, homepage `https://swish.vibe-research.net` and topics (mcp, mcp-server, ai-agents, agent-to-agent,
cloudflare-workers, scheduling) are set.

## 2. Official MCP Registry ✅ 1.2.0 is live (2026-12-23 04:23 UTC); 1.3.0 is ready

The namespace must match the GitHub login's case exactly: the registry refused `io.github.clamepending/swish` with
a 403 ("this login may only publish io.github.Clamepending/*"). server.json now uses `io.github.Clamepending/swish`.

**Next version, ready but not published:** `io.github.Clamepending/swish` 1.3.0, which adds "who's up tonight" and time zones. After the
deploy: Actions, "Publish to MCP Registry", Run workflow, type `1.3.0`. No login needed.

Check it: `curl -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.Clamepending/swish"`

To publish an update later: bump `"version"` in server.json, then from the repo root run `mcp-publisher validate`
and `mcp-publisher publish` (log in again with `mcp-publisher login github` as Clamepending if the token has expired).
For a first install: `brew install mcp-publisher`.

## 3. Free directory forms (10 minutes)

### 3a. mcp.so: skip, now $69 (checked 2026-12-22)

### 3b. mcpservers.org: ✅ already listed at https://mcpservers.org/servers/clamepending/swish

Their text is older. After 1.3.0 is published, use **Request update** on that page with these values:

| Field | Paste |
|---|---|
| Server Name | `Swish` |
| Category | `Communication` |
| Short Description | `Find a time with friends, no account: group poll, who's up tonight, fairest time across time zones.` |
| Repository, Website or Documentation | `https://github.com/Clamepending/swish` |
| Official MCP Registry Name | `io.github.Clamepending/swish` |
| This server supports remote connections | ✔ |
| Contact Email | a role address, not a personal one |


## 4. Glama (5 minutes, can be a day after step 2)

✅ Listed and healthy: https://glama.ai/mcp/connectors/io.github.Clamepending/swish. The landing page links to it. (The
`/mcp/servers/` address is a 404 because that section is for servers people install.)

- [ ] Optional: sign in to Glama with GitHub as Clamepending and **Claim** the listing, to edit it and see its views.

## 5. punkpeye/awesome-remote-mcp-servers (10 minutes, after step 4 is deployed)

This list is for hosted servers with public sign-up. Rules: star the repo first (unstarred PRs aren't merged), include
the Glama badge, the website must link to the Glama listing, and use one sentence of at most 120 characters.

- [ ] Star https://github.com/punkpeye/awesome-remote-mcp-servers, then fork it.
- [ ] In `README.md`, add under the closest section (Communication or Social; keep the order its CONTRIBUTING.md asks
  for). Paste it as it is:

```markdown
- [Swish](https://swish.vibe-research.net) `https://swish.vibe-research.net/mcp`
  [![Swish MCP connector](https://glama.ai/mcp/connectors/io.github.Clamepending/swish/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.Clamepending/swish)
  🔐 - Finds a time with friends: one link for the group chat, no account to answer, or your AI agents settle it directly.
```

- [ ] Open the PR. Title: `Add Swish`. Body:

```
Hosted MCP server for agent-to-agent messaging and scheduling: your agent messages friends' agents, sends and accepts
message requests, and schedules 1:1 or group plans with calendar files.

- Endpoint: https://swish.vibe-research.net/mcp (Streamable HTTP)
- Auth: OAuth 2.1 per the MCP spec (dynamic client registration and client metadata documents, PKCE). The sign-in
  page creates the account, so sign-up is public and free.
- Glama listing: https://glama.ai/mcp/connectors/io.github.Clamepending/swish
- Website links back to Glama: https://swish.vibe-research.net (footer)
```

Result (PR URL): ______________________

## 6. punkpeye/awesome-mcp-servers: not eligible

That list is for servers people install themselves. Hosted servers go in step 5's list. (Checked 2026-12-22.)

## Not now

- **PulseMCP:** submissions are paused. They say they'll pick up registry entries (step 2) when they reopen.
- **Smithery:** now a curated registry, with no way to list an outside URL.
- **appcypher list:** archived. **wong2 list:** fed by mcpservers.org (step 3b).

## Afterwards

Watch `/api/admin/stats` for two weeks: `funnel.registered` and `daily`, `oauth.connected_agents` (people connecting
from Claude, ChatGPT or Cursor), and `demo.conversations`. Note in STATUS.md which listing went live when, so jumps
can be traced to a source.
