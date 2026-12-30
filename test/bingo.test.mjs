import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BASE, STATS_BASE, api, countingAlone } from "./helpers.mjs";
import { deal, fill, PACKS, starterText, swapIn, swapOut } from "../src/bingo-deal.ts";
import { BINGO_JS } from "../src/bingo-js.ts";

// /bingo: a 2027 bingo card. Alone: a picture to post. With friends: everyone gets a card of their own from the same squares, and when
// something happens it's marked on all of them. No account.
const js = new Function(`${BINGO_JS}; return { score, standings, fit, placed, firstPack };`)();
const me = () => randomBytes(16).toString("hex");
let n = 0;
const ip = () => `10.106.${Math.floor(Math.random() * 250)}.${(++n % 250) + 1}`;
const plain = Array.from({ length: 24 }, (_, i) => `f${i}`);
const make = (body = {}, o = {}) => api("POST", "/api/bingo", { ip: ip(), body: { me: me(), name: "Maya", pack: "friends", card: plain, ...body }, ...o });
const act = (token, body, o = {}) => api("POST", `/api/bingo/${token}`, { ip: ip(), body: { me: me(), ...body }, ...o });
const get = async (path, base = BASE) => { const r = await fetch(base + path, { redirect: "manual", headers: { accept: "text/html" } }); return { status: r.status, headers: r.headers, body: await r.text() }; };
const cardOf = (v, name) => v.people.find((p) => p.name === name).card;

test("a new visitor from a library's goals session starts on My goals, everyone else on friends, and a saved card still comes first", async () => {
  for (const ref of ["durham", "greenville", "ucnj", "ridgefield", "southcoastal", "lakecity", "movieblog", "stcharles"]) assert.equal(js.firstPack(ref), "goals", ref);
  for (const ref of ["", null, undefined, "midtown", "movie", "card", "copy", "picture", "home", "durhams", "xucnj", "Durham"]) assert.equal(js.firstPack(ref), "friends", String(ref));
  assert.match((await get("/bingo")).body, /if \(!card\) \{ card = Array\(24\)\.fill\(null\); done = \[\]; pack = firstPack\(ref, location\.search\); refill\(pack\); \}/);
});

test("?start=goals opens on My goals whatever the ref is, so a new message needs no change here", () => {
  for (const q of ["?start=goals", "?start=goals&ref=someone-new", "?ref=someone-new&start=goals", "?ref=card&start=goals&utm_source=x"]) assert.equal(js.firstPack("someone-new", q), "goals", q);
  assert.equal(js.firstPack(null, "?start=goals"), "goals", "no ref at all");
  for (const q of ["", undefined, "?ref=someone-new", "?start=", "?start=friends", "?start=goalsx", "?restart=goals", "?ref=start=goals"]) assert.equal(js.firstPack("someone-new", q), "friends", String(q));
  assert.equal(js.firstPack("durham", "?ref=durham"), "goals", "links already sent keep working");
});

test("a line is a row, a column or a diagonal, and the middle is free", () => {
  const card = Array.from({ length: 24 }, (_, i) => `s${i}`), got = (...marks) => { const s = js.score(card, marks); return [s.lines, s.done, s.away, s.first]; };
  assert.deepEqual(got(), [0, 0, 4, -1], "the free middle leaves four to go");
  assert.deepEqual(got("s0", "s1", "s2", "s3"), [0, 4, 1, -1]);
  assert.deepEqual(got("s0", "s1", "s2", "s3", "s4"), [1, 5, 0, 4], "top row, done by the fifth thing to happen");
  assert.deepEqual(got("s10", "s11", "zz", "s12", "s13"), [1, 4, 0, 4], "the middle row needs four; things not on the card don't count");
  assert.deepEqual(got("s0", "s6", "s17", "s23"), [1, 4, 0, 3], "a diagonal");
  assert.deepEqual(got("s2", "s7", "s16", "s21"), [1, 4, 0, 3], "a column");
  assert.deepEqual([got(...card).slice(0, 3)], [[12, 24, 0]]);
});

