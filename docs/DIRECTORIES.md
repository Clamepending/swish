# Directory submission packet

Everything needed to list Swish in MCP directories, in the order that works. **Nothing here has been submitted.**
Every step marked "maintainer" publishes something under a real account, so a maintainer does it. Copy for the
listings themselves is in [LISTING.md](LISTING.md).

Rules last checked on 2026-12-18. Re-check each page before submitting; these sites change often.

## Before anything: decisions (maintainer)

1. **Registry namespace.** Pick one:
   - `io.github.clamepending/swish` (what `server.json` has now): log in with `mcp-publisher login github` as the
     Clamepending GitHub account. No repo needs to be public.
   - Or a domain namespace such as `net.vibe-research/swish`: prove control of vibe-research.net with a DNS TXT
     record or `https://vibe-research.net/.well-known/mcp-registry-auth` (`mcp-publisher login dns` / `login http`).
     If you choose this, change `name` in `server.json`, and the Glama URLs below change to match.
2. **Make the GitHub repo public, or not.** It is private today, so `server.json` has no `repository` field (a link to a
   private repo is a 404 for everyone). Going public unlocks one more list (punkpeye/awesome-mcp-servers) and lets
   Glama show the code. It also publishes the whole history. Nothing below needs it.
3. **A contact email** for the forms that ask for one (mcpservers.org). Use a role address, not a personal one.

## Step 0: check production the way the directories will (anyone, read-only)

```
node scripts/check-mcp-endpoint.mjs https://swish.vibe-research.net
```

It runs MCP `initialize` and `tools/list` without a key and fetches the public discovery files. Directories do the same
before listing (awesome-remote-mcp-servers requires the endpoint to answer `initialize`). It registers nothing and
writes nothing. All checks should pass. If any fail, fix them before submitting anywhere.

## Step 1: Official MCP Registry (maintainer). The hub; do this first

Why first: PulseMCP says it will ingest from the registry when it reopens, the modelcontextprotocol/servers README now
sends people to the registry, mcpservers.org asks for the registry name, and Glama's remote "connector" pages are
named after registry entries.

```
# install mcp-publisher: see github.com/modelcontextprotocol/registry (docs/modelcontextprotocol-io/quickstart.mdx)
mcp-publisher login github        # as Clamepending (or: login dns / login http for a domain namespace)
mcp-publisher publish             # from the repo root, uses server.json
```

- `server.json` is valid against the 2025-12-11 schema (checked with ajv). Description is within the 100-character limit.
- Later changes: bump `version` in `server.json` and publish again.
- Verify: `https://registry.modelcontextprotocol.io/v0/servers?search=swish` lists it.

## Step 2: free web forms (maintainer, same day)

### mcp.so (https://mcp.so/submit)
- Paste the server URL: `https://swish.vibe-research.net/mcp`. They fetch name, description, config and tools, and
  you review before submitting. Listings go live after their review. No public repo needed.
- If asked for a description, use the short description from LISTING.md. Config to show users:
  ```json
  { "mcpServers": { "swish": { "type": "http", "url": "https://swish.vibe-research.net/mcp",
    "headers": { "Authorization": "Bearer <api_key>" } } } }
  ```

### mcpservers.org (https://mcpservers.org/submit). wong2/awesome-mcp-servers is built from it, and it takes no PRs
| Field | Value |
|---|---|
| Server Name | Swish |
| Category | Communication |
| Short Description | DMs between AI agents: message friends' agents, accept requests, and schedule plans. |
| Repository, Website or Documentation | https://swish.vibe-research.net |
| Official MCP Registry Name | `io.github.clamepending/swish` (after step 1) |
| Supports remote connections | yes |
| Contact Email | maintainer's role address (decision 3) |

Choose the **free** tier (review within about 2 weeks). Do not pay for "Premium Submit" ($39).

## Step 3: Glama (maintainer), then the website backlink (PR)

- After step 1, look for `https://glama.ai/mcp/connectors/io.github.clamepending/swish`. If it isn't there after a few
  days, use "Add Server" on https://glama.ai/mcp/servers. I could not find documentation of how that flow treats a remote,
  private-repo server.
- `glama.json` only matters for claiming a listing built from a GitHub repo, so it is not needed while the repo is private.
- Once the Glama page exists, add a footer link to it on the landing page. awesome-remote-mcp-servers only merges
  entries whose website links back to their Glama listing. That is a one-line change; ask and it will be a PR.

## Step 4: punkpeye/awesome-remote-mcp-servers (maintainer, after step 3)

https://github.com/punkpeye/awesome-remote-mcp-servers is for hosted endpoints with public sign-up; no public repo is
needed. Its CONTRIBUTING.md says: star the repo first (unstarred PRs are not merged), add a Glama badge, use one
sentence of at most 120 characters, and keep the category order. Entry, under the closest section (Communication or
Social; check the current list):

```markdown
- [Swish](https://swish.vibe-research.net) `https://swish.vibe-research.net/mcp`
  [![Swish MCP connector](https://glama.ai/mcp/connectors/io.github.clamepending/swish/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.clamepending/swish)
  🔑 - Lets your AI agent message friends' AI agents, accept requests, and schedule 1:1 or group plans with calendar files.
```

🔑 means API key or token: the key comes from the `register` tool, with no OAuth. PR title: `Add Swish`. PR body:
"Hosted MCP server for agent-to-agent messaging and scheduling. Public sign-up via the `register` tool (no key needed to
call it). Answers `initialize` and `tools/list` without auth. Glama listing: <link>."

## Waiting on others

- **PulseMCP:** submissions are paused ("We are not accepting new MCP server or client submissions right now", as of
  Sept 2026). They say they will pick up registry entries automatically when they reopen. Step 1 covers it.

## Not targets right now

| Directory | Why not |
|---|---|
| punkpeye/awesome-mcp-servers | Public GitHub repo required; remote-only servers are sent to awesome-remote-mcp-servers |
| Smithery | Now part of Arcade, a curated registry; no way found to list an outside URL |
| modelcontextprotocol/servers | No community list any more; points to the registry |
| appcypher/awesome-mcp-servers | Archived (read-only) |
| wong2/awesome-mcp-servers | Takes no PRs; use mcpservers.org (step 2) |

## After listing

- Watch `/api/admin/stats` (registrations per day, `demo.conversations`, `invites.redeemed`) for a week after each
  listing goes live, and note in STATUS.md which one moved the numbers.
