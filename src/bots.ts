// /bots: how to add a poll to your own Discord, Telegram or other bot. The page is docs/bots.md, shown as HTML here, as it is at
// /bots.md, and read from the repository by documentation indexes such as Context7. test/bots.test.mjs runs its examples.
import doc from "../docs/bots.md";
import { footer, head } from "./guides";
import { escapeHtml } from "./pages";

export const botsMarkdown = doc;

// A poll made by someone's bot: a person typed the command. See "Name your bot" in docs/bots.md.
export const isBotClient = (client: string | null) => !!client?.startsWith("bot-");

// Just the Markdown that docs/bots.md uses. It's our own file, so this isn't a general or a safe-for-strangers renderer.
const inline = (s: string) => escapeHtml(s).split(/(`[^`]+`)/).map((x) => (x.startsWith("`") ? `<code>${x.slice(1, -1)}</code>` : x)).join("")
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
function html(md: string): string {
  return md.trim().split(/(^```\w*\n[\s\S]*?\n```$)/m).map((part) => {
    const code = part.match(/^```\w*\n([\s\S]*)\n```$/);
    if (code) return `<pre><code>${escapeHtml(code[1])}</code></pre>`;
    return part.trim().split(/\n{2,}/).filter(Boolean).map((b) => {
      const h = b.match(/^(#{1,2}) (.+)$/);
      if (h) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      if (b.startsWith("- ")) return `<ul>${b.split("\n").map((l) => `<li>${inline(l.slice(2))}</li>`).join("")}</ul>`;
      return `<p>${inline(b)}</p>`;
    }).join("\n");
  }).join("\n");
}

export function botsPage(origin: string): string {
  return `${head(origin, "/bots", "Add a scheduling poll to your Discord or Telegram bot \u00b7 Swish", "A free API with no key: your bot sends a plan and a few times, and gets a link where people tap the times they can make. Short, tested examples for discord.js, grammY and the shell.", `<link rel="alternate" type="text/markdown" href="${origin}/bots.md">
<style>main { max-width: 720px; } pre { max-width: 100%; margin: 0 0 12px; } p, li { overflow-wrap: anywhere; } main > p { margin: 0 0 12px; }</style>`)}
<body><main>
  <a class="brand" href="/">Swish</a>
  ${html(doc)}
  ${footer}
</main></body></html>`;
}
