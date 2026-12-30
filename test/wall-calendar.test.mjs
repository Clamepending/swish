import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { COUNTRIES, planLeave } from "../src/holidays.ts";
import { PAPERS, sheet, toPdf, toSvg, widthOf } from "../src/wall-calendar.ts";
import { qrMatrix } from "../src/qr.ts";

// /calendar-2027: one page to print, with the public holidays, and the best days of leave if asked. The PDF and the picture on the page come
// from the same list of shapes, so the tests read that list.
const get = async (path, headers = { accept: "text/html" }, base = BASE) => { const r = await fetch(base + path, { headers, redirect: "manual" }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const by = (slug) => COUNTRIES.find((c) => c.slug === slug), QR = qrMatrix("https://swish.vibe-research.net/calendar-2027/south-africa?ref=paper", "M");
const make = (country, paper, days) => sheet({ country, paper, plan: days ? planLeave([{ country, days }], "2027-01-01", "best") : null, qr: QR, link: "https://example.com/x" });
const iso = (m, d) => `2027-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

test("every sheet: 365 days on the right weekday, holidays and leave coloured, nothing off the page or cut", () => {
  for (const country of COUNTRIES) for (const paper of Object.keys(PAPERS)) for (const days of [0, 15, 30]) {
    const s = make(country, paper, days), name = `${country.slug} ${paper} ${days}`, plan = days ? planLeave([{ country, days }], "2027-01-01", "best") : null;
    const cells = s.shapes.filter((x) => x.date);
    assert.equal(cells.length, 365, name);
    const cols = new Map();
    for (const c of cells) {
      const key = `${+c.date.slice(5, 7) % 3} ${Math.round(c.x)}`, dow = new Date(`${c.date}T00:00:00Z`).getUTCDay();
      assert.equal(cols.get(key) ?? dow, dow, `${name} ${c.date} is under the wrong weekday`); cols.set(key, dow);
      const kind = plan?.breaks.some((b) => b.take[0].includes(c.date)) ? "take" : country.days.some((d) => d.date === c.date) ? "holiday" : plan && [...plan.breaks, ...plan.free].some((b) => b.start <= c.date && c.date <= b.end) ? "off" : "";
      assert.equal(c.kind, kind, `${name} ${c.date}`);
    }
    for (const x of s.shapes) {
      const w = x.text === undefined ? x.w : widthOf(x.text, x.size, x.bold), left = x.text !== undefined && x.centre ? x.x - w / 2 : x.x, top = x.text === undefined ? x.y : x.y - x.size, bottom = x.text === undefined ? x.y + x.h : x.y + 2;
      assert.ok(left >= 24 && left + w <= s.width - 24 && top >= 24 && bottom <= s.height - 24, `${name}: ${x.text ?? "box"} at ${left},${top}`);
    }
    // Holidays are listed by name, and no line runs into the one beside it.
    const list = s.shapes.filter((x) => x.list), byRow = Object.groupBy(list, (x) => Math.round(x.y));
    assert.equal(list.length, country.days.length, name);
    for (const row of Object.values(byRow)) row.sort((a, b) => a.x - b.x).slice(1).forEach((x, i) => assert.ok(row[i].x + widthOf(row[i].text, row[i].size, row[i].bold) < x.x - 32, `${name}: ${row[i].text}`));
    assert.ok(!JSON.stringify(s.shapes).includes("\u2014"));
  }
});

test("the PDF: one page of the right size, every offset right, a link that can be tapped, and small", () => {
  for (const [paper, box] of [["a4", "595.28 841.89"], ["letter", "612 792"]]) {
    const bytes = toPdf(make(by("mexico"), paper, 6), "2027 calendar: Mexico"), text = Buffer.from(bytes).toString("latin1");
    assert.ok(text.startsWith("%PDF-1.4") && text.trimEnd().endsWith("%%EOF"));
    assert.ok(text.includes(`/MediaBox [0 0 ${box}]`)); assert.match(text, /\/Count 1\b/);
    assert.match(text, /\/URI \(https:\/\/example\.com\/x\)/); assert.match(text, /\/Title \(2027 calendar: Mexico\)/);
    assert.ok(text.includes("Ju\xe1rez"), "accents survive");
    const at = +text.match(/startxref\s+(\d+)/)[1]; assert.equal(text.slice(at, at + 4), "xref");
    const rows = [...text.slice(at).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => +m[1]);
    rows.forEach((o, i) => assert.ok(text.slice(o).startsWith(`${i + 1} 0 obj`), `object ${i + 1}`));
    const [, len, body] = text.match(/\/Length (\d+)[^>]*>>\s*stream\n([\s\S]*?)\nendstream/); assert.equal(body.length, +len);
    assert.ok(bytes.length < 80_000, String(bytes.length));
  }
  const svg = toSvg(make(by("uk"), "a4", 0), "2027 calendar: UK");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 595\.28 841\.89"/); assert.ok(!svg.includes("undefined") && !svg.includes("NaN"));
});

test("a country's page: titled the way people search, the PDF one tap away, and the dates as text", async () => {
  const uk = await get("/calendar-2027/uk"), us = await get("/calendar-2027/us"), ph = await get("/calendar-2027/philippines"), sitemap = (await get("/sitemap.xml")).body, hub = await get("/calendar-2027");
  assert.deepEqual([uk.status, us.status, ph.status, hub.status], [200, 200, 200, 200]);
  assert.match(uk.body, /<title>2027 calendar with UK bank holidays: free printable PDF/);
  assert.match(us.body, /<title>2027 calendar with US federal holidays: free printable PDF/);
  assert.match(ph.body, /<title>2027 calendar with Philippines holidays: free printable PDF/);
  assert.match(uk.body, /<link rel="canonical" href="[^"]+\/calendar-2027\/uk">/);
  assert.match(uk.body, /href="\/calendar-2027\/uk\.pdf"/); assert.match(uk.body, /href="\/calendar-2027\/uk\.pdf\?paper=letter"/);
  assert.match(us.body, /href="\/calendar-2027\/us\.pdf"/); assert.match(us.body, /href="\/calendar-2027\/us\.pdf\?paper=a4"/);
  assert.match(uk.body, /src="\/calendar-2027\/uk\.svg"/);
  assert.match(words(uk.body), /Monday, May 31 Spring bank holiday/); assert.match(words(ph.body), /Eid/);
  assert.ok(!/noindex/.test(uk.body) && !uk.body.includes("\u2014"));
  for (const c of COUNTRIES) { assert.ok(hub.body.includes(`href="/calendar-2027/${c.slug}"`), c.slug); assert.ok(sitemap.includes(`/calendar-2027/${c.slug}</loc>`), c.slug); }
  assert.ok(sitemap.includes("/calendar-2027</loc>"));
  for (const [, s] of uk.body.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(s));
  assert.equal((await get("/calendar-2027/mars")).status, 404); assert.equal((await get("/calendar-2027/mars.pdf")).status, 404);
  for (const p of ["/time-off/uk", "/public-holidays-2027", "/days-off", "/llms.txt"]) assert.match((await get(p)).body, /\/calendar-2027/, p);
});

test("with days of leave: the page, the picture and the PDF all mark them", async () => {
  const page = await get("/calendar-2027/us?days=15"), pdf = await get("/calendar-2027/us.pdf?days=15"), svg = await get("/calendar-2027/us.svg?days=15");
  assert.match(page.body, /src="\/calendar-2027\/us\.svg\?days=15"/); assert.match(page.body, /href="\/calendar-2027\/us\.pdf\?days=15"/);
  for (const r of [page, pdf, svg]) assert.match(r.body, /15 days of PTO, \d\d days off/);
  assert.equal(pdf.headers.get("content-type"), "application/pdf"); assert.match(pdf.headers.get("content-disposition"), /^inline; filename="2027-calendar-us\.pdf"$/);
  assert.match(svg.headers.get("content-type"), /^image\/svg\+xml/);
  assert.match(pdf.headers.get("x-robots-tag") ?? "", /noindex/); assert.equal((await get("/calendar-2027/us.pdf")).headers.get("x-robots-tag"), null, "the plain file can be found");
  assert.match(pdf.body, /\/URI \([^)]*\/calendar-2027\/us\?ref=pdf\)/);
  for (const odd of ["0", "31", "x", ""]) assert.equal((await get(`/calendar-2027/us?days=${odd}`)).status, 200, odd);
});

test("counted: pages, files with and without leave, our own checks apart, and never one a crawler took", () => countingAlone(async () => {
  const read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { base: STATS_BASE, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), up = (is, k) => (is[k] ?? 0) - (was[k] ?? 0);
  assert.equal((await api("POST", "/api/count", { base: STATS_BASE, body: { tool: "calendar", step: "home", ref: "paper" } })).status, 204);
  await get("/calendar-2027/uk.pdf", {}, STATS_BASE);
  await get("/calendar-2027/uk.pdf?days=20", {}, STATS_BASE);
  await get("/calendar-2027/uk.pdf", { "user-agent": "swish-check/1" }, STATS_BASE);
  await get("/calendar-2027/uk.pdf", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }, STATS_BASE);
  const is = await read();
  assert.deepEqual(["calendar home paper", "calendar pdf ", "calendar pdf_leave ", "calendar pdf walkthrough"].map((k) => up(is, k)), [1, 1, 1, 1]);
}));

test("the calendar and bingo pages each link once to a free thing on our own other sites, tagged", async () => {
  for (const [path, link] of [["/calendar-2027", "https://pencilbound.vibe-research.net/books/newyear?ref=swish-calendar"], ["/calendar-2027/philippines", "https://pencilbound.vibe-research.net/books/newyear?ref=swish-calendar"], ["/bingo", "https://arcade.vibe-research.net/tugloop/new-year/?ref=swish-bingo"]]) {
    const { status, body } = await get(path);
    assert.equal(status, 200, path); assert.equal(body.split(`href="${link}"`).length, 2, path);
  }
});
