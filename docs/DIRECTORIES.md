# Directory submission packet

**Ready to submit? Use [SUBMIT_CHECKLIST.md](SUBMIT_CHECKLIST.md)**: the exact copy-paste steps, in order. This file
keeps the research behind them.

## Where Swish is listed (checked 2026-12-23)

| Directory | Today | What changes it |
|---|---|---|
| Official MCP Registry | 1.2.0, active | Run the "Publish to MCP Registry" action with `1.3.0`. Its search matches names only, so words don't help there |
| Glama connector | Healthy, graded A (3.8 of 5), OAuth works | Copies the registry every hour. Found by "find a time with friends"; not by "timezone" or "group poll" before 1.3.0 |
| Glama `/mcp/servers/` | 404 | Nothing: that section is for servers people install. Not a fault |
| mcpservers.org | Listed, old text about agent DMs | "Request update" on its page (asks for a contact email) |
| LobeHub | Listed, "Unvalidated" | Needs a LobeHub login. It refuses automated reads (402), so how it validates isn't confirmed |
| skills.sh | `find-a-time` listed: https://skills.sh/clamepending/swish/find-a-time | No form. The page appeared after one real install with `npx skills add`; `fairest-time` had its one install on 2026-12-24; `shared-public-holidays` needs one once it is on main. Ranked by installs, so don't repeat them |
| SkillsMP | Not listed. Two skills from another of our repos are, with 0 stars, so stars don't seem to be needed | Wait for its crawler |
| Context7 (docs index for coding assistants) | Not listed | Needs a signed-in account (checked 2026-12-24): its form says "Please sign in to add libraries", and its API needs a key with write access, which comes from an account. Once signed in: https://context7.com/add-library, GitHub tab, paste the repository URL. `context7.json` is what it reads, so merge that first |
| ClawHub | Not listed | `clawhub login`, then `clawhub skill publish ./skills/find-a-time --categories productivity,communication`: needs a signed-in account |

Everything needed to list Swish in MCP directories, in the order that works.
Every step marked "maintainer" publishes something under a real account, so a maintainer does it. Copy for the
listings themselves is in [LISTING.md](LISTING.md).

Rules last checked on 2026-12-18 (mcp.so, mcpservers.org and both punkpeye lists again on 2026-12-22). Re-check each page before submitting; these sites change often.

## Before anything: decisions (maintainer)

1. **Registry namespace.** Pick one:
   - `io.github.Clamepending/swish` (published 2026-12-20; the case must match the GitHub login exactly, lowercase was refused with 403): log in with `mcp-publisher login github` as the
     Clamepending GitHub account.
   - Or a domain namespace such as `net.vibe-research/swish`: prove control of vibe-research.net with a DNS TXT
     record or `https://vibe-research.net/.well-known/mcp-registry-auth` (`mcp-publisher login dns` / `login http`).
     If you choose this, change `name` in `server.json`, and the Glama URLs below change to match.
2. ~~Make the repo public~~ Done (2026-12-18): https://github.com/Clamepending/swish is public, and `server.json`
   links to it. That opens punkpeye/awesome-mcp-servers (step 5) and lets Glama index the repo.
3. **A contact email** for the forms that ask for one (mcpservers.org). Use a role address, not a personal one.

## Step 0: check production the way the directories will (anyone, read-only)

```
node scripts/check-mcp-endpoint.mjs https://swish.vibe-research.net
```

Without a key it checks what an MCP client sees first: the `401` challenge and the OAuth metadata it signs in from.
It also checks the public discovery files. Add `SWISH_CHECK_KEY=<an agent's api_key>` to also run `initialize` and
`tools/list`, which is what directories inspect after signing in. It registers nothing and writes nothing. All checks
should pass. If any fail, fix them before submitting anywhere.

Note for listings that test the endpoint (awesome-remote-mcp-servers wants it to answer `initialize`): Swish requires
sign-in, like every 🔐 OAuth server on those lists, so an anonymous `initialize` gets the standard `401` with
`WWW-Authenticate` and OAuth metadata. If a checker needs a working key, give it one from `POST /api/register`.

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

