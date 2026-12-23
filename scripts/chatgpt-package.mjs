// Builds the ZIP to upload at the ChatGPT plugin portal, from directories/chatgpt. Checks the published limits first.
//   DEMO_URL=https://... node scripts/chatgpt-package.mjs [out.zip]
// DEMO_URL is the video walkthrough. It can be left out for a first upload and is needed before submitting for review.
import { readFileSync, writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { pathToFileURL } from "node:url";

const dir = new URL("../directories/chatgpt/", import.meta.url);
const read = (p) => readFileSync(new URL(p, dir));

export function check(plugin, mcp, file = read) {
  const problems = [], need = (ok, what) => { if (!ok) problems.push(what); };
  const x = plugin.extensions["com.openai"], i = x.interface, https = (u) => /^https:\/\/[^@\s]+$/.test(u ?? "") && u.length <= 1024;
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(plugin.name) && plugin.name.length <= 64, "name: lowercase, digits and single hyphens, up to 64");
  need(/^\d+\.\d+\.\d+$/.test(plugin.version), "version: like 1.0.0");
  need(plugin.keywords.length <= 25, "keywords: up to 25");
  for (const [k, max] of [["displayName", 30], ["shortDescription", 30], ["longDescription", 4000], ["developerName", 80]]) need(i[k] && i[k].length <= max, `${k}: required, up to ${max}`);
  need(!/\b(mcp|plugin)\b/i.test(i.displayName), "displayName: no MCP or Plugin");
  need(i.category, "category: required");
  need(i.capabilities.length <= 20 && i.capabilities.every((c) => c.length <= 120), "capabilities");
  for (const k of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) need(https(i[k]), `${k}: an https address`);
  need(i.defaultPrompt.length <= 3 && new Set(i.defaultPrompt).size === i.defaultPrompt.length && i.defaultPrompt.every((p) => p.length <= 128 && !p.includes("@")), "defaultPrompt: up to 3, 128 each");
  for (const k of ["logo", "logoDark", "composerIcon", "composerIconDark"]) {
    const b = file(i[k]); // PNG: width and height are at bytes 16 and 20
    const [w, h] = [b.readUInt32BE(16), b.readUInt32BE(20)];
    need(i[k].startsWith("./") && w === h && w >= 48 && w <= 4096 && b.length <= 5 * 1024 * 1024, `${k}: square PNG, 48 to 4096, up to 5 MB`);
  }
  const t = x.review.test_cases;
  need(t.positive.length === 5 && t.positive.every((c) => c.description && c.prompt && c.tools_triggered && c.expected_behavior), "five complete positive cases");
  need(t.negative.length === 3 && t.negative.every((c) => c.description && c.prompt), "three negative cases");
  need(!/test_credentials|reviewer_instructions|swish_[0-9a-f]{20}/.test(JSON.stringify(plugin)), "no reviewer credentials in the package");
  need(x.publication.release_notes, "release_notes");
  const servers = Object.values(mcp.mcpServers), auth = servers[0]?.extensions["com.openai"].auth;
  need(servers.length === 1 && https(servers[0].url) && !servers[0].headers, "exactly one https server, without headers");
  need(auth?.type === "mixed" && [auth.authorizationUrl, auth.tokenUrl, auth.registrationUrl].every(https) && auth.client.mode === "dcr", "auth");
  return problems;
}

// A plain ZIP: files stored without compression.
export function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(data);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(33, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); h.copy(c, 10, 8, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...central, end]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const plugin = JSON.parse(read("plugin.json")), mcp = JSON.parse(read("mcp.json"));
  const demo = process.env.DEMO_URL;
  if (demo && !/^https:\/\/\S+$/.test(demo)) { console.error("DEMO_URL must be an https address."); process.exit(1); }
  if (demo) plugin.extensions["com.openai"].review.demo_recording_url = demo;
  const problems = check(plugin, mcp);
  if (problems.length) { console.error("Not built:\n- " + problems.join("\n- ")); process.exit(1); }
  const out = process.argv[2] ?? "swish-chatgpt.zip";
  writeFileSync(out, zip([["plugin.json", Buffer.from(JSON.stringify(plugin, null, 2))], ["mcp.json", read("mcp.json")], ["assets/icon.png", read("assets/icon.png")], ["assets/icon-dark.png", read("assets/icon-dark.png")]]));
  console.log(`${out} is ready to upload.${demo ? "" : " It has no video yet: set DEMO_URL and build again before submitting for review."}`);
}