test("who has bingo first, and who's closest", () => {
  const a = Array.from({ length: 24 }, (_, i) => `s${i}`), b = [...a].reverse(), c = a.map((_, i) => `t${i}`);
  const say = (marks, people = [{ name: "Maya", card: a }, { name: "Jo", card: b }, { name: "Sam", card: c }]) => js.standings(people, marks);
  assert.deepEqual(say([]), { won: false, names: [], away: 4, at: -1 }, "nobody is closest before anything has happened");
  assert.deepEqual(say(["s0", "s1"]), { won: false, names: ["Maya", "Jo"], away: 3, at: -1 });
  assert.deepEqual(say(["t0", "s0"], [{ name: "Maya", card: a }, { name: "Sam", card: c }]).names, ["Maya", "Sam"]);
  assert.deepEqual(say(["t0", "s0", "t1", "t2", "t3", "t4", "s1", "s2", "s3", "s4"]), { won: true, names: ["Sam"], away: 0, at: 5 }, "first stays first when others catch up");
  assert.deepEqual(say(["s0", "s1", "s2", "s3", "s4"]).names, ["Maya", "Jo"], "the same square can finish two cards");
});

test("text on the picture is as big as fits, and never spills", () => {
  const measure = (t, size) => t.length * size * 0.5, box = [100, 80];
  const short = js.fit("Hi", ...box, 30, 10, measure), long = js.fit("Someone finally learns to drive this year", ...box, 30, 10, measure), word = js.fit("a".repeat(44), ...box, 30, 10, measure);
  assert.deepEqual([short.size, short.lines], [30, ["Hi"]]);
  assert.ok(long.size < 30 && long.lines.join(" ") === "Someone finally learns to drive this year");
  for (const f of [short, long, word]) assert.ok(f.lines.every((l) => measure(l, f.size) <= box[0]) && f.lines.length * f.size * 1.15 <= box[1], JSON.stringify(f));
  assert.equal(word.lines.join(""), "a".repeat(44), "one long word is cut, not dropped");
});

test("the ideas: enough of each, short, all different, and fit for anyone", () => {
  for (const [k, p] of Object.entries(PACKS)) {
    assert.ok(p.squares.length >= 40, k);
    assert.equal(new Set(p.squares.map((s) => s.toLowerCase())).size, p.squares.length, k);
    for (const s of p.squares) assert.ok(s.length <= 44 && !/\u2014|https?:/.test(s), s);
  }
  assert.equal(starterText("f0"), PACKS.friends.squares[0]);
  for (const bad of ["f999", "x1", "12", "f-1", "f01", ""]) assert.equal(starterText(bad), null, bad);
});

test("dealing: what the group wrote comes first, nothing twice, and a new square takes the place of a ready-made one", () => {
  const card = deal(["1", "2", "3"], "friends", new Set());
  assert.equal(new Set(card).size, 24);
  assert.ok(["1", "2", "3"].every((x) => card.includes(x)) && card.filter((x) => /^f/.test(x)).length === 21);
  assert.notDeepEqual(deal(["1"], "friends", new Set()), deal(["1"], "friends", new Set()), "everyone's is different");
  assert.ok(!deal(["1", "2"], "friends", new Set(["2", "f3"])).some((x) => x === "2" || x === "f3"), "a late card starts clean");
  assert.equal(deal(Array.from({ length: 60 }, (_, i) => String(i + 1)), "friends", new Set()).filter((x) => /^\d+$/.test(x)).length, 24);
  const next = swapIn(card, "9", new Set(["f0"]));
  assert.deepEqual([next.filter((x, i) => x !== card[i]).length, next.includes("9")], [1, true]);
  assert.equal(swapIn(["f0", "1"], "9", new Set(["f0"])), null, "never in place of something that has happened, or that a friend wrote");
  const back = swapOut(next, "9", "friends");
  assert.ok(!back.includes("9") && new Set(back).size === 24 && back.every((x) => x));
  assert.equal(swapOut(card, "9", "friends"), null);
  const filled = fill(["f0", null, "f0", "1"].concat(Array(20).fill(null)), "friends");
  assert.ok(filled.length === 24 && new Set(filled).size === 24 && filled[0] === "f0" && filled[3] === "1");
});