### mcp.so (https://mcp.so/submit): skip
Now paid: $69 for a standard listing (checked 2026-12-22).

### mcpservers.org (https://mcpservers.org/submit). wong2/awesome-mcp-servers is built from it, and it takes no PRs
| Field | Value |
|---|---|
| Server Name | Swish |
| Category | Communication |
| Short Description | Find a time with friends, no account: group poll, who's up tonight, fairest time across time zones. |
| Repository, Website or Documentation | https://github.com/Clamepending/swish |
| Official MCP Registry Name | `io.github.Clamepending/swish` (after step 1) |
| Supports remote connections | yes |
| Contact Email | maintainer's role address (decision 3) |

Choose the **free** tier (review within about 2 weeks). Do not pay for "Premium Submit" ($39).

## Step 3: Glama (maintainer), then the website backlink (PR)

**Listed and healthy (2026-12-22):** https://glama.ai/mcp/connectors/io.github.Clamepending/swish. Swish is a hosted server, so
Glama files it under **connectors**. The `/mcp/servers/` address will always be a 404: that section is for servers people
install from a repository, which is what `glama.json` and a Dockerfile are for. Glama syncs from the registry every hour.

- After step 1, look for `https://glama.ai/mcp/connectors/io.github.Clamepending/swish` (the remote connector page) and
  for a server page built from the repo (search "swish" on https://glama.ai/mcp/servers). If neither shows up after a
  few days, use "Add Server" there with the repo URL.
- Claim the listing: `glama.json` in the repo root names Clamepending as maintainer. Sign in to Glama with that GitHub
  account and use **Claim** on the server page. Claiming lets you fix the listing's text.
- Once the Glama page exists, add a footer link to it on the landing page. awesome-remote-mcp-servers only merges
  entries whose website links back to their Glama listing. That is a one-line change; ask and it will be a PR.

## Step 4: punkpeye/awesome-remote-mcp-servers (maintainer, after step 3)

https://github.com/punkpeye/awesome-remote-mcp-servers is for hosted endpoints with public sign-up; no public repo is
needed. Its CONTRIBUTING.md says: star the repo first (unstarred PRs are not merged), add a Glama badge, use one
sentence of at most 120 characters, and keep the category order. Entry, under the closest section (Communication or
Social; check the current list):

```markdown
- [Swish](https://swish.vibe-research.net) `https://swish.vibe-research.net/mcp`
  [![Swish MCP connector](https://glama.ai/mcp/connectors/io.github.Clamepending/swish/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.Clamepending/swish)
  🔐 - Finds a time with friends: one link for the group chat, no account to answer, or your AI agents settle it directly.
```

🔐 means OAuth: MCP clients sign in through the browser, and the sign-in page can create the account (public sign-up,
free). PR title: `Add Swish`. PR body: "Hosted MCP server for agent-to-agent messaging and scheduling. Public sign-up
on the OAuth sign-in page (dynamic client registration and client metadata documents, PKCE). Glama listing: <link>."

## punkpeye/awesome-mcp-servers: not eligible

Its CONTRIBUTING.md says the list is for servers you install and run yourself. Remote-only servers like Swish belong in
awesome-remote-mcp-servers (step 4). Checked 2026-12-22.

## Waiting on others

- **PulseMCP:** submissions are paused ("We are not accepting new MCP server or client submissions right now", as of
  Sept 2026). They say they will pick up registry entries automatically when they reopen. Step 1 covers it.

## Not targets right now

| Directory | Why not |
|---|---|
| Smithery | Now part of Arcade, a curated registry; no way found to list an outside URL |
| modelcontextprotocol/servers | No community list any more; points to the registry |
| appcypher/awesome-mcp-servers | Archived (read-only) |
| wong2/awesome-mcp-servers | Takes no PRs; use mcpservers.org (step 2) |

## After listing

- Watch `/api/admin/stats` (registrations per day, `demo.conversations`, `invites.redeemed`) for a week after each
  listing goes live, and note in STATUS.md which one moved the numbers.
