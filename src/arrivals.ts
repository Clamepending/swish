// Did anyone find us? For one page opened: which search engine or assistant it was opened from, which crawler read it for a search ("crawl"),
// or which assistant opened it because somebody asked it something ("asked"), which is the nearest thing to a visitor.
// Only the name of the site and which tool, never the words searched for or the rest of an address. No imports: tests run it as it is.

const SEARCH: [string, RegExp][] = [
  ["google", /^(www\.)?google\.(com?\.)?[a-z]{2,3}$/], ["bing", /^([a-z]+\.)?bing\.com$/], ["duckduckgo", /^(html\.|lite\.)?duckduckgo\.com$/], ["yahoo", /(^|\.)search\.yahoo\.(com|co\.jp)$/],
  ["ecosia", /^www\.ecosia\.org$/], ["brave", /^search\.brave\.com$/], ["startpage", /^(www\.)?startpage\.com$/], ["qwant", /^(www\.)?qwant\.com$/], ["kagi", /^kagi\.com$/], ["yandex", /^(www\.)?(yandex\.[a-z.]{2,6}|ya\.ru)$/], ["baidu", /^(www\.|m\.)?baidu\.com$/], ["naver", /^(m\.)?search\.naver\.com$/],
];
const ASSISTANT: [string, RegExp][] = [
  ["chatgpt", /^(chatgpt\.com|chat\.openai\.com)$/], ["claude", /^claude\.ai$/], ["perplexity", /^(www\.)?perplexity\.ai$/], ["gemini", /^gemini\.google\.com$/], ["copilot", /^copilot\.microsoft\.com$/],
];
// What Cloudflare calls the crawlers it has checked, in its older list and its newer one.
const KINDS: Record<string, "crawl" | "asked"> = { "Search Engine Crawler": "crawl", "AI Search": "crawl", Search: "crawl", "AI Assistant": "asked", Agent: "asked" };
// The name one gives itself, such as Googlebot or ChatGPT-User. Cut so that name and tool fit in a tag of 40 letters.
const named = (agent: string) => (agent.match(/[a-z][a-z-]*(?:bot|spider|crawler|-user)(?![a-z])|\byeti\b/i)?.[0] ?? "other").toLowerCase().slice(0, 15);

export function arrival(v: { path: string; referer: string | null; agent: string; category: unknown }): { step: "search" | "assistant" | "crawl" | "asked"; ref: string } | null {
  const first = (v.path.split("/")[1] ?? "").replace(/\.(txt|md)$/, ""), section = first === "" ? "home" : /^[a-z][a-z0-9-]{0,23}$/.test(first) ? first : "other";
  // Anyone can call itself Googlebot. Cloudflare checks the network it comes from, and says so in the category.
  const kind = typeof v.category === "string" && Object.hasOwn(KINDS, v.category) ? KINDS[v.category] : undefined;
  if (kind) return { step: kind, ref: `${named(v.agent)}-${section}` };
  let host = "";
  try { host = new URL(v.referer ?? "").hostname; } catch { return null; }
  const from = (list: [string, RegExp][]) => list.find(([, re]) => re.test(host))?.[0], assistant = from(ASSISTANT), search = from(SEARCH);
  return assistant ? { step: "assistant", ref: `${assistant}-${section}` } : search ? { step: "search", ref: `${search}-${section}` } : null;
}