test("a group: the maker keeps their card, friends get their own, and a mark is on everyone's", async () => {
  const maya = me(), jo = me(), card = [{ text: "Sam misses a flight" }, null, ...plain.slice(2)], made = await make({ me: maya, card });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const { token, link } = made.data;
  assert.match(link, /\/bingo\/[0-9a-f]{16}$/);
  let v = (await act(token, { me: maya })).data;
  const mine = cardOf(v, "Maya"), flight = mine[0];
  assert.deepEqual([v.year, v.owner, mine.length, v.squares[flight].text, v.squares[flight].by, mine.slice(2)], [2027, true, 24, "Sam misses a flight", "Maya", plain.slice(2)]);
  assert.ok(starterText(mine[1]) && v.squares[mine[1]].text === starterText(mine[1]), "an empty square gets an idea");
  assert.equal((await act(token, { action: "mark", square: flight })).status, 403, "join first");

  v = (await act(token, { me: jo, action: "join", name: "Jo", text: "Priya gets a dog" })).data;
  const dog = Object.keys(v.squares).find((k) => v.squares[k].text === "Priya gets a dog");
  assert.deepEqual([v.people.map((p) => [p.name, p.mine]), v.squares[dog].by], [[["Maya", false], ["Jo", true]], "Jo"]);
  for (const who of ["Maya", "Jo"]) assert.ok(cardOf(v, who).includes(dog) && cardOf(v, who).includes(flight) && new Set(cardOf(v, who)).size === 24, who);
  assert.notDeepEqual(cardOf(v, "Maya"), cardOf(v, "Jo"));

  v = (await act(token, { me: jo, action: "mark", square: flight })).data;
  assert.deepEqual(v.marks.map((m) => [m.square, m.by]), [[flight, "Jo"]]);
  assert.ok(Math.abs(v.marks[0].at - Date.now()) < 60000);
  assert.equal((await act(token, { me: maya, action: "mark", square: flight })).data.marks.length, 1, "twice is once");
  v = (await act(token, { me: maya, action: "mark", square: "f5" })).data;
  assert.deepEqual(v.marks.map((m) => m.square), [flight, "f5"], "in the order things happened");
  assert.equal((await act(token, { me: jo, action: "unmark", square: "f5" })).data.marks.length, 1);
  assert.equal((await act(token, { me: jo, action: "mark", square: "999999" })).status, 404);
  assert.ok(!/hash/.test(JSON.stringify(v)));
});

test("squares: anyone playing adds, only the writer or the maker takes one off, and every card stays full", async () => {
  const maya = me(), jo = me(), { token } = (await make({ me: maya })).data;
  await act(token, { me: jo, action: "join", name: "Jo" });
  let v = (await act(token, { me: jo, action: "add", text: "Al cooks something new" })).data;
  const id = Object.keys(v.squares).find((k) => v.squares[k].text === "Al cooks something new");
  assert.ok(v.people.every((p) => p.card.includes(id)) && v.squares[id].can_remove);
  assert.equal((await act(token, { me: maya, action: "add", text: "al cooks SOMETHING new" })).data.code, "same_square");
  const sam = me();
  await act(token, { me: sam, action: "join", name: "Sam" });
  assert.equal((await act(token, { me: sam, action: "drop", square: id })).status, 403);
  await act(token, { me: sam, action: "mark", square: id });
  v = (await act(token, { me: maya, action: "drop", square: id })).data;
  assert.ok(!v.squares[id] && !v.marks.length && v.people.every((p) => p.card.length === 24 && !p.card.includes(id)));
  assert.equal((await act(token, { action: "add", text: "Let me in" })).status, 403);
  const samId = v.people.find((p) => p.name === "Sam").id, mayaId = v.people.find((p) => p.name === "Maya").id;
  assert.equal((await act(token, { me: jo, action: "remove", id: samId })).status, 403);
  assert.equal((await act(token, { me: sam, action: "remove", id: samId })).data.people.length, 2);
  assert.equal((await act(token, { me: jo, action: "remove", id: mayaId })).status, 403);
  assert.equal((await act(token, { me: jo, action: "end" })).status, 403);
  assert.deepEqual((await act(token, { me: maya, action: "end" })).data, { ended: true });
  assert.deepEqual([(await act(token, {})).status, (await get(`/bingo/${token}`)).status], [404, 404]);
});

