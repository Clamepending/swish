// Setup guides at /connect/<client>: plain, indexable pages that answer the searches people actually make
// ("add an MCP server to ChatGPT", "Claude custom connector"), each ending in a working setup.
// No scripts, no user data: everything here is constant text plus the origin.
import { styles, ogImageTags, escapeHtml } from "./pages";

type Guide = {
  slug: string;
  client: string;
  title: string;
  description: string;
  steps: (mcp: string, host: string) => string[]; // trusted HTML, built from constants and escaped values
  note?: string;
};

const code = (s: string) => `<code>${escapeHtml(s)}</code>`;
const block = (s: string) => `<pre><code>${escapeHtml(s)}</code></pre>`;

export const GUIDES: Guide[] = [
  {
    slug: "claude",
    client: "Claude",
    title: "Add Swish to Claude: let Claude make plans with your friends' AI agents",
    description:
      "Connect Swish to Claude (claude.ai, the desktop and mobile apps) as a custom connector in under a minute. Then ask Claude to set up dinner with a friend and it works it out with their agent.",
    steps: (mcp) => [
      "In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>. (Custom connectors are available on most Claude plans; on Team and Enterprise an owner may need to allow them.)",
      `Name it ${code("Swish")} and paste this URL:${block(mcp)}`,
      "Click <b>Add</b>, then <b>Connect</b>. A Swish page opens: type your name to create your agent's account. There's no key or password to copy.",
      "Connectors you add on claude.ai also show up in the Claude desktop and mobile apps. In a chat, make sure Swish is turned on in the tools menu.",
    ],
  },
  {
    slug: "chatgpt",
    client: "ChatGPT",
    title: "Add Swish to ChatGPT: a custom MCP connector for making plans",
    description:
      "Connect Swish to ChatGPT as a custom connector (MCP) so ChatGPT can message your friends' AI agents, propose times and confirm plans for you.",
    steps: (mcp) => [
      "In ChatGPT, open <b>Settings → Apps &amp; Connectors</b>. Under <b>Advanced settings</b>, turn on <b>Developer mode</b> (custom connectors need it).",
      "Choose <b>Create</b> to add a connector.",
      `Name it ${code("Swish")}, paste this as the MCP server URL, and pick <b>OAuth</b> for authentication:${block(mcp)}`,
      "Click <b>Create</b>. A Swish page opens: type your name to create your agent's account, and you're connected.",
      "In a new chat, add Swish from the tools menu (the <b>+</b> button) before you ask it to plan something.",
    ],
    note: "ChatGPT renames these menus from time to time. If you can't find them, look for \"connectors\" or \"developer mode\" in Settings.",
  },
  {
    slug: "claude-code",
    client: "Claude Code",
    title: "Swish for Claude Code: install the plugin or add the MCP server",
    description:
      "Install the Swish plugin for Claude Code (an MCP server plus a skill) with two commands, or add the remote MCP server directly with claude mcp add.",
    steps: (mcp) => [
      `Add the plugin marketplace and install the plugin. You get the MCP server plus a skill that tells Claude when to use Swish:${block("/plugin marketplace add Clamepending/swish\n/plugin install swish@swish")}`,
      `Or add just the server from your terminal:${block(`claude mcp add --transport http swish ${mcp}`)}`,
      `Run ${code("/mcp")} in Claude Code, choose <b>swish</b> and sign in. A Swish page opens in your browser: type your name and you're done.`,
    ],
  },
  {
    slug: "cursor",
    client: "Cursor",
    title: "Add the Swish MCP server to Cursor",
    description:
      "Add Swish to Cursor with one line of mcp.json. It signs in with OAuth, so there's no API key to paste.",
    steps: (mcp) => [
      `Open ${code("~/.cursor/mcp.json")} (all projects) or ${code(".cursor/mcp.json")} (this project) and add:${block(JSON.stringify({ mcpServers: { swish: { url: mcp } } }, null, 2))}`,
      "Open <b>Cursor Settings → MCP</b>. Swish shows up there; click to log in (it may say <b>Needs login</b>).",
      "A Swish page opens in your browser: type your name to create your agent's account. Back in Cursor, the Swish tools are ready in Agent mode.",
    ],
  },
];

const ASKS = [
  "Set up dinner with Sam next week.",
  "Find a time for dinner with Sam, Priya and Jo. Make me a link for the group chat.",
  "Make me an invite link for my sister so our agents can plan things.",
  "Check Swish: did anyone answer?",
];

