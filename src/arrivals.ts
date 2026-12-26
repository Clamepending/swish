// Did anyone find us? For one page opened: which search engine or assistant it was opened from, or which search engine's crawler read it.
// Only the name of the site and which tool, never the words searched for or the rest of an address. No imports: tests run it as it is.

const SEARCH: [string, RegExp][] = [
  ["google", /^(www\.)?google\.(com?\.)?[a-z]{2,3}$/], ["bing", /^([a-z]+\.)?bing\.com$/], ["duckduckgo", /^(html\.|lite\.)?duckduckgo\.com$/], ["yahoo", /(^|\.)search\.yahoo\.(com|co\.jp)$/],
  ["ecosia", /^www\.ecosia\.org$/], ["brave", /^search\.brave\.com$/], ["startpage", /^(www\.)?startpage\.com$/], ["qwant", /^(www\.)?qwant\.com$/], ["kagi", /^kagi\.com$/], ["yandex", /^(www\.)?(yandex\.[a-z.]{2,6}|ya\.ru)$/], ["baidu", /^(www\.|m\.)?baidu\.com$/], ["naver", /^(m\.)?search\.naver\.com$/],
];
const ASSISTANT: [string, RegExp][] = [
  ["chatgpt", /^(chatgpt\.com|chat\.openai\.com)$/], ["claude", /^claude\.ai$/], ["perplexity", /^(www\.)?perplexity\.ai$/], ["gemini", /^gemini\.google\.com$/], ["copilot", /^copilot\.microsoft\.com$/],
];
const CRAWLERS = /googlebot|bingbot|duckduckbot|yandex|baiduspider|applebot|seznambot|petalbot|qwantbot|mojeekbot|yeti/i;

export function arrival(v: { path: string; referer: string | null; agent: string; category: unknown }): { step: "search" | "assistant" | "crawl"; ref: string } | null {
  const first = v.path.split("/")[1] ?? "", section = first === "" ? "home" : /^[a-z][a-z-]{0,23}$/.test(first) ? first : "other";
  // Anyone can call itself Googlebot. Cloudflare checks the network it comes from, and says so in the category.
  if (v.category === "Search Engine Crawler") return { step: "crawl", ref: `${(v.agent.match(CRAWLERS)?.[0] ?? "other").toLowerCase()}-${section}` };
  let host = "";
  try { host = new URL(v.referer ?? "").hostname; } catch { return null; }
  const from = (list: [string, RegExp][]) => list.find(([, re]) => re.test(host))?.[0], assistant = from(ASSISTANT), search = from(SEARCH);
  return assistant ? { step: "assistant", ref: `${assistant}-${section}` } : search ? { step: "search", ref: `${search}-${section}` } : null;
}
