import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE } from "./helpers.mjs";
import * as H from "../src/holidays.ts";
import { totalOff } from "../src/leave-image.ts";

// India's central government staff get two optional ("restricted") holidays of their choice, from an official list. Which two stretch their leave most?
const { COUNTRIES, ownList, planLeave, bestOptional } = H;
const get = async (path) => { const r = await fetch(BASE + path, { headers: { accept: "text/html" }, redirect: "manual" }); return { status: r.status, to: r.headers.get("location"), body: await r.text() }; };
const words = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const india = COUNTRIES.find((c) => c.slug === "india"), off = (c, days, from, like = "best") => { const p = planLeave([{ country: c, days }], from, like); return [totalOff(p), p.used[0]]; };

test("the official list: working days only, in order, none of them a holiday already, and a day added by its date gets its name", () => {
  const l = india.optional.days;
  assert.equal(l.length, 21);
  assert.deepEqual(l.map((d) => d.date), [...new Set(l.map((d) => d.date))].sort());
  for (const d of l) { assert.ok(![0, 6].includes(new Date(d.date).getUTCDay()), d.date); assert.ok(!india.days.some((x) => x.date === d.date), d.date); }
  const mine = ownList(india, null, "0322.0701");
  assert.deepEqual(["2027-03-22", "2027-07-01"].map((d) => mine.days.find((x) => x.date === d).name), ["Holika Dahan", "Your own day"]);
});

test("the best two are as good as any two, whatever the leave, the date and the taste", () => {
  const all = india.optional.days.map((d) => d.date.slice(5).replace("-", ""));
  for (const [days, from, like] of [[1, "2027-01-01", "best"], [7, "2027-01-04", "best"], [10, "2027-01-01", "best"], [15, "2027-04-01", "best"], [10, "2027-01-04", "weekends"], [20, "2027-01-04", "weeks"]]) {
    let top = 0;
    for (const a of all) for (const b of all) if (a < b && `2027-${a.slice(0, 2)}-${a.slice(2)}` >= from) top = Math.max(top, off(ownList(india, null, `${a}.${b}`), days, from, like)[0]);
    const two = bestOptional(india, days, from, like);
    assert.equal(two.length, 2); assert.ok(two.every((d) => all.includes(d) && `2027-${d.slice(0, 2)}-${d.slice(2)}` >= from), `${from} ${two}`);
    assert.equal(off(ownList(india, null, two.join(".")), days, from, like)[0], top, `${days} ${from} ${like}`);
  }
  assert.deepEqual(bestOptional(COUNTRIES.find((c) => c.slug === "uk"), 10, "2027-01-01", "best"), []);
  assert.deepEqual(bestOptional(india, 10, "2027-12-28", "best"), [], "none left");
});

test("the page: one button picks them, and the list form has them by name", async () => {
  const { body } = await get("/time-off/india?days=12&not=0616&also=0701"), form = body.match(/<form[^>]*id="best2"[\s\S]*?<\/form>/)[0], list = body.match(/<form[^>]*id="own"[\s\S]*?<\/form>/)[0];
  assert.match(words(body), /pick any two optional holidays/i);
  const sent = new URLSearchParams([...form.matchAll(/name="([a-z]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]])), r = await get(`/time-off/india?${sent}`), q = new URL(r.to, BASE).searchParams;
  assert.equal(r.status, 302);
  assert.deepEqual([q.get("days"), q.get("not"), q.has("pick")], ["12", "0616", false]);
  const also = q.get("also").split("."); assert.equal(also.length, 3); assert.ok(also.includes("0701"), "their own day stays");
  assert.equal(new URL((await get(`/time-off/india?pick=1&${q}`)).to, BASE).searchParams.get("also"), q.get("also"), "picking again changes nothing");
  const page = await get(r.to.replace(/^https?:\/\/[^/]+/, "")); assert.match(words(page.body), /Added: [A-Z]/); assert.ok(!page.body.includes("\u2014"));
  assert.match(list, /name="day" value="2027-03-22"><span>Mar 22, Holika Dahan/);
  const picked = (await get("/time-off/india?also=0322.0701")).body.match(/<form[^>]*id="own"[\s\S]*?<\/form>/)[0];
  assert.match(picked, /name="day" value="2027-03-22" checked>/); assert.equal((picked.match(/type="date"[^>]*value="2027/g) ?? []).length, 1, "a named day isn't asked for twice");
  const uk = await get("/time-off/uk"); assert.ok(!uk.body.includes('id="best2"') && !/optional holidays<\/b>/.test(uk.body));
  assert.equal(new URL((await get("/time-off/uk?pick=1&days=9")).to, BASE).searchParams.has("also"), false);
});