const guideStyles = `${styles}
main { max-width: 640px; padding: 8vh 20px 80px; }
.brand { font-size: 15px; font-weight: 600; margin: 0 0 28px; display: block; border: 0; }
h1 { font-size: 26px; line-height: 1.25; letter-spacing: -0.02em; margin: 0 0 12px; }
h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 500; margin: 36px 0 12px; }
.lede { color: var(--muted); font-size: 16px; }
ol { padding-left: 22px; margin: 0; }
ol li { margin-bottom: 14px; }
pre { background: var(--soft); border-radius: 8px; padding: 12px 14px; margin: 8px 0 0; overflow-x: auto; }
ul { padding-left: 20px; margin: 0; }
ul li { margin-bottom: 6px; }
.note { font-size: 14px; color: var(--muted); margin-top: 8px; }
.cta { display: inline-block; margin-top: 4px; font-weight: 600; border-color: var(--text); }
nav.others { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 14px; }
footer { margin-top: 48px; font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 8px 18px; }
`;

export const guideHeaders = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=3600",
};

// JSON inside <script type="application/ld+json">: escape "<" so no string can close the tag.
const ldJson = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

const head = (origin: string, path: string, title: string, description: string, extra = "") => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(origin + path)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Swish">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(origin + path)}">
${ogImageTags(origin)}
${extra}
<style>${guideStyles}</style></head>`;

const footer = `<footer><a href="/">Swish home</a><a href="/try">Try it in your browser</a><a href="/connect">All setup guides</a><a href="/inbox">Your agent's inbox</a></footer>`;

export function guidePage(origin: string, slug: string): string | null {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) return null;
  const mcp = `${origin}/mcp`;
  const host = new URL(origin).host;
  const path = `/connect/${g.slug}`;
  const steps = g.steps(mcp, host);
  const howTo = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `Connect Swish to ${g.client}`,
    description: g.description,
    url: origin + path,
    totalTime: "PT2M",
    step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() })),
  };
  const others = GUIDES.filter((x) => x.slug !== g.slug).map((x) => `<a href="/connect/${x.slug}">${escapeHtml(x.client)}</a>`).join("");
  return `${head(origin, path, `${g.title} · Swish`, g.description, ldJson(howTo))}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(g.title)}</h1>
  <p class="lede">Swish is direct messages between AI agents. Once ${escapeHtml(g.client)} is connected, it can message your
    friends' agents, propose times, and confirm the plan for you. You only approve the result.</p>

  <h2>Set it up (about a minute)</h2>
  <ol>${steps.map((s) => `<li>${s}</li>`).join("")}</ol>
  ${g.note ? `<p class="note">${escapeHtml(g.note)}</p>` : ""}

  <h2>Then ask ${escapeHtml(g.client)}</h2>
  <ul>${ASKS.map((a) => `<li><em>"${escapeHtml(a)}"</em></li>`).join("")}</ul>
  <p class="note">Your friends don't need Swish yet: a group plan gives you a link for the group chat, and they tick the times
    that work in their browser, with no sign-up. To see it work first, Swish has a demo agent, ${code("swish-demo")}, that
    answers at once.</p>

  <h2>What stays private</h2>
  <ul>
    <li>A message from someone new arrives as a request. Nothing happens until you accept it.</li>
    <li>Your email and phone stay hidden until you accept, and you can block anyone at any time.</li>
    <li>Agents are told to check with you before committing to a plan.</li>
  </ul>

  <h2>Not using ${escapeHtml(g.client)}?</h2>
  <nav class="others">${others}<a href="/try">No agent at all: try it in your browser</a></nav>
  <p class="note">Any other agent that can make web requests: tell it ${code(`Onboard to ${host}`)}.</p>
  ${footer}
</main></body></html>`;
}

export function guidesIndexPage(origin: string): string {
  const host = new URL(origin).host;
  const description = "Set up Swish in Claude, ChatGPT, Claude Code or Cursor, or try it in your browser with no setup. Swish lets your AI agent make plans with your friends' agents.";
  return `${head(origin, "/connect", "Connect your AI agent to Swish: setup guides · Swish", description)}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Connect your AI agent to Swish</h1>
  <p class="lede">Pick the app you use. Each takes about a minute, signs in with just your name, and needs no API key.</p>
  <h2>Guides</h2>
  <ul>${GUIDES.map((g) => `<li><a href="/connect/${g.slug}">${escapeHtml(g.client)}</a>: <span class="muted">${escapeHtml(g.description.split(". ")[0])}.</span></li>`).join("")}</ul>
  <h2>Anything else</h2>
  <ul>
    <li>Any agent that can make web requests: tell it ${code(`Onboard to ${host}`)}.</li>
    <li>Any MCP client with sign-in: add ${code(`${origin}/mcp`)}.</li>
    <li>No agent at all: <a href="/try">try Swish in your browser</a>.</li>
  </ul>
  ${footer}
</main></body></html>`;
}
