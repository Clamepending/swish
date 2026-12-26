import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, ownList, planLeave } from "../src/holidays.ts";
import { totalOff } from "../src/leave-image.ts";
import { FONT } from "../src/bingo-font.ts";
import { LANGUAGES } from "../src/leave-words.ts";

// The leave planner in French (/conges-2027) and German (/brueckentage-2027), where the holidays also depend on the region.
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[\s\u00a0]+/g, " ");
const [fr, de, tr] = LANGUAGES, by = (s) => COUNTRIES.find((c) => c.slug === s);

test("dates read right in both languages", () => {
  assert.deepEqual([fr.range("2027-03-27", "2027-04-04"), fr.range("2027-05-01", "2027-05-09"), fr.range("2027-11-02", "2027-11-02")], ["27 mars au 4 avril", "1er au 9 mai", "2 novembre"]);
  assert.deepEqual([de.range("2027-03-27", "2027-04-04"), de.range("2027-05-01", "2027-05-09"), de.range("2027-11-02", "2027-11-02")], ["27. M\u00e4rz bis 4. April", "1. bis 9. Mai", "2. November"]);
  assert.equal(fr.list(["2027-05-18", "2027-05-19", "2027-05-21"]), "du 18 au 19 mai et le 21 mai");
  assert.deepEqual([tr.range("2027-03-06", "2027-03-14"), tr.range("2027-08-28", "2027-09-05"), tr.list(["2027-03-08", "2027-03-12"]), tr.long("2027-01-01")], ["6 - 14 Mart", "28 A\u011fustos - 5 Eyl\u00fcl", "8 Mart ve 12 Mart", "1 Ocak Cuma"]);
  assert.equal(tr.span("2027-03-06", "2027-03-14"), "6 Mart Cumartesi - 14 Mart Pazar");
  assert.equal(fr.list(["2027-05-07"]), "le 7 mai"); assert.equal(de.list(["2027-05-18", "2027-05-19", "2027-05-21"]), "18. bis 19. Mai und 21. Mai");
});

test("every region's extra days are working days we have a name for, and every holiday has one", () => {
  for (const l of LANGUAGES) {
    for (const r of l.regions) for (const d of r.also ? r.also.split(".") : []) {
      assert.ok(l.names[d], `${r.name} ${d}`);
      assert.ok(ownList(by(l.country), null, d).own, `${r.name} ${d} is a working day and not a holiday everywhere`);
    }
    for (const d of by(l.country).days) assert.ok(l.names[d.date.slice(5).replace("-", "")], d.date);
  }
  assert.equal(de.regions.filter((r) => r.slug).length, 16);
  const also = (s) => de.regions.find((r) => r.slug === s).also;
  // ADAC's list for 2027. Reformation Day and Assumption fall on Sundays.
  assert.deepEqual([also("bayern"), also("nordrhein-westfalen"), also("berlin"), also("sachsen"), also("thueringen"), also("hamburg"), also("sachsen-anhalt"), also("hessen")], ["0106.0527.1101", "0527.1101", "0308", "1117", "0920", "", "0106", "0527"]);
});

for (const [l, days, region, said] of [[fr, 20, "alsace-moselle", /20 jours pos\u00e9s, (\d+) jours de repos/], [de, 20, "bayern", /20 Urlaubstage, (\d+) Tage frei/], [tr, 8, "", /8 g\u00fcn izin, (\d+) g\u00fcn tatil/]]) test(`${l.path}: the plan, the picture and the link, all in ${l.lang}`, async () => {
  const today = new Date().toISOString().slice(0, 10), start = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10), also = l.regions.find((r) => r.slug === region).also;
  const { status, body } = await get(`${l.path}?days=${days}${region && `&land=${region}`}&ref=walkthrough`), text = words(body), plan = planLeave([{ country: ownList(by(l.country), null, also), days }], start, "best");
  assert.equal(status, 200); assert.ok(body.startsWith("<!doctype html>") && body.includes(`<html lang="${l.lang}">`));
  assert.equal(Number(text.match(said)[1]), totalOff(plan));
  for (const b of plan.breaks) assert.ok(text.includes(l.list(b.take[0])), l.list(b.take[0]));
  const picture = `/time-off/${l.country}.png?days=${days}${region && `&amp;land=${region}`}&amp;lang=${l.lang}`;
  assert.ok(body.includes(`src="${picture}"`)); assert.match(body, new RegExp(`og:image" content="[^"]+lang=${l.lang}[^"]*wide=1`));
  assert.ok(body.includes(`${l.path}?days=${days}${region && `&amp;land=${region}`}`), "the link to send");
  if (region) assert.match(body, new RegExp(`<option value="${region}" selected>`)); else assert.ok(!body.includes("<select"), "nothing to choose from");
  assert.ok(!body.includes("\u2014"));
  assert.match(body, new RegExp(`<link rel="canonical" href="[^"]+${l.path}">`));
  for (const [, s] of body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  // No English left over in what people read, apart from the link to it.
  assert.doesNotMatch(text, /\b(leave|days off|weekend you|Book|Share|Copy|Monday|public holiday|Privacy|your)\b/i);
  const png = async (q) => { const r = await fetch(`${BASE}/time-off/${l.country}.png?${q}`); assert.equal(r.headers.get("content-type"), "image/png"); return Buffer.from(await r.arrayBuffer()); };
  const own = await png(`days=${days}&land=${region}&lang=${l.lang}`), elsewhere = await png(`days=${days}&lang=${l.lang}`), english = await png(`days=${days}&also=${also}`), wide = await png(`days=${days}&land=${region}&lang=${l.lang}&wide=1`);
  assert.ok(!own.equals(english) && (!region || !own.equals(elsewhere))); assert.deepEqual([own.readUInt32BE(16), wide.readUInt32BE(16)], [1080, 1200]);
});

test("the picture's letters: every word of every language can be drawn as it is", () => {
  for (const l of LANGUAGES) for (const s of [...l.months, l.letters, l.place, l.make, l.book, l.holiday, l.off, l.title(8, 36), l.rest(2, 3), l.rest(0, 1), l.ask(l.list(["2027-08-31"])), ...l.regions.map((r) => r.name)]) for (const ch of s) assert.ok(FONT.chars.includes(ch), `${l.lang}: ${ch} in ${s}`);
});

test("odd input still gives a plan, short addresses lead in, and the English page links here", async () => {
  for (const l of LANGUAGES) {
    const plain = await get(l.path); assert.equal(plain.status, 200); assert.ok(!/<meta name="robots"/.test(plain.body));
    for (const q of ["days=999", "days=x&land=<b>", "land=atlantis"]) { const r = await get(`${l.path}?${q}`); assert.equal(r.status, 200, q); assert.ok(!r.body.includes("<b>\"") && !r.body.includes("atlantis"), q); }
    assert.match((await get(`${l.path}?days=999`)).body, /role="alert"/);
    for (const s of l.shorts) { const r = await get(s); assert.equal(r.status, 302); assert.equal(new URL(r.headers.get("location"), BASE).pathname, l.path); }
    assert.ok((await get(`/time-off/${l.country}`)).body.includes(`href="${l.path}"`));
    assert.ok((await get("/sitemap.xml")).body.includes(`${l.path}</loc>`));
  }
});

test("each language is counted on its own", () => countingAlone(async () => {
  for (const l of LANGUAGES) for (const step of ["plan", "picture", "shared"]) assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: l.tool, step, ref: "" } })).status, 204, `${l.tool} ${step}`);
}));
