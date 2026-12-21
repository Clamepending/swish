// Tell IndexNow search engines (Bing, Yandex, Seznam, Naver, Yep) that Swish's public pages exist or changed.
// Reads the live sitemap, so it submits exactly the indexable pages. Free, no account. Run after a deploy that
// adds or changes pages:
//
//   node scripts/indexnow.mjs            # submit
//   node scripts/indexnow.mjs --dry-run  # only show what would be sent
//
// Google does not use IndexNow; for Google, submit /sitemap.xml once in Search Console.
const ORIGIN = process.env.SWISH_ORIGIN ?? "https://swish.vibe-research.net";
const KEY = "ea5c8009cee3aaf2dc9ae4ac7a809436"; // must match INDEXNOW_KEY in src/index.ts
const dry = process.argv.includes("--dry-run");

const keyRes = await fetch(`${ORIGIN}/${KEY}.txt`);
if (!keyRes.ok || (await keyRes.text()).trim() !== KEY) {
  console.error(`${ORIGIN}/${KEY}.txt does not serve the key yet (deploy first). Nothing sent.`);
  process.exit(1);
}
const sitemap = await (await fetch(`${ORIGIN}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(ORIGIN));
const body = { host: new URL(ORIGIN).host, key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList };
console.log(`${urlList.length} URLs:\n  ${urlList.join("\n  ")}`);
if (dry) process.exit(0);
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify(body),
});
// 200 = accepted, 202 = accepted while the key is being checked. 403 = key not found or invalid; 422 = URLs not on host.
console.log(`IndexNow: HTTP ${res.status} ${res.status === 200 || res.status === 202 ? "(accepted)" : await res.text()}`);
process.exit(res.status === 200 || res.status === 202 ? 0 : 1);
