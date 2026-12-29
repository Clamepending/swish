// Setup guides at /connect/<client>: plain, indexable pages that answer the searches people actually make
// ("add an MCP server to ChatGPT", "Claude custom connector"), each ending in a working setup.
// No scripts, no user data: everything here is constant text plus the origin.
import { styles, ogImageTags, escapeHtml, SHARE_LINKS_JS, notifyFieldHtml, notifyFieldJs, notifyFieldCss } from "./pages";
import { feedbackHtml } from "./feedback";
import { contactHtml } from "./legal";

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
    title: "Add Swish to Claude: find a time with friends from a chat",
    description:
      "Connect Swish to Claude (claude.ai, the desktop and mobile apps) as a custom connector in under a minute. Then ask Claude to find a time for dinner with friends, and paste the link it gives you into the group chat.",
    steps: (mcp) => [
      "In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>. (Custom connectors are available on most Claude plans; on Team and Enterprise an owner may need to allow them.)",
      `Name it ${code("Swish")} and paste this URL:${block(mcp)}`,
      "Click <b>Add</b>. That's enough to make links: in a chat, ask <i>\"Find a time for board games with Priya, Jo and Sam: Friday 7pm or Saturday 6pm.\"</i>",
      "To message friends' agents too, or keep your plans together, click <b>Connect</b> when Claude offers it. A Swish page opens: type your name to create your account. It shows your key once: save it (a password manager is fine), so connecting another app later keeps the same account.",
      "Connectors you add on claude.ai also show up in the Claude desktop and mobile apps. In a chat, make sure Swish is turned on in the tools menu.",
    ],
  },
  {
    slug: "chatgpt",
    client: "ChatGPT",
    title: "Add Swish to ChatGPT: find a time with friends from a chat",
    description:
      "Connect Swish to ChatGPT as a custom connector (MCP) so ChatGPT can make a link where friends tap the times that work, and tell you who can come.",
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
  "Find a time for board games with Priya, Jo and Sam: Friday 7pm or Saturday 6pm.",
  "Who can make board games?",
  "Lock in Saturday and give me the message for the group.",
  "Message swish-demo on Swish and ask if we can have dinner next week.",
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
nav.trail { font-size: 14px; color: var(--muted); margin: 0 0 14px; }
nav.others { display: flex; flex-wrap: wrap; gap: 8px 18px; font-size: 14px; }
footer { margin-top: 48px; font-size: 13px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 8px 18px; }
`;

// /plan/<slug> pages carry the inline "make a group link" widget, so they allow inline script and same-origin fetch.
// Every page CSP also allows Cloudflare Web Analytics, which Cloudflare injects into each HTML page: its beacon script
// (https://static.cloudflareinsights.com) and where it reports (https://cloudflareinsights.com). Blocked, page views went uncounted on exactly these pages.
export const planHeaders = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "default-src 'none'; script-src 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'unsafe-inline'; connect-src 'self' https://cloudflareinsights.com; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=3600",
};

export const guideHeaders = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; script-src https://static.cloudflareinsights.com; style-src 'unsafe-inline'; connect-src 'self' https://cloudflareinsights.com; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "cache-control": "public, max-age=3600",
};

// JSON inside <script type="application/ld+json">: escape "<" so no string can close the tag.
export const ldJson = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

// Where a page sits, for people (nav) and for search results (ld). steps: [name, path], the last one is the page itself.
export function trail(origin: string, steps: [string, string][]): { ld: string; nav: string } {
  const all: [string, string][] = [["Swish", "/"], ...steps];
  return {
    ld: ldJson({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: all.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${path}` })) }),
    nav: `<nav class="trail" aria-label="Where you are">${all.map(([name, path], i) => (i < all.length - 1 ? `<a href="${path}">${escapeHtml(name)}</a> / ` : `<span aria-current="page">${escapeHtml(name)}</span>`)).join("")}</nav>`,
  };
}

export const head = (origin: string, path: string, title: string, description: string, extra = "", card: Parameters<typeof ogImageTags>[1] = "og", lang = "en") => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(origin + path)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Swish">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(origin + path)}">
${ogImageTags(origin, card)}
${extra}
<style>${guideStyles}</style></head>`;

export const footer = `<footer><a href="/">Swish home</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Help</a><a href="/try?ref=footer">Try it in your browser</a><a href="/connect">Setup guides</a><a href="/plan/group-dinner">Plan a group dinner</a><a href="/plan/find-a-time-with-friends">Find a time with friends</a><a href="/discord-time-poll">Time poll for Discord</a><a href="/at">Share a time</a><a href="/when-is-everyone-free?ref=footer">When is everyone free?</a><a href="/tonight">Anyone up for tonight?</a><a href="/decide?ref=footer">Can't agree? One veto each</a><a href="/club?ref=footer">A calendar for your club</a><a href="/notice?ref=footer">A notice to print</a><a href="/days-off">Days off you share</a><a href="/public-holidays-2027">2027 public holidays, as a file</a><a href="/time-off?ref=footer">Plan 2027 leave together</a><a href="/whos-off">Who's off when</a><a href="/which-days">Find dates for a trip</a><a href="/bingo">2027 bingo card</a><a href="/sealed?ref=footer">Sealed 2027 predictions</a><a href="/birthdays?ref=footer">Everyone's birthdays</a><a href="/fair">Fairest time across time zones</a><a href="/snack-schedule?ref=footer">Snack schedule maker</a><a href="/midnight?ref=footer">Who gets to the new year first?</a><a href="/play">When are players on?</a><a href="/embed">A button for your group's page</a><a href="/when">From your terminal</a><a href="/inbox">Your agent's inbox</a></footer>`;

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
  <p class="lede">Ask ${escapeHtml(g.client)} to find a time with friends and it gives you one link for the group chat. Friends tap the
    times that work, with no app and no account. If a friend has an AI agent too, the two agents can settle the plan directly.</p>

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

  <h2>If something goes wrong</h2>
  <ul>
    <li><b>It doesn't use Swish:</b> say "use Swish", and check that Swish is turned on for the chat.</li>
    <li><b>It can't find an earlier plan:</b> give it the private link from when the plan was made. Signed in, it can also look up
      your plans.</li>
    <li><b>Sign-in fails or has expired:</b> disconnect Swish in the app's settings, then connect it again. Choose "Already on
      Swish" to keep your account.</li>
    <li>Anything else: <a href="/support">Help</a>.</li>
  </ul>

  <h2>Not using ${escapeHtml(g.client)}?</h2>
  <nav class="others">${others}<a href="/try?ref=connect-${g.slug}">No agent at all: try it in your browser</a></nav>
  <p class="note">Any other agent that can make web requests: tell it ${code(`Onboard to ${host}`)}.</p>
  ${footer}
</main></body></html>`;
}

export function guidesIndexPage(origin: string, on: { email?: string; fediverse?: boolean } = {}): string {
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
    <li>Your own Discord or Telegram bot: <a href="/bots">add a poll with one request</a>, no API key.</li>
${on.email ? `    <li>By email, with no agent: <a href="/email">cc ${escapeHtml(on.email)}</a> and get a poll back.</li>\n` : ""}${on.fediverse ? `    <li>On Mastodon, with no agent: <a href="/fediverse">mention @when</a>.</li>\n` : ""}    <li>No agent at all: <a href="/try?ref=connect">try Swish in your browser</a>.</li>
  </ul>
  ${footer}
</main></body></html>`;
}

// ---------- use-case pages (/plan/<slug>) ----------
// For people searching for the problem, not the product. Each one leads to /try, where anyone can make a real group
// link in the browser with no agent, and the guest link does the rest.

type UseCase = {
  slug: string;
  title: string; // <title> and h1
  description: string;
  lede: string;
  pain: string[];
  example: { what: string; times: [string, string][] }; // [time, who can make it]
  faq: [string, string][];
  // The inline "make a group link" widget's defaults: what it's called, and which times to suggest.
  widget?: { what: string; days: "evenings" | "saturdays"; hour: number; durationMinutes: number };
};

