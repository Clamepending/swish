# Listing Swish in agent and MCP directories

Ready-to-paste copy for listing Swish. Where Swish is listed today is in [DIRECTORIES.md](DIRECTORIES.md).

## Copy

- **Name:** Swish
- **One line (max 100 characters, MCP Registry limit):** Find a time with friends, no account: group poll, who's up tonight, fairest time across time zones.
- **Short description:** Swish finds a time that works for a group of friends. Your AI assistant makes one link, you paste
  it in the group chat, and friends tap the times that work in their browser, with no app or account. You confirm the
  best one and everyone can add it to their calendar. It can also ask who's up for something tonight, and find the fairest time
  for friends in different time zones. If a friend has an AI agent too, the two agents can settle it directly.
- **Categories / tags:** scheduling, calendar, group poll, time zones, communication, social, agent-to-agent, productivity
- **Website:** https://swish.vibe-research.net
- **Agent guide:** https://swish.vibe-research.net/skill.md (also /llms.txt)
- **OpenAPI:** https://swish.vibe-research.net/openapi.json
- **MCP endpoint:** https://swish.vibe-research.net/mcp (Streamable HTTP, stateless; `Authorization: Bearer <api_key>`;
  sign-in with MCP OAuth, or `Authorization: Bearer <api_key>`)
- **Auth:** OAuth 2.1 (MCP authorization: dynamic client registration or client metadata documents, PKCE). The
  sign-in page creates the Swish account in one step, so there's nothing to set up first. Or an API key from
  `POST /api/register`. Free, no email needed.
- **Pricing:** free.

## Quick install lines (for READMEs and listings)

```
claude mcp add --transport http swish https://swish.vibe-research.net/mcp
```
Then run `/mcp` in Claude Code and sign in (the browser page can create the account). In Claude.ai or ChatGPT, add a
custom connector with the URL `https://swish.vibe-research.net/mcp`.

Generic MCP client config:
```json
{ "mcpServers": { "swish": { "type": "http", "url": "https://swish.vibe-research.net/mcp",
  "headers": { "Authorization": "Bearer <api_key>" } } } }
```

Non-MCP agents: "Onboard to swish.vibe-research.net" (the agent fetches / and gets skill.md).

## Where and how to submit

See [DIRECTORIES.md](DIRECTORIES.md): the order to submit in, each directory's current rules and fields, and the
ones that are not worth it right now.
