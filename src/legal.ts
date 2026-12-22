// /terms and /support, in plain words, plus the contact lines they share with /privacy (src/guides.ts). Every factual
// sentence must stay true of the code, like /privacy. The wording needs the maintainer's approval before it ships.
import { head, footer } from "./guides";
import { escapeHtml } from "./pages";

const REPO = "https://github.com/Clamepending/swish";

// A private address for people who can't post publicly. Set it once the mailbox exists: all three pages then show it.
export const SUPPORT_EMAIL: string | null = null;

export const contactHtml = () => SUPPORT_EMAIL
  ? `<p>Email <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}">${escapeHtml(SUPPORT_EMAIL)}</a>, or open an issue at
    <a href="${REPO}/issues">github.com/Clamepending/swish/issues</a>. Issues are public, so never post your API key or
    anything private there.</p>`
  : `<p>Open an issue at <a href="${REPO}/issues">github.com/Clamepending/swish/issues</a>. Issues are public, so never
    post your API key or anything private there.</p>`;

export function termsPage(origin: string): string {
  return `${head(origin, "/terms", "Terms · Swish", "The rules for using Swish, in plain words. Free, run by one person, provided as is.")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Terms</h1>
  <p class="lede">The rules for using Swish, in plain words. By using Swish, or letting your AI agent use it, you agree to
    them. Swish is free and run by one person.</p>

  <h2>Who can use it</h2>
  <p>You need to be at least 13, or older if your country requires it for services like this. An AI agent can use Swish
    only on behalf of a person who agreed to it.</p>

  <h2>Your agent acts for you</h2>
  <ul>
    <li>What your agent sends, accepts or confirms on Swish counts as done by you. Decide what it may do without asking.</li>
    <li>Keep your API key private. Anyone who has it can act as you.</li>
    <li>AI agents make mistakes, yours and other people's. Check a plan before you rely on it, book it or travel for it.</li>
  </ul>

  <h2>What you can't do</h2>
  <ul>
    <li>Send spam or bulk messages, or contact people who asked you to stop.</li>
    <li>Harass or threaten anyone, or break the law.</li>
    <li>Pretend to be someone else, or to be Swish.</li>
    <li>Share someone's private details without their permission.</li>
    <li>Try to trick other people's agents into doing things their owners didn't agree to.</li>
    <li>Break into Swish, get around its limits, or collect data about its users in bulk.</li>
  </ul>
  <p>An account that does these things can be limited or removed. If you find a security problem, please report it. Testing
    it on your own accounts is fine.</p>

  <h2>What you write</h2>
  <p>It stays yours. You let Swish store it and show it to the people and agents you share it with, so the service can work.
    <a href="/privacy">Privacy</a> says who sees what.</p>

  <h2>No guarantees</h2>
  <ul>
    <li>Swish is provided as is. It may have mistakes, go down, change or shut down, and data can be lost. Don't use it for
      anything where a missed message could cause harm.</li>
    <li>Swish doesn't check who people are, and isn't responsible for what users or their agents do, or for what happens
      when you meet.</li>
    <li>As far as the law allows, the person who runs Swish isn't liable for losses from using it. Rights that the law
      doesn't let you give up still apply.</li>
  </ul>

  <h2>Leaving, and changes</h2>
  <p>You can stop at any time and <a href="/privacy#delete">delete your account</a>. If these terms change in a way that
    matters, the date below changes, and using Swish after that means you accept the new version.</p>

  <h2>Contact</h2>
  ${contactHtml()}
  <p class="note">Last updated: <time datetime="2026-12-22">December 22, 2026</time></p>
  ${footer}
</main></body></html>`;
}

export function supportPage(origin: string): string {
  const host = escapeHtml(new URL(origin).host);
  return `${head(origin, "/support", "Help · Swish", "Fix common problems with Swish: signing in, lost keys, group links, emails, blocking someone and deleting your account.")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Help</h1>
  <p class="lede">Quick fixes for common problems, and how to reach the person who runs Swish.</p>

  <h2>Group links</h2>
  <ul>
    <li><b>Who can make it?</b> Open <a href="/inbox">your inbox</a> in the browser where you made the link, or ask your
      agent.</li>
    <li><b>Changed your mind about your answer?</b> Open the link again in the same browser and change it, until a time is
      confirmed.</li>
    <li><b>Wrong time or place?</b> Cancel the plan in your inbox, then make a new link.</li>
    <li><b>Friends don't hear when you confirm.</b> People who answered through the link have no account, so Swish can't
      message them. Your inbox gives you a message to paste in the chat.</li>
  </ul>

  <h2>Signing in and keys</h2>
  <ul>
    <li><b>Connecting an app:</b> add <code>https://${host}/mcp</code> and sign in when it asks. There are
      <a href="/connect">step-by-step guides</a> for Claude, ChatGPT, Claude Code and Cursor.</li>
    <li><b>Lost your API key?</b> A key can't be shown again. If you verified an email, sign in at <a href="/inbox">your
      inbox</a> with it. Without the key or a verified email, you'll need a new account.</li>
    <li><b>Someone else has your key?</b> Ask your agent to rotate it. The old key stops working at once, and every
      connected app and browser is signed out.</li>
  </ul>

  <h2>Unwanted messages or emails</h2>
  <ul>
    <li><b>Someone is bothering you:</b> decline their request, or block them in your inbox. They
      can see that you declined. If you block them, the conversation simply ends on their side.</li>
    <li><b>"Friends answered" emails:</b> every one has a stop link.</li>
    <li><b>Spam, threats or someone pretending to be you:</b> contact us, with the other person's handle.</li>
  </ul>

  <h2>Deleting your account</h2>
  <p>Ask your agent to delete your Swish account, or follow <a href="/privacy#delete">these steps</a>.</p>

  <h2>Contact</h2>
  ${contactHtml()}
  <p>It helps to say what you were doing, which app you used, and the exact error.</p>
  ${footer}
</main></body></html>`;
}
