import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { inflateSync, crc32 } from "node:zlib";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { cardDrawer } from "../src/bingo-image.ts";
import { painter } from "../src/draw.ts";
import { FONT } from "../src/bingo-font.ts";

// A bingo card with a public link: the preview is the card itself, and whoever opens it can copy it. No account.
const { cardPng, canDraw } = cardDrawer(painter(FONT));
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.107.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const plain = Array.from({ length: 24 }, (_, i) => `f${i}`);
const share = (body = {}, o = {}) => api("POST", "/api/bingo-cards", { ip: ip(), body: { me: me(), name: "Maya", pack: "friends", card: [{ text: "Sam misses a flight" }, null, ...plain.slice(2)], done: [2, 3], colour: "pink", ...body }, ...o });
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };

// Reads a PNG back: checks every checksum, and gives the size and the colour of each dot.
function readPng(b) {
  const parts = {};
  for (let i = 8; i < b.length;) { const len = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8), data = b.subarray(i + 8, i + 8 + len); assert.equal(b.readUInt32BE(i + 8 + len), crc32(b.subarray(i + 4, i + 8 + len)), type); parts[type] = data; i += len + 12; }
  const w = parts.IHDR.readUInt32BE(0), h = parts.IHDR.readUInt32BE(4), px = inflateSync(parts.IDAT);
  assert.equal(px.length, (w + 1) * h);
  return { w, h, at: (x, y) => { const c = px[y * (w + 1) + 1 + x]; return "#" + parts.PLTE.subarray(c * 3, c * 3 + 3).toString("hex"); } };
}
const squares = (text = (i) => `Thing ${i}`, on = []) => Array.from({ length: 25 }, (_, i) => ({ text: i === 12 ? "FREE" : text(i), on: i === 12 || on.includes(i) }));

test("the picture is a real PNG of this card, in its colour, with what has happened filled in", async () => {
  const p = readPng(Buffer.from(await cardPng("Maya's 2027 bingo card", squares(undefined, [0]), "pink")));
  assert.deepEqual([p.w, p.h, p.at(2, 2), p.at(24, 90), p.at(260, 90)], [1200, 630, "#ffe3ec", "#d6336c", "#ffffff"]);
  const other = await cardPng("Maya's 2027 bingo card", squares((i) => `Else ${i}`, [0]), "pink");
  assert.ok(!Buffer.from(other).equals(Buffer.from(await cardPng("Maya's 2027 bingo card", squares(undefined, [0]), "pink"))));
});

test("no text breaks the picture, and one in letters we can't draw is known beforehand", async () => {
  for (const text of ["", "W".repeat(44), "\u{1f389}\u{1f389}", "a ".repeat(22), "\u0141ukasz <b>&amp;", "\u732b"]) assert.equal(readPng(Buffer.from(await cardPng(text, squares(() => text), "ink"))).w, 1200, text);
  assert.deepEqual(["Zo\u00eb gets a dog", "Party \u{1f389} at ours tonight", "\u732b\u3092\u98fc\u3046", "\u041f\u0435\u0442\u044f"].map(canDraw), [true, true, false, false]);
});

test("a shared card: anyone can open it, see it in the preview and copy it, and only who shared it can take it down", async () => {
  const maya = me(), made = await share({ me: maya });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { id, link } = made.data, path = `/bingo/c/${id}`, page = await get(path);
  assert.ok(link.endsWith(path) && /^[0-9a-f]{10}$/.test(id));
  assert.equal(page.status, 200);
  assert.match(page.body, /<h1>Maya&#39;s 2027 bingo card<\/h1>/);
  assert.ok(page.body.includes("Sam misses a flight") && page.body.includes(`/bingo/c/${id}.png"`) && !page.body.includes("og-bingo.png"));
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.equal((page.body.match(/<button[^>]*class="on"[^>]*>/g) || []).length, 2, "two have happened");
  const img = await fetch(`${BASE}${path}.png`), p = readPng(Buffer.from(await img.arrayBuffer()));
  assert.deepEqual([img.headers.get("content-type"), p.w, p.at(2, 2)], ["image/png", 1200, "#ffe3ec"]);
  assert.equal((await api("POST", `/api/bingo-cards/${id}`, { ip: ip(), body: { me: me(), action: "end" } })).status, 403);
  assert.deepEqual((await api("POST", `/api/bingo-cards/${id}`, { ip: ip(), body: { me: maya, action: "end" } })).data, { ended: true });
  assert.deepEqual([(await get(path)).status, (await fetch(`${BASE}${path}.png`)).status, (await get("/bingo/c/zz")).status], [404, 404, 404]);
});

test("odd words are safe, no name is fine, and letters we can't draw get the usual preview", async () => {
  const a = await get(`/bingo/c/${(await share({ name: "", card: [{ text: "</script><b>x" }, ...plain.slice(1)] })).data.id}`);
  assert.ok(!a.body.includes("</script><b>x") && a.body.includes("<h1>A 2027 bingo card</h1>") && !a.body.includes("\u2014"));
  const b = await get(`/bingo/c/${(await share({ card: Array.from({ length: 24 }, (_, i) => ({ text: `\u732b\u3092\u98fc\u3046${i}` })) })).data.id}`);
  assert.ok(b.body.includes("/og-bingo.png") && b.body.includes("\u732b\u3092\u98fc\u3046"));
});

test("bad input gets a plain reason, and there's a limit", async () => {
  for (const [body, re] of [[{ me: "no" }, /"me"/], [{ pack: "x" }, /"pack"/], [{ card: plain.slice(1) }, /24/], [{ card: Array(24).fill(null) }, /5 squares/], [{ card: ["f999", ...plain.slice(1)] }, /"card"/], [{ card: [{ text: "see www.x.com" }, ...plain.slice(1)] }, /web address/], [{ done: [24] }, /"done"/], [{ done: "x" }, /"done"/], [{ colour: "beige" }, /"colour"/]]) {
    const r = await share(body); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80)); assert.match(r.data.error, re);
  }
  assert.equal((await share({ pack: "goals", card: Array.from({ length: 24 }, (_, i) => `g${i}`) })).status, 201, "goals can be shared too");
  const at = ip(), got = [];
  for (let i = 0; i < 21; i++) got.push((await share({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 20).every((x) => x === 201), got[20]], [true, 429]);
});

test("counted: shared, opened, copied, posted", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, ref = "test-copy", read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read();
  assert.equal((await share({ ref }, s)).status, 201);
  for (const step of ["card", "copied", "posted"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "bingo", step, ref } })).status, 204);
  const is = await read(), up = (k) => (is[`bingo ${k} ${ref}`] ?? 0) - (was[`bingo ${k} ${ref}`] ?? 0);
  assert.deepEqual(["published", "card", "copied", "posted"].map(up), [1, 1, 1, 1]);
}));