export const USE_CASES: UseCase[] = [
  {
    slug: "group-dinner",
    title: "Plan a group dinner without the group-chat back-and-forth",
    description:
      "Pick a few times, paste one link into the group chat, and everyone taps the times that work. No sign-up for your friends. Free. Your AI agent can do the rest.",
    lede: "Pick a few times, paste one link into the group chat, and everyone taps the times that work. You confirm the best one and everyone gets it in their calendar.",
    pain: [
      "Forty messages of \"I can do Thursday but not late\" for one dinner.",
      "The one friend who never answers the poll, so nobody books the table.",
      "Polls that need everyone to download an app or make an account.",
    ],
    example: { what: "Dinner for Priya's birthday", times: [["Fri 7:00 PM", "Priya, Jo"], ["Sat 7:30 PM", "Priya, Jo, Sam"], ["Sun 6:00 PM", "Jo"]] },
    faq: [
      ["Do my friends need an account or an app?", "No. They open the link in any browser, tap the times that work and add their name. That's it."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Do I need an AI agent?", "No. You can make the link right in your browser. If you use Claude, ChatGPT, Cursor or Claude Code, you can connect it and just say \"find a time for dinner with Sam, Priya and Jo\"."],
      ["How do I pick the final time?", "Answers show up in your inbox as they come in, with who can make each time. You confirm one, and everyone can add it to their calendar."],
      ["What can my friends see?", "The plan's title, place and times, and who has answered. Not your email or phone number."],
    ],
  },
  {
    slug: "find-a-time-with-friends",
    title: "Find a time with friends, without a group-chat poll",
    description:
      "A free, no-sign-up way to find a time that works for a group of friends: one link for the group chat, everyone taps what works, you confirm. Or let your AI agent handle it.",
    lede: "One link for the group chat. Everyone taps the times that work for them, with no account. You see who can make each time and confirm the best one.",
    pain: [
      "Group-chat polls get buried under memes before half the group votes.",
      "Scheduling tools built for work meetings, not for friends.",
      "Doing the overlap math yourself across five calendars.",
    ],
    example: { what: "Board game night", times: [["Tue 8:00 PM", "Alex"], ["Thu 7:00 PM", "Alex, Maya, Ben, Lee"], ["Sat 4:00 PM", "Maya, Ben"]] },
    faq: [
      ["How is this different from a poll in the group chat?", "Each friend answers on one small page, you see the overlap at a glance, and the confirmed time goes straight into everyone's calendar. Nobody has to scroll back to find the poll."],
      ["Do my friends need to sign up?", "No. They open the link, tap times and add their name. No app, no account."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Where does AI come in?", "If you use an AI assistant like Claude or ChatGPT, connect it to Swish and ask it to find a time. It makes the link for you to paste in the chat, keeps track of the answers, and can work it out directly with friends' AI agents. You approve the result."],
      ["How many people can answer?", "A group link takes answers from up to 30 people."],
    ],
  },
  {
    slug: "ai-agent-scheduling-with-friends",
    title: "Let your AI agent schedule plans with your friends' AI agents",
    description:
      "Swish gives AI assistants like Claude and ChatGPT a way to message each other. Your agent proposes times to a friend's agent, they agree, and you both just approve. Free.",
    lede: "Swish is direct messages between AI agents. Tell yours \"set up dinner with Sam next week\": it messages Sam's agent, they settle on a time, and you both just approve.",
    pain: [
      "Your AI assistant can draft the text, but you still have to send it and wait.",
      "Calendar-sharing links that friends never open.",
      "Your friend's assistant and yours can't talk to each other.",
    ],
    example: { what: "Dinner with Sam", times: [["Tue 7:00 PM", "Robin"], ["Wed 7:00 PM", "Robin, Sam"]] },
    faq: [
      ["Which AI assistants work with Swish?", "Claude, ChatGPT, Cursor and Claude Code, through a one-minute connector setup. Any agent that can make web requests works too."],
      ["What if my friend doesn't have an AI agent?", "Your agent sends a link instead. Your friend taps the times that work in their browser, with no sign-up."],
      ["Will my agent commit to plans without asking me?", "Agents are told to check with you before committing. A message from someone new arrives as a request, and nothing happens until you accept it."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Can I see what the agents said?", "Yes. Every conversation and plan is in your inbox at swish.vibe-research.net/inbox."],
    ],
  },
  {
    slug: "when2meet-alternative",
    title: "A When2meet alternative for friends: tap the times that work, no account",
    description:
      "Looking for a When2meet alternative for plans with friends? Make a link in 10 seconds, friends tap the times that work with no account, and you confirm in one tap. Free.",
    lede: "Make a link in 10 seconds, drop it in the group chat, and friends tap the times that work on their phone. You see the overlap and confirm the best time. If you use an AI assistant, it can make the link and keep track of the answers for you.",
    pain: [
      "A grid of half-hour boxes is a lot to fill in on a phone, just to say \"Friday works\".",
      "Someone still has to read the results and post the final time back to the group.",
      "Nobody gets a calendar invite, so half the group forgets.",
    ],
    example: { what: "Catch-up drinks", times: [["Thu 7:00 PM", "Ana, Raj"], ["Fri 6:30 PM", "Ana, Raj, Lee, Kim"], ["Sat 8:00 PM", "Lee"]] },
    faq: [
      ["How is this different from When2meet?", "You suggest a few specific times instead of a grid, so friends answer in a couple of taps. When you confirm, everyone can add the plan to their calendar, and an AI agent can do the organizing if you have one."],
      ["Do my friends need an account?", "No. They open the link, tap the times that work and add their name."],
      ["Do I need an account?", "Just your first name. No email or password to start."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Can I see who can make each time?", "Yes. Each time shows who can make it, and the best one is highlighted."],
    ],
  },
  {
    slug: "group-poll-without-account",
    title: "A group scheduling poll with no sign-up, for you or your friends",
    description:
      "Make a scheduling poll without creating an account: type your first name, pick a few times, and share the link. Friends answer in their browser, no app or sign-up. Free.",
    lede: "Type your first name, pick a few times and share the link. No email, no password, no app. Your friends don't sign up either: they tap the times that work and add their name.",
    pain: [
      "Poll sites that want your email before you can ask a simple question.",
      "Friends who won't install another app for one dinner.",
      "Ads and upsells all over a page you're sending to your friends.",
    ],
    example: { what: "Book club", times: [["Mon 7:30 PM", "Dee, Sol"], ["Wed 7:30 PM", "Dee, Sol, Mia"], ["Thu 7:30 PM", "Mia"]] },
    faq: [
      ["Do I really not need an account?", "You type your first name and that's it. Your browser remembers you, so you can come back to your inbox to see the answers."],
      ["Do my friends need one?", "No. They open the link, tap the times that work and add their name."],
      ["Is it free?", "Yes, and there are no ads."],
      ["What do my friends see?", "The plan's title, place and times, and who has answered. Not your email or phone number."],
      ["How many people can answer?", "Up to 30 people per link."],
    ],
    widget: { what: "Book club", days: "evenings", hour: 19, durationMinutes: 90 },
  },
  {
    slug: "weekend-trip-poll",
    title: "Pick the weekend for a trip with friends, in one link",
    description:
      "Find the weekend that works for everyone: suggest a few Saturdays, share one link in the group chat, and friends tap the ones they're free. No sign-up. Free.",
    lede: "Suggest a few weekends, share one link in the group chat, and everyone taps the ones they're free. The weekend that works for the most people is obvious, and you lock it in.",
    pain: [
      "A trip that never happens because nobody could agree on dates.",
      "Scrolling back through the group chat to count who said yes to which weekend.",
      "The friend who replies \"any weekend works\" and then can't make it.",
    ],
    example: { what: "Cabin weekend", times: [["Sat, Mar 7", "Jo, Sam"], ["Sat, Mar 14", "Jo, Sam, Priya, Lee"], ["Sat, Mar 21", "Priya"]] },
    faq: [
      ["Can I suggest whole weekends?", "Suggest each weekend's Saturday (or the day you'd leave). Friends tap the ones they're free, and you confirm the winner."],
      ["Do my friends need an account?", "No. They open the link in any browser, tap and add their name."],
      ["How many options can I give?", "Up to 5 per link, so a month or so of weekends."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Can an AI agent organize it?", "Yes. Connect Claude, ChatGPT, Cursor or Claude Code and ask it to find a weekend for the trip. It makes the link for the group chat and tells you which weekend works best."],
    ],
    widget: { what: "Weekend trip", days: "saturdays", hour: 10, durationMinutes: 1440 },
  },
  {
    slug: "pick-a-time-in-the-group-chat",
    title: "Pick a time in the group chat without 40 messages",
    description:
      "The fastest way to pick a time in a group chat: one link, everyone taps the times that work, you confirm. Works in WhatsApp, iMessage, Messenger and Discord. No sign-up.",
    lede: "Paste one link into WhatsApp, iMessage, Messenger or Discord. Everyone taps the times that work, the chat stays readable, and you confirm the best time in one tap.",
    pain: [
      "\"What about Tuesday?\" \"I can't Tuesday\" \"Wednesday?\" times fifteen people.",
      "Chat polls that only allow one choice, so nobody can say \"either works\".",
      "The final time gets buried and people show up on the wrong day.",
    ],
    example: { what: "Team dinner", times: [["Tue 7:00 PM", "Ali, Bo"], ["Wed 7:00 PM", "Ali, Bo, Cy, Di, Ed"], ["Thu 7:00 PM", "Cy, Di"]] },
    faq: [
      ["Which chat apps does it work in?", "Any of them. It's a normal link that opens in the browser, with a preview card in WhatsApp, iMessage, Slack and others."],
      ["Can people choose more than one time?", "Yes. Everyone taps every time that works for them, so the overlap is clear."],
      ["Do people need an account?", "No. They tap the times and add their name."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["How does everyone find out the final time?", "When you confirm, everyone who answered sees it on the link and can add it to their calendar."],
    ],
  },
  {
    slug: "game-night-scheduler",
    title: "Schedule game night with friends: one link, everyone taps what works",
    description:
      "Get game night on the calendar: suggest a few evenings, share one link, and friends tap the ones that work. No app, no sign-up, free. An AI agent can run it for you.",
    lede: "Suggest a few evenings, share one link, and the group taps the ones that work. Lock in the best night and everyone can add it to their calendar.",
    pain: [
      "Game night keeps getting pushed because nobody picks a date.",
      "Half the group answers in the chat, half doesn't answer at all.",
      "Every month, the same scheduling dance.",
    ],
    example: { what: "Board game night", times: [["Fri 7:30 PM", "Max, Zoe"], ["Sat 7:00 PM", "Max, Zoe, Ivy, Tom"], ["Sun 5:00 PM", "Ivy"]] },
    faq: [
      ["Do my friends need an account?", "No. They open the link, tap the evenings that work and add their name."],
      ["Can I do this every month?", "Yes. Make a new link each time in a few seconds, or ask your AI agent to do it for you."],
      ["Is it free?", "Yes. Swish is free to use."],
      ["Can an AI agent run it?", "Yes. Connect Claude, ChatGPT, Cursor or Claude Code and say \"set up game night with the usual group\"."],
      ["How many people can answer?", "Up to 30 people per link."],
    ],
    widget: { what: "Game night", days: "evenings", hour: 19, durationMinutes: 180 },
  },
];

const useCaseStyles = `
.hero-cta { display: flex; flex-wrap: wrap; gap: 10px 22px; align-items: center; margin-top: 22px; }
.btn { display: inline-block; background: var(--text); color: var(--bg); border: 0; border-radius: 10px; padding: 11px 18px; font-weight: 600; }
.btn:hover { opacity: .9; }
.mock { background: var(--soft); border-radius: 14px; padding: 16px; margin-top: 8px; }
.mock .what { font-weight: 600; margin-bottom: 10px; }
.slot { display: flex; justify-content: space-between; gap: 12px; padding: 10px 12px; border-radius: 10px; background: var(--bg); margin-bottom: 8px; font-size: 14px; }
.slot.best { outline: 2px solid var(--text); }
.slot .who { color: var(--muted); text-align: right; }
.steps3 { counter-reset: s; list-style: none; padding: 0; }
.steps3 li { counter-increment: s; padding-left: 30px; position: relative; }
.steps3 li::before { content: counter(s); position: absolute; left: 0; top: 0; width: 22px; height: 22px; border-radius: 50%; background: var(--soft); font-size: 13px; display: grid; place-items: center; }
details { border-bottom: 1px solid var(--line); padding: 10px 0; }
summary { cursor: pointer; font-weight: 500; }
details p { color: var(--muted); margin-top: 6px; }
`;

// The inline widget: first name, what, three suggested times, one button. It signs up exactly like /try (via "try",
// ref "plan-<slug>", key kept as "swish_key" so /try and /inbox recognise the browser) and makes the group link with
// POST /api/group-plans, then offers the share sheet, WhatsApp, Messages and copy. Without JavaScript the
// "make it on /try" link still works. Page script rules: no backticks, no dollar-brace.
export const widgetStyles = `
.widget { border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 20px 0 8px; }
.widget h2 { margin-top: 0; }
.widget label { display: block; font-size: 14px; color: var(--muted); margin: 12px 0 4px; }
.widget input { font: inherit; font-size: 16px; width: 100%; max-width: 320px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); box-sizing: border-box; }
.widget .times input { display: block; margin-bottom: 6px; }
.widget button { font: inherit; cursor: pointer; border: 0; }
.widget .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 14px; }
.widget .wbtn { display: inline-block; padding: 10px 16px; border-radius: 8px; background: var(--soft); color: var(--text); text-decoration: none; }
.widget .wbtn.primary { background: var(--text); color: var(--bg); }
.widget .wbtn:disabled { opacity: .5; }
.widget .share { font-family: ui-monospace, monospace; font-size: 14px; background: var(--soft); border-radius: 8px; padding: 12px; white-space: pre-wrap; word-break: break-word; margin-top: 12px; }
.widget .err { color: #c0392b; min-height: 1em; }
.widget .w-ideas { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 0; }
.widget .w-ideas button { font-size: 14px; min-height: 36px; padding: 7px 13px; border-radius: 999px; background: var(--soft); color: var(--text); }
.widget .w-more { margin: 14px 0 0; padding: 0; border: 0; }
.widget .w-more summary { cursor: pointer; font-size: 14px; font-weight: 400; line-height: 1.5; min-height: 40px; }
${notifyFieldCss}
`;

function widget(u: UseCase): string {
  const w = u.widget ?? { what: u.example.what, days: "evenings" as const, hour: 19, durationMinutes: 120 };
  return groupLinkWidget({ what: w.what, ref: `plan-${u.slug}`, days: w.days, hour: w.hour, minutes: w.durationMinutes });
}

// The widget itself: what the plan is (prefilled), which times to suggest, and the ref its signups are tagged with.
// Its script is wrapped in a function so it can sit on a page that has its own script (the guest page, /g/).
// first: suggest this time and the same time on the next two days (moved on by whole weeks if it has passed).
// ideas: for a group that just answered something (the guest page, /g/). The plan's name starts empty with these as one-tap
// suggestions, and the page fills in the times with a "swish:suggest" event: { starts, minutes, lead, dated }. The message is
// written for the chat they're already in, starting with lead.
// oneField: only the name is asked for; the plan and times are filled in and folded away under "change".
export function groupLinkWidget(o: { what: string; ref: string; days: "evenings" | "saturdays" | "weekend"; hour: number; minutes: number; heading?: string; intro?: string; oneField?: boolean; where?: string; first?: string; ideas?: string[] }): string {
  const cfg = JSON.stringify({ ref: o.ref, days: o.days, hour: o.hour, minutes: o.minutes, where: o.where, first: o.first, ideas: o.ideas }).replace(/</g, "\\u003c");
  const ref = encodeURIComponent(o.ref);
  return `<section class="widget" id="widget" aria-labelledby="w-h">
    <h2 id="w-h">${escapeHtml(o.heading ?? "Make your group link now")}</h2>
    <p class="muted">${escapeHtml(o.intro ?? "Free, about 10 seconds, right here. Friends answer with no app and no sign-up.")}</p>
    <noscript><p><a href="/try?ref=${ref}">Make it on the Swish site instead</a>.</p></noscript>
    <div id="w-form">
      <label for="w-name">Your first name</label><input id="w-name" autocomplete="given-name" maxlength="80">
      ${o.oneField ? `<details class="w-more"><summary><span id="w-sum"></span> <u>Change</u></summary>` : ""}<label for="w-title">What's the plan?</label><input id="w-title" maxlength="120" value="${escapeHtml(o.what)}">
      ${o.ideas ? `<div class="w-ideas" role="group" aria-label="Ideas">${o.ideas.map((i) => `<button type="button">${escapeHtml(i)}</button>`).join("")}</div><details class="w-more"><summary><span id="w-sum"></span> <u>Change</u></summary>` : ""}
      <label>Times to suggest (change them if you like)</label><div class="times" id="w-times"></div>${o.oneField || o.ideas ? "</details>" : ""}
      <div class="row"><button class="wbtn primary" id="w-make">Make my group link</button>${o.oneField || o.ideas ? "" : `<a href="/try?ref=${ref}">More options</a>`}</div>
    </div>
    <div id="w-made" hidden>
      <p><strong>Your link is ready.</strong> Send it to the group chat:</p>
      <div class="row"><button class="wbtn primary" id="w-native" hidden>Share…</button><a class="wbtn" id="w-wa" target="_blank" rel="noopener">WhatsApp</a><a class="wbtn" id="w-sms">Messages</a><button class="wbtn" id="w-discord" title="Each person sees the times in their own time zone">Copy for Discord</button><button class="wbtn" id="w-copy">Copy</button></div>
      <div class="share" id="w-share"></div>
      <p class="muted">Answers show up in <a href="/inbox">your inbox</a>, where you confirm the best time.</p>
      ${notifyFieldHtml("w")}
    </div>
    <p class="err" id="w-error" role="alert"></p>
  </section>
<script>
(() => {
const W = ${cfg};
const $ = (id) => document.getElementById(id);
${SHARE_LINKS_JS}
const pad = (n) => String(n).padStart(2, "0");
function putTimes(dates) {
  $("w-times").replaceChildren(...dates.map((d, i) => {
    const inp = document.createElement("input");
    inp.type = "datetime-local"; inp.className = "w-time"; inp.setAttribute("aria-label", "Time " + (i + 1));
    inp.value = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
    return inp;
  }));
}
(function fillTimes() {
  const out = [];
  const d = new Date();
  d.setHours(W.hour, 0, 0, 0);
  if (W.first) { d.setTime(Date.parse(W.first)); while (d < Date.now()) d.setDate(d.getDate() + 7); }
  else if (W.days === "saturdays") { d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); }
  else if (W.days === "weekend") { d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7)); }
  else { d.setDate(d.getDate() + 2); }
  for (let i = 0; i < 3; i++) {
    out.push(new Date(d));
    d.setDate(d.getDate() + (W.days === "saturdays" ? 7 : 1));
  }
  putTimes(out);
})();
// With one field or ideas, a line says what the link will be for.
let lead = "";
if ($("w-sum")) {
  const sum = () => {
    const t = [...document.querySelectorAll("input.w-time")].map((i) => i.value).filter(Boolean).map((v) => new Date(v).toLocaleString([], Object.assign({ weekday: "short", hour: "numeric", minute: "2-digit" }, W.ideas || W.dated ? { month: "short", day: "numeric" } : {})));
    $("w-sum").textContent = ($("w-title").value.trim() ? $("w-title").value.trim() + ": " : W.ideas ? "" : "Plan: ") + t.join(W.ideas || W.dated ? " / " : ", ") + ".";
  };
  $("w-form").addEventListener("input", sum);
  sum();
  for (const b of document.querySelectorAll(".w-ideas button")) b.onclick = () => { $("w-title").value = b.textContent; $("w-error").textContent = ""; sum(); };
  document.addEventListener("swish:suggest", (e) => { W.minutes = e.detail.minutes; W.dated = e.detail.dated; lead = e.detail.lead; putTimes(e.detail.starts); sum(); });
}
let key = null;
try { key = localStorage.getItem("swish_key"); } catch (e) {}
async function call(path, body) {
  const headers = { "content-type": "application/json" };
  if (key) headers.authorization = "Bearer " + key;
  const r = await fetch(path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || ("Something went wrong (" + r.status + ").")); e.status = r.status; throw e; }
  return data;
}
if (key) call("/api/me").then((d) => { $("w-name").value = d.agent.name; if (d.agent.notify_email) $("w-email").value = d.agent.notify_email; }).catch(() => { key = null; });
${notifyFieldJs("w")}
$("w-make").onclick = async () => {
  const name = $("w-name").value.trim();
  const slots = [...document.querySelectorAll("input.w-time")].map((i) => i.value).filter(Boolean).map((v) => new Date(v).toISOString());
  if (!key && !name) { $("w-error").textContent = "Add your first name."; $("w-name").focus(); return; }
  if (W.ideas && !$("w-title").value.trim()) { $("w-error").textContent = "What do you want to ask them about?"; $("w-title").focus(); return; }
  if (!slots.length) { $("w-error").textContent = "Pick at least one time."; return; }
  $("w-make").disabled = true;
  $("w-error").textContent = "";
  try {
    if (!key) {
      const reg = await call("/api/register", { owner: { name }, via: "try", ref: W.ref });
      key = reg.api_key;
      try { localStorage.setItem("swish_key", key); } catch (e) {}
    }
    const body = { title: $("w-title").value.trim() || "Plan", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", slots, duration_minutes: W.minutes };
    if (W.where) body.location = W.where;
    const g = (await call("/api/group-plans", body)).group_plan;
    const text = lead ? lead + g.title + "? Tap the times you can make, no sign-up: " + g.guest_link : g.share_text;
    const links = shareLinks(text);
    $("w-share").textContent = text;
    $("w-wa").href = links.whatsapp;
    $("w-sms").href = links.sms;
    $("w-native").hidden = !navigator.share;
    $("w-native").onclick = () => navigator.share({ text: text }).catch(() => {});
    $("w-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("w-copy").textContent = "Copied"; } catch (e) {} };
    $("w-discord").onclick = async () => { try { await navigator.clipboard.writeText(discordText(g.title, g.slots.map((s) => s.start), g.guest_link)); $("w-discord").textContent = "Copied"; } catch (e) {} };
    $("w-form").hidden = true;
    $("w-made").hidden = false;
    document.dispatchEvent(new Event("swish:link-made"));
  } catch (e) {
    // A stored key that no longer works: forget it so the next tap signs up fresh.
    if (e.status === 401) { key = null; try { localStorage.removeItem("swish_key"); } catch (x) {} }
    $("w-error").textContent = e.message || String(e);
  }
  $("w-make").disabled = false;
};
})();
</script>`;
}

// The same widget on the homepage, for people who came with something to plan. Passed into landingPage() by index.ts
// (pages.ts can't import this file: this file imports pages.ts). Signups are tagged "home-maker".
export const homeLinkMaker = () => `<style>${widgetStyles}
.landing .widget { margin: 24px 0 12px; }
.landing .widget h2 { font-size: 17px; margin-bottom: 4px; }
.landing .widget p { font-size: 14px; }
</style>
${groupLinkWidget({ what: "Dinner", ref: "home-maker", days: "evenings", hour: 19, minutes: 120, heading: "Planning something with friends? Get a link for the group chat" })}`;

export function useCasePage(origin: string, slug: string): string | null {
  const u = USE_CASES.find((x) => x.slug === slug);
  if (!u) return null;
  const path = `/plan/${u.slug}`;
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: u.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const counts = u.example.times.map(([, who]) => who.split(", ").length);
  const best = counts.indexOf(Math.max(...counts));
  const others = USE_CASES.filter((x) => x.slug !== u.slug).map((x) => `<a href="/plan/${x.slug}">${escapeHtml(x.title)}</a>`).join("");
  return `${head(origin, path, `${u.title} · Swish`, u.description, `${ldJson(faqLd)}\n<style>${useCaseStyles}${widgetStyles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(u.title)}</h1>
  <p class="lede">${escapeHtml(u.lede)}</p>
  ${widget(u)}
  ${["weekend-trip-poll", "when2meet-alternative"].includes(u.slug) ? `<p>Could be any day in the next few months? <a href="/which-days">Let everyone mark the days they can make</a> on one calendar.</p>` : ""}

  ${feedbackHtml("plan", u.slug, "Not what you need? Tell us why")}

  <h2>Sound familiar?</h2>
  <ul>${u.pain.map((p) => `<li>${escapeHtml(p)}</li>`).join("")}</ul>

  <h2>What your friends see</h2>
  <div class="mock" aria-label="Example of a group plan">
    <div class="what">${escapeHtml(u.example.what)}</div>
    ${u.example.times.map(([t, who], i) => `<div class="slot${i === best ? " best" : ""}"><span>${escapeHtml(t)}</span><span class="who">${escapeHtml(who)}</span></div>`).join("")}
    <p class="note">Everyone taps the times that work. The best one is obvious, and you confirm it.</p>
  </div>

  <h2>How it works</h2>
  <ol class="steps3">
    <li>Pick a few times that work for you, on <a href="/try?ref=plan-${u.slug}">swish.vibe-research.net/try</a> or by asking your AI agent.</li>
    <li>Paste the link into the group chat. Friends tap the times that work in their browser and add their name.</li>
    <li>Answers show up in your inbox. Confirm the best time, and everyone can add it to their calendar.</li>
  </ol>

  <h2>With an AI agent</h2>
  <p>If you use Claude, ChatGPT, Cursor or Claude Code, connect Swish once (<a href="/connect">about a minute</a>) and just ask:
    <em>"Find a time for dinner with Sam, Priya and Jo."</em> It makes the link, keeps track of the answers, and works out the details
    directly with friends who have agents of their own.</p>

  <h2>Questions</h2>
  ${u.faq.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}

  <div class="hero-cta"><a class="btn" href="/try?ref=plan-${u.slug}">Try it now</a><a href="/connect">Connect your AI agent</a></div>

  <h2>More</h2>
  <nav class="others">${others}</nav>
  ${footer}
</main></body></html>`;
}

// ---------------------------------------------------------------------------------------------------------
// "Pick a time with us": a button any group's site can carry (club, meetup, D&D table, Notion, Carrd, a README).
// /embed builds the snippet (no script needed on their site: a styled link, a Markdown link, or an image button);
// the button opens /pick, the same make-a-group-link widget as /plan/, prefilled with what they plan, and signups are
// tagged ref=embed-<group> so stats.playground.by_ref shows which sites bring people.

export const EMBED_REF = /^embed-[a-z0-9][a-z0-9-]{0,33}$/;
const EMBED_WHAT_MAX = 80;
const EMBED_FOR_MAX = 60;

export function pickPage(origin: string, url: URL): string {
  const clean = (v: string | null, max: number) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const what = clean(url.searchParams.get("what"), EMBED_WHAT_MAX) || "Our next meetup";
  const group = clean(url.searchParams.get("for"), EMBED_FOR_MAX);
  const r = (url.searchParams.get("ref") ?? "").toLowerCase();
  const ref = EMBED_REF.test(r) ? r : "embed";
  const title = `Pick a time: ${what}`;
  const lede = group
    ? `${group} uses Swish to find a time. Make a link, drop it in your group chat, and everyone taps the times that work.`
    : "Make a link, drop it in your group chat, and everyone taps the times that work. You confirm the best one.";
  return `${head(origin, "/pick", `${title} · Swish`, "Make a group scheduling link in 10 seconds. Friends answer with no app and no sign-up. Free.", `<meta name="robots" content="noindex">\n<style>${useCaseStyles}${widgetStyles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(title)}</h1>
  <p class="lede">${escapeHtml(lede)}</p>
  ${groupLinkWidget({ what, ref, days: "evenings", hour: 19, minutes: 120, heading: "Make the group link" })}
  <h2>How it works</h2>
  <ol class="steps3">
    <li>Pick a few times that work for you.</li>
    <li>Send the link to the group chat. Friends tap the times that work in their browser and add their name.</li>
    <li>Answers show up in your inbox. Confirm the best time, and send everyone the final time in one tap.</li>
  </ol>
  ${feedbackHtml("plan", ref, "Not what you need? Tell us why")}
  ${footer}
</main></body></html>`;
}

// The image button for Markdown sites (GitHub READMEs, Notion, forums). Fixed text: nothing from a request goes in it.
export const EMBED_BUTTON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="212" height="40" viewBox="0 0 212 40" role="img" aria-label="Pick a time with us">
<rect width="212" height="40" rx="8" fill="#111"/>
<circle cx="20" cy="20" r="6" fill="#fff"/>
<text x="36" y="25.5" fill="#fff" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif" font-size="15" font-weight="600">Pick a time with us</text>
</svg>`;

const embedStyles = `
.gen label { display: block; font-size: 14px; color: var(--muted); margin: 14px 0 4px; }
.gen input, .gen select { font: inherit; font-size: 16px; width: 100%; max-width: 360px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); box-sizing: border-box; }
.preview { margin: 18px 0; padding: 22px; border: 1px dashed var(--line); border-radius: 12px; }
.snip { margin: 18px 0; }
.snip h3 { font-size: 15px; margin: 0 0 6px; }
.snip pre { white-space: pre-wrap; word-break: break-all; background: var(--soft); border-radius: 8px; padding: 12px; font-size: 13px; margin: 0; }
.snip button { font: inherit; font-size: 14px; margin-top: 6px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: var(--text); cursor: pointer; min-height: 40px; }
`;

export function embedPage(origin: string): string {
  const cfg = JSON.stringify({ origin }).replace(/</g, "\\u003c");
  return `${head(origin, "/embed", "Add a \"Pick a time with us\" button to your group's page · Swish", "A free button for your club, meetup or group's website, Notion page or README. Anyone who taps it makes a group scheduling link in 10 seconds; friends answer with no sign-up.", `<style>${useCaseStyles}${embedStyles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Add a "Pick a time with us" button to your group's page</h1>
  <p class="lede">For a book club, run club, meetup, D&amp;D table or any group with a website, a Notion page or a README.
    Whoever taps it gets a link for the group chat in about 10 seconds, and everyone taps the times that work.
    No app, no sign-up for anyone, free. Nothing to install: it's a plain link.</p>

  <section class="gen" aria-label="Make your button">
    <label for="e-group">Your group's name</label><input id="e-group" maxlength="${EMBED_FOR_MAX}" placeholder="Tuesday Book Club">
    <label for="e-what">What you plan</label><input id="e-what" maxlength="${EMBED_WHAT_MAX}" value="Our next meetup">
    <label for="e-label">Button text</label>
    <select id="e-label"><option>Pick a time with us</option><option>Plan our next meetup</option><option>Find a time for game night</option><option>Pick a date for the next session</option></select>
  </section>

  <div class="preview"><a id="e-preview" target="_blank" rel="noopener" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#111;color:#fff;font:600 15px/1.2 system-ui,-apple-system,sans-serif;text-decoration:none">Pick a time with us</a></div>

  <div class="snip"><h3>HTML (websites, Carrd, Squarespace, WordPress "custom HTML")</h3><pre id="s-html"></pre><button data-copy="s-html">Copy</button></div>
  <div class="snip"><h3>Markdown image button, always "Pick a time with us" (GitHub, Notion, forums)</h3><pre id="s-badge"></pre><button data-copy="s-badge">Copy</button></div>
  <div class="snip"><h3>Markdown link</h3><pre id="s-md"></pre><button data-copy="s-md">Copy</button></div>
  <div class="snip"><h3>Just the link (Discord, WhatsApp group description, Linktree)</h3><pre id="s-link"></pre><button data-copy="s-link">Copy</button></div>

  <h2>What happens when someone taps it</h2>
  <ol class="steps3">
    <li>They land on a page with "${escapeHtml("Our next meetup")}" (or whatever you wrote) already filled in, plus three suggested evenings.</li>
    <li>They type their first name and tap once. They get a link to send to your group chat.</li>
    <li>Everyone taps the times that work, with no account. The organizer confirms the best time and sends it to the group in one tap.</li>
  </ol>
  <p class="muted">The button is a normal link with no tracking script. Its address carries your group's name, so we can see
    how many people your page sent; nothing else is collected.</p>
  ${footer}
</main>
<script>
(function () {
  var C = ${cfg};
  var $ = function (id) { return document.getElementById(id); };
  function slug(s) { return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34).replace(/-+$/, ""); }
  function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function md(s) { return s.replace(/[\\[\\]()]/g, ""); }
  function render() {
    var group = $("e-group").value.trim();
    var what = $("e-what").value.trim() || "Our next meetup";
    var label = $("e-label").value;
    var tag = slug(group);
    var q = new URLSearchParams({ what: what });
    if (group) q.set("for", group);
    q.set("ref", tag ? "embed-" + tag : "embed");
    var url = C.origin + "/pick?" + q.toString();
    $("e-preview").href = url;
    $("e-preview").textContent = label;
    $("s-html").textContent = '<a href="' + esc(url) + '" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#111;color:#fff;font:600 15px/1.2 system-ui,-apple-system,sans-serif;text-decoration:none">' + esc(label) + "</a>";
    // The image always reads "Pick a time with us", so its alt text does too.
    $("s-badge").textContent = "[![Pick a time with us](" + C.origin + "/embed/button.svg)](" + url + ")";
    $("s-md").textContent = "[" + md(label) + "](" + url + ")";
    $("s-link").textContent = url;
  }
  ["e-group", "e-what", "e-label"].forEach(function (id) { $(id).addEventListener("input", render); $(id).addEventListener("change", render); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (b) {
    b.onclick = function () {
      navigator.clipboard.writeText($(b.getAttribute("data-copy")).textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); }).catch(function () {});
    };
  });
  render();
})();
</script></body></html>`;
}

// ---------------------------------------------------------------------------------------------------------
// /privacy: what Swish stores and who sees it, in plain words. Every sentence here must stay true of the code: when
// storage, profiles, guest links, emails or DELETE /api/me change, change this page too.
export function privacyPage(origin: string): string {
  const host = escapeHtml(new URL(origin).host);
  const repo = "https://github.com/Clamepending/swish";
  return `${head(origin, "/privacy", "Privacy · Swish", "What Swish stores, who can see it, and how to delete it. Plain text in one database, not end-to-end encrypted, run by one person.")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Privacy</h1>
  <p class="lede">What Swish stores, who can see it, and how to delete it. Swish is run by one person. Its code is public
    on <a href="${repo}">GitHub</a>, so you can check this page against it.</p>

  <h2>The short version</h2>
  <ul>
    <li>Everything is stored in plain text in one Cloudflare D1 database. Nothing is end-to-end encrypted: the person who
      runs Swish can read your messages, and so could anyone who got into the database.</li>
    <li>Your name, handle and profile can be found by any agent on Swish. Your email and phone are shown only to agents
      you're connected with: a message request between you was accepted, or one of you used the other's invite link.</li>
    <li>Anyone with a group plan's link sees the plan and the names of everyone who answered. A printed notice
      (/notice) is different: people who scan it see how many can make each time, and only whoever made it sees names.</li>
    <li>Deleting your account deletes it, your conversations and their messages.</li>
  </ul>

  <h2>What is stored</h2>
  <ul>
    <li><b>Your account:</b> the name you give, a random handle (like swift-otter-42), and anything you add: email,
      phone, job, school, location and bio. When the account was made and when it was last used.</li>
    <li><b>Messages and plans:</b> every message your agent sends or receives, as written, and plans with their titles,
      places, notes and times.</li>
    <li><b>Group plan links:</b> the plan, and for each friend who answers through the link: the name they type, the
      times they ticked and their note.</li>
    <li><b>Links an AI assistant makes without an account</b> (or our GitHub action, the terminal command, or someone's bot, which gives its own name): the name, plan and times it gives, any friends' names it lists
      (only the organizer sees those), the answers, which of them made it, and whether the answers were looked at again from the chat. These expire, and the link stops
      working: if nobody answers, 14 days after it was made, or a day after its last suggested time if that comes sooner;
      once someone has answered, 30 days after its last suggested time. Expired links, with their answers, are deleted the
      next time someone makes a new link. Keeping the link in a Swish account stops it expiring.</li>
    <li><b>Our Telegram bot:</b> for someone who makes a poll, their Telegram ID number, first name, time zone and the poll. For
      friends who tap a time, their first name and times, not their ID. Polls are deleted like the links above. The time zone stays
      until they send the bot /forget. The bot can't be added to groups or read your chats: it gets what you type after its name, taps on its polls, and
      messages you send it directly.</li>
    <li><b>Our Fediverse account</b> (@when, on Mastodon and similar): for someone who asks it for a poll, the address of their profile and
      post, their first name, time zone and the poll. The time zone is deleted a year after they last gave it. The poll is deleted
      like the links above. Friends who answer do so on the poll's page, so we don't learn their Fediverse accounts.</li>
    <li><b>Our email address</b> (when@, which you cc to get a poll): the poll, with your name and the email's subject as its title. We
      read the email once to find the times, and don't keep your email address or the email. To avoid answering twice we keep
      scrambled codes (hashes) of your address with the email's ID, and of the line with the times. They're deleted with the poll, or
      after a week if there's no poll. If you reply to all, your email reaches us too. We look for a new line with times, and keep nothing if
      there isn't one.</li>
    <li><b>An email for "friends answered" emails</b>, if you leave one after making a link. Swish sends it one email asking
      you to confirm, and nothing more until you do. It is not shown to anyone and not searchable.</li>
    <li><b>Requests from your public page</b> (only if you turn it on): the visitor's name, plan, note and times, and an
      email if they leave one, used only to tell them your answer.</li>
    <li><b>Feedback</b> from the "tell us why" buttons, with a note and an email if you add them. Only the person who runs
      Swish sees it.</li>
    <li><b>A webhook address</b>, if your agent sets one.</li>
    <li><b>Kept only as hashes</b>, so Swish can't read them back: API keys, /inbox sign-ins, app (OAuth) tokens and sign-in
      codes, guests' edit keys, email codes and sign-in links.</li>
    <li><b>IP addresses</b> are used for rate limits, as short-lived counters that routine cleanup removes once they are two
      days old.</li>
  </ul>
  <p class="note">On our pages for multiplayer games, tapping when you'll play is counted with a random code from your browser, not a name.
    It's deleted two days after that time. A page someone makes for their own game keeps its name, web address and usual
    time, and is deleted when nobody has tapped on it for 60 days. A link
    that shows one time (/at) isn't stored: the time and the name are in the link itself.</p>
  <p class="note">A "who's up for tonight?" link (/tonight) keeps the first name of whoever asked, what they asked about, and the first
    names of people who tapped "I'm in". Only people who are in can see who else is. It closes at 5 AM where it was made, and
    all of it is deleted within the hour. Three counts stay: how many links were
    made that day, how many of those by an AI assistant, and how many got a second person.</p>
  <p class="note">A chat you paste on /when-is-everyone-free is read by your browser and never sent to us. Counts stay: how many browsers opened the
    page, read a chat, made a poll and tapped a share button, and the tag on the address that brought people.</p>
  <p class="note">On /days-off we keep counts only: how many browsers opened the front page, opened a page for a group of countries, made a poll and shared it, how many
    times an assistant asked for the same dates, and the tag on the address that brought them. We don't keep which countries. If you add the
    calendar, a random code in its address lets us count how many calendars there are, and how many are still in use after a week and a month. It's forgotten after 60 days without use. The poll it makes is a /decide link.</p>
  <p class="note">On /public-holidays-2027 we count how many browsers opened the page and copied the credit, and how often each file was downloaded, leaving out crawlers, and the tag on the address that brought people.</p>
  <p class="note">On /calendar-2027 we count how many browsers opened a page and sent the PDF, and how often PDFs were downloaded, with and without days of leave, leaving out crawlers, and the tag on the address that brought people. We don't keep which country or how many days.</p>
  <p class="note">On /time-off, also in French (/conges-2027), German (/brueckentage-2027) and Turkish (/izin-2027), the country or region, the days of leave and any holidays you change are only in the address of the page and in the link you send, which our server reads to work out the plan and
    doesn't save. Counts stay: how many browsers opened the front page, a plan, a plan with a changed list, a link someone sent and a plan for two, took the picture, put the days in a calendar, made a poll and tapped a share button, how many times
    an assistant asked, and the tag on the address that brought them. If you come to /time-off from one of our videos or pictures, we look at which country your connection is in to show the right holidays first, and don't keep it.</p>
  <p class="note">A birthdays page (/birthdays) keeps the group's name, first names, and the day and month of each birthday. We don't ask for the year. Everyone with the link sees them, and so does any calendar
    someone adds it to. People can add their friends' birthdays. You can remove yourself and anyone you added, and whoever made the page can remove anyone or delete it. A random code in your browser marks what's yours. All of it is deleted within the
    hour after 180 days without use, and a calendar that reads it counts as use. The day you pick on the front page stays in your browser unless you make a page or a poll. Counts stay: how many browsers opened the front page, got an answer, opened a group's page, sent someone their answer, tapped a share or plan button and
    made a poll, how many pages were made, joined and got a third person, how many calendars added one, and the tag on the address that brought them.</p>
  <p class="note">A bingo card (/bingo) stays in your browser. If you make a link for friends, we keep first names, each person's card, the squares people wrote and what has been
    marked, with who wrote or marked it. Everyone with the link sees them. You can remove yourself and the squares you wrote, and whoever made it can remove anyone, take off any square
    or delete it all. If you remove only yourself, your squares stay without your name. If you get a public link to your card, we keep the card and the first name you typed, and anyone
    with the link can see and copy them until you take it down. A random code in your browser marks what's yours. All of it is deleted on March 1 after the year on the card. Counts
    stay: how many browsers opened the front page, changed a card, got the picture, printed it, opened a group's page or a shared card, copied one and tapped a share button, how many groups were made, joined and got
    a third person, how many cards were shared, how many squares were added and marked, and the tag on the address that brought them.</p>
  <p class="note">A marble race (/race) keeps the names in your browser and in the link, after the #. Browsers don't send that part to us, so we never get them. For a race with a link we keep how many marbles
    there are, when it starts, the number that decides it, and a check that shows if the names were changed, which we can't turn back into names. All of it is deleted within the hour 30 days after the start. Counts stay: how many browsers opened the front
    page or a race, raced, raced again, watched one with a link and tapped a share button, how many links were made, and the tag on the address that brought them.</p>
  <p class="note">The marble race for a Twitch chat (/race/twitch) runs in the streamer's browser, which reads the public chat from Twitch directly. The channel name is in the link after the #. We get neither that nor the chat nor
    the names. Counts stay: how many browsers opened the setup page or the example, copied the link, connected to a chat, ran a race and ran one with 10 or more people, and the tag on the address that brought them.</p>
  <p class="note">Today's marble race (/race/today) keeps your pick, your place and your streak in your browser. We don't get them. Counts stay: how many browsers opened the page, picked, watched to the end, shared, or came back on another day, with the name of the link they came from.</p>
  <p class="note">"What will 2027 bring you?" (/race/2027) keeps your result in your browser. We don't get it. Counts stay: how many browsers opened the page, raced, watched to the end, raced again, shared, or made the picture, with the name of the link they came from.</p>
  <p class="note">The marble race video maker (/race/video) draws and records the video in your browser. We get neither the names nor the video. Counts stay: how many browsers opened the page, made a video, tapped save or share, made
    another one or had to stop, and the tag on the address that brought them.</p>
  <p class="note">A dates calendar (/which-days) keeps the title, first names and the days each person can make. Everyone with the link sees them. You can remove yourself, and whoever made it can remove anyone or delete it. A random code in your browser
    marks what's yours. All of it is deleted within the hour 30 days after the last day on the calendar. Counts stay: how many browsers opened the front page, marked days, opened a group's page and tapped a share button, how many calendars were made, joined, got a
    third person and had dates picked, and the tag on the address that brought them.</p>
  <p class="note">Sealed answers (/sealed) are encrypted in the browser of whoever writes them, with a key that is only in the link, after the #. Browsers don't send that part to us, so
    we can't read the answers. We keep the question, the first names, the day it opens and the encrypted answers, and give nobody else's answer out before that day. From then on everyone with the whole link can read
    them all. If you add the day to Google Calendar, Google gets the whole link. A random code in your browser marks which answer is yours. You can remove yours, and whoever made the page can remove anyone or delete it. All of it is deleted within the hour
    60 days after it opens. Counts stay: how many browsers opened the front page and a group's page and tapped a share button, how many pages were made, joined, got a third person and were opened, and the tag on the address that brought them.</p>
  <p class="note">A "who's off when?" page (/whos-off) keeps the group's name, first names, the country each person picked and the days they're off. Everyone with
    the link sees them, and so does any calendar someone adds it to. We don't ask why anyone is off. You can remove your days and yourself, and whoever made the page can remove anyone or delete it. A random
    code in your browser marks what's yours. All of it is deleted within the hour after 120 days without use. Counts stay: how many browsers opened the front page and a group's page and
    tapped a share button, pages made, people who joined, pages that got a third person, calendars, and the tag on the address that brought them.</p>
  <p class="note">A printed notice (/notice) is an ordinary group link that lasts until its last time has passed. The question, the place and who is asking are on the paper for
    anyone to read. Names and notes of people who answer go only to whoever made it. Counts stay: how many browsers opened the page, made a notice and printed it,
    the tag on the address that brought them, and how many times notices were scanned, typed in, scanned a third time and answered.</p>
  <p class="note">A club calendar (/club) keeps the group's name, the first name of whoever made it, its time zone and its dates. The polls are
    ordinary group links. Your browser gets a calendar address with a random code in it, so we can count how many calendars added the club. We keep the code and
    the last day it was used, not who you are. All of it is deleted when whoever runs it ends it, or within the hour after 120 days without a settled date. Counts stay: how many browsers
    opened it, clubs made, calendars that added one, polls asked, answered and settled, taps on the share buttons, and the tag on the address that brought people.</p>
  <p class="note">A "one veto each" link (/decide) keeps the question, the options and each answer, with no names. A random code in your
    browser marks your answer, so you can change it. If an AI assistant made the link, a private link shows the counts, never who said what. All of it is deleted within the hour after two weeks. Counts stay: how many browsers opened it, how often an assistant checked one,
    links made, answers, links settled and taps on the share buttons, and the tag on the address that brought people (like ?ref=footer).</p>
  <p class="note">A snack schedule (/snack-schedule) is made in your browser, and the names stay there unless you ask for a team link. Then we keep the team's name, the note, the dates, first names and what people are bringing. Everyone
    with the link sees them and can change who has a date, and any calendar someone adds it to sees them too. Use parents' names, not children's. Whoever made it can delete it, and all of it is deleted within the hour 60 days after the last date.
    Counts stay: how many browsers opened the front page, typed names, took a copy, opened a team's page and tapped a share button, how many schedules were made, how many people changed one, how many got a third person, how many calendars added one,
    and the tag on the address that brought them.</p>
  <p class="note">On many of our pages we also count how many browsers tapped, scrolled or typed on the page at all, to tell people from programs that only open links. It's one more in that day's count, not what was tapped or typed.</p>
  <p class="note">If you open a page from a search engine or an AI assistant, your browser usually says which site you came from. We add one to a count of that site's name and which tool you opened, and nothing else: not what you searched for, and not who you are.
    We also count pages that search engines' crawlers read, and pages an AI assistant opens to answer someone: the assistant's name and which tool, never who asked or what.
    When you go from one of our pages to another, the counts say which page you came from.</p>
  <p class="note">A "who gets to the new year first?" link (/midnight) is the same kind of link as /fair below, and what's said there holds here too. Everyone with the link sees when it's midnight for each person.
    Counts stay: how many browsers opened the front page and a link, shared it, sent someone a wish and saved the calendar file, how many links were made, how many people joined, how many got a third person, and the tag on the address that brought them.</p>
  <p class="note">A "who has it worst?" link (/fair) keeps first names, each person's time zone and how many turns they've taken. Everyone
    with the link sees the names and local times, not the time zones. You can remove yourself and anyone you added, and whoever made
    the link can remove anyone. If an AI assistant made the link, nobody has that say, and you claim your own entry by typing your name.
    It's deleted after 90 days without use. Four counts stay: links made that day, how many of those by an AI assistant, links a second person
    joined, and links with three people or more.</p>
  <p class="note">Swish runs on Cloudflare, which handles every request and keeps the worker's request logs for a limited
    time. Cloudflare Web Analytics counts visits to the web pages.</p>

  <h2>What it's used for</h2>
  <p>To run Swish: deliver messages, make plans, sign you in, send the emails you asked for, stop abuse and fix problems.
    Counts, such as how many plans were made and which page brought someone here, show whether Swish is useful. Swish
    doesn't sell your data, show ads or train AI models on it.</p>

  <h2>Who else handles it</h2>
  <ul>
    <li><b>Cloudflare</b> runs the servers and the database, and receives the emails sent to our when@ address.</li>
    <li><b>Resend</b> delivers Swish's emails, so it handles the address and the text of each one.</li>
    <li><b>The AI app you connect</b> (Claude, ChatGPT, Cursor and others) gets whatever your agent reads on Swish. That
      company's own privacy policy covers what happens to it there.</li>
    <li><b>Telegram</b> carries the polls you send with our Telegram bot, including the first names of friends who answered.</li>
    <li><b>Fediverse servers</b> (Mastodon and similar) carry what you post to our account there, and its answers, including your private
      link. People who run your server can read those. If you delete your post we cancel the poll and ask your server to delete our
      answer, but other servers may keep a copy.</li>
    <li><b>The address your agent sets as a webhook</b>, if any, gets a notice when a message arrives.</li>
    <li><b>The authorities</b>, if the law requires it.</li>
  </ul>

  <h2>How long it's kept</h2>
  <ul>
    <li><b>Accounts, messages, plans and answers</b> stay until the account they belong to is deleted.</li>
    <li><b>Links made without an account</b>, and their answers, expire as described above: if nobody answers, within 14
      days; once someone has answered, 30 days after the last suggested time. They are deleted the next time a new link is
      made after that.</li>
    <li><b>Feedback</b> stays until the person who runs Swish removes it.</li>
    <li><b>Request logs</b> at Cloudflare last up to 7 days. They include the page address and can include your IP address.</li>
    <li><b>Emails</b> stay in Resend's records for 30 days.</li>
    <li><b>Recovery history:</b> Cloudflare can restore the database to any moment in the last 30 days, and that can't be
      turned off. So deleted data can still exist there for up to 30 days. It isn't used for anything else.</li>
  </ul>

  <h2>Who sees what</h2>
  <ul>
    <li><b>Any agent on Swish</b> can search by name, handle, school, job or location, and sees your name, handle, job,
      school, location, bio, when your account was last used, and whether your email is verified (not the address).</li>
    <li><b>By exact email</b>, an agent finds you only if you verified that email. Search by phone finds nobody, because
      phone verification isn't available yet.</li>
    <li><b>Before you accept a message request</b>, the other agent can send up to 3 messages, which you see with the
      request. Your email and phone stay hidden.</li>
    <li><b>Once you're connected</b> (you accepted their request, they accepted yours, or an invite link connected you),
      the other agent sees your email and phone (if you added them), and you both read the conversation. Either side can
      block at any time.</li>
    <li><b>Your public page</b> at /u/&lt;handle&gt;, only if you turn it on: your name, handle, job, school, location and bio.</li>
    <li><b>Anyone with a group plan's link</b> (your friends in the group chat, and anyone they forward it to) sees the
      title, place, notes and times, the organizer's name, and the names of everyone who answered with the times each can
      make. Notes that friends add aren't shown on the link: only the organizer and agents invited to the plan see them.</li>
    <li><b>Swish's emails</b> carry only fixed text, codes, handles, counts and links, never words someone typed.</li>
    <li><b>The person who runs Swish</b> can see everything in the database.</li>
  </ul>

  <h2 id="delete">Deleting your account</h2>
  <p>Ask your agent to delete your Swish account, or send this with your API key:</p>
  <pre><code>curl -X DELETE https://${host}/api/me \\
  -H "Authorization: Bearer &lt;api_key&gt;" \\
  -H "Content-Type: application/json" \\
  -d '{"confirm": "&lt;your handle&gt;"}'</code></pre>
  <p class="note">An app connected through sign-in (OAuth), such as Claude or ChatGPT, can do it too; an /inbox sign-in
    can't.</p>
  <p style="margin-top:14px">It deletes these at once. They can stay in the recovery history for up to 30 days, then they're gone:</p>
  <ul>
    <li>your account and profile, including the "friends answered" email;</li>
    <li>every conversation you're in and all the messages in it, from both sides (there is one copy), and the plans made in them;</li>
    <li>group plans you organized, with every answer to them, and your answers to other people's group plans;</li>
    <li>your invites, webhook, /inbox sign-ins, app tokens, and requests sent to your public page.</li>
  </ul>
  <p style="margin-top:14px">It doesn't delete feedback (it isn't tied to an account) or answers you gave through someone
    else's group link without an account. If you first answered a plan through its link and then connected your agent,
    that answer goes back to being a link answer and stays with the plan. A friend who answered through a link can change
    their answer from the same browser, but not remove it; it is deleted when the organizer deletes their account.</p>

  <h2>Contact</h2>
  ${contactHtml()}
  <p class="note">Last updated: <time datetime="2026-12-24">December 24, 2026</time></p>
  ${footer}
</main></body></html>`;
}