test("adding a square says how many cards got it, also when that's none", async () => {
  const ana = me(), ben = me(), own = Array.from({ length: 24 }, (_, i) => ({ text: `Ana's idea ${i}` })), { token } = (await make({ me: ana, name: "Ana", card: own })).data;
  let v = (await act(token, { me: ben, action: "join", name: "Ben", text: "Ben is on time" })).data;
  assert.ok(Object.values(v.squares).some((s) => s.text === "Ben is on time" && s.by === "Ben"), "it's kept");
  assert.match(js.placed(v, "Ben"), /^Saved, but no card has room/);
  assert.match(js.placed((await act(token, { me: ben, action: "add", text: "Ben is late" })).data, "Ben"), /^Saved, but no card/);
  const maya = me(), jo = me(), g = (await make({ me: maya })).data.token;
  assert.equal(js.placed((await act(g, { me: maya, action: "add", text: "One" })).data, "Maya"), "Added to your card.");
  v = (await act(g, { me: jo, action: "join", name: "Jo" })).data;
  assert.equal(js.placed(v, "Jo"), "", "wrote none");
  assert.equal(js.placed((await act(g, { me: jo, action: "add", text: "Two" })).data, "Jo"), "Added to all 2 cards.");
  // One full card and one with room.
  assert.equal(js.placed({ squares: { 7: { by: "Jo" }, 12: { by: "Jo" }, 13: { by: "Maya" }, f1: { by: null } }, people: [{ card: ["12"] }, { card: ["7"] }] }, "Jo"), "Added to 1 of 2 cards.");
});

test("friends adding squares at the same moment don't lose any", async () => {
  const people = Array.from({ length: 5 }, me), { token } = (await make({ me: people[0] })).data;
  for (let i = 1; i < 5; i++) await act(token, { me: people[i], action: "join", name: `P${i}` });
  const said = await Promise.all(people.map((p, i) => act(token, { me: p, action: "add", text: `Thing number ${i}` })));
  assert.deepEqual(said.map((r) => r.status), [200, 200, 200, 200, 200]);
  const v = (await act(token, { me: people[0] })).data, ids = Object.keys(v.squares).filter((k) => /^Thing/.test(v.squares[k].text));
  assert.equal(ids.length, 5);
  for (const p of v.people) assert.ok(new Set(p.card).size === 24 && ids.every((x) => p.card.includes(x)), p.name);
});

test("bad input gets a plain reason, and the caps hold", async () => {
  for (const [body, re] of [[{ name: "" }, /first name/], [{ me: "no" }, /"me"/], [{ pack: "goals" }, /"pack"/], [{ card: plain.slice(1) }, /24/], [{ card: "x" }, /24/], [{ card: ["f999", ...plain.slice(1)] }, /"card"/], [{ card: [{ text: "see www.x.com" }, ...plain.slice(1)] }, /web address/], [{ card: [{ text: "x".repeat(45) }, ...plain.slice(1)] }, /44/]]) {
    const r = await make(body); assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80)); assert.match(r.data.error, re);
  }
  const maya = me(), { token } = (await make({ me: maya, card: Array(24).fill(null) })).data;
  assert.equal((await act(token, { action: "dance" })).status, 400);
  assert.equal((await act(token, { action: "join", name: "maya" })).data.code, "name_taken");
  assert.equal((await act(token, { me: maya, action: "add", text: " " })).status, 400);
  const added = [];
  for (let i = 0; i < 25; i++) added.push((await act(token, { me: maya, action: "add", text: `Idea ${i}` })).status);
  assert.deepEqual([added.slice(0, 24).every((x) => x === 200), added[24]], [true, 409], "24 each");
  const all = await Promise.all(Array.from({ length: 31 }, (_, i) => act(token, { action: "join", name: `P ${i}` })));
  assert.deepEqual([all.filter((r) => r.status === 200).length, all.filter((r) => r.status === 409).length], [29, 2], "30 people");
  const at = ip(), got = [];
  for (let i = 0; i < 11; i++) got.push((await make({}, { ip: at })).status);
  assert.deepEqual([got.slice(0, 10).every((x) => x === 201), got[10]], [true, 429]);
});

test("the pages: ideas to read without any script, private groups, odd words, and the short address on the picture", async () => {
  const hub = await get("/bingo"), s = (await make({ card: [{ text: "</script><b>x" }, ...plain.slice(1)] })).data, page = await get(`/bingo/${s.token}`), gone = await get(`/bingo/${"0".repeat(16)}`);
  assert.equal(hub.status, 200);
  assert.match(hub.body, /<h1>Your 2027 bingo card<\/h1>/);
  for (const k of ["friends", "goals", "world"]) assert.ok(hub.body.includes(`<li>${PACKS[k].squares[1].replace(/'/g, "&#39;")}</li>`), k);
  assert.ok(!hub.body.includes("\u2014") && !/noindex/.test(hub.body) && /og-bingo\.png/.test(hub.body) && /<link rel="canonical" href="[^"]+\/bingo">/.test(hub.body));
  assert.ok((await get("/sitemap.xml")).body.includes("/bingo</loc>"));
  for (const path of ["/", "/midnight", "/sealed", "/birthdays"]) assert.ok((await get(path)).body.includes('href="/bingo"'), path);
  assert.equal((await fetch(BASE + "/og-bingo.png")).headers.get("content-type"), "image/png");
  assert.match((await get("/privacy")).body, /\/bingo/);
  assert.ok(page.status === 200 && !page.body.includes("</script><b>x") && !page.body.includes("\u2014"));
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  assert.ok(!/<(title|meta)[^>]*[^<]*Maya/.test(page.body), "nobody's name in the preview");
  assert.deepEqual([gone.status, /doesn't work any more/.test(gone.body)], [404, true]);
  const short = await get("/27"), to = new URL(short.headers.get("location"), BASE);
  assert.deepEqual([short.status, to.pathname + to.search], [302, "/bingo?ref=picture"]);
});

test("counted: made, joined, a third person, a square added, something happened, and nothing about who", () => countingAlone(async () => {
  const s = { base: STATS_BASE }, ref = "test-bingo", read = async () => Object.fromEntries((await api("GET", "/api/admin/stats", { ...s, headers: { authorization: `Bearer ${process.env.SWISH_TEST_STATS_TOKEN}` } })).data.tools.map((r) => [[r.tool, r.step, r.ref].join(" "), r.n]));
  const was = await read(), maya = me(), jo = me(), { token } = (await make({ me: maya, ref }, s)).data;
  for (const [who, name, text] of [[jo, "Jo", "It snows in April"], [me(), "Sam"], [me(), "Al"]]) assert.equal((await act(token, { me: who, action: "join", name, text, ref }, s)).status, 200);
  for (let i = 0; i < 2; i++) await act(token, { me: jo, action: "mark", square: "f3", ref }, s);
  for (const step of ["home", "edited", "picture", "printed", "link", "shared"]) assert.equal((await api("POST", "/api/count", { ...s, ip: ip(), body: { tool: "bingo", step, ref } })).status, 204);
  const is = await read(), up = (k) => (is[`bingo ${k} ${ref}`] ?? 0) - (was[`bingo ${k} ${ref}`] ?? 0);
  assert.deepEqual(["home", "edited", "picture", "printed", "link", "shared", "made", "joined", "three", "added", "happened"].map(up), [1, 1, 1, 1, 1, 1, 1, 3, 1, 1, 1]);
}));
