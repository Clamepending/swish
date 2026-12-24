import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_CHAT_JS } from "../src/read-chat.ts";

// The reader runs in the browser, so here too: as the page's script, on made-up chats. Now is Monday, January 4, 2027, 10 AM.
const readChat = new Function(`${READ_CHAT_JS}; return readChat;`)();
const NOW = new Date(2027, 0, 4, 10);
const names = (l) => l.map((p) => p.name || p.says).join(" ");
// "Thu 7 19:00 +Sam Jo -Ana ?Li" for each option, best first
const show = (o) => `${o.start.toLocaleDateString("en-US", { weekday: "short" })} ${o.start.getDate()} ${o.start.getHours()}:${String(o.start.getMinutes()).padStart(2, "0")} +${names(o.can)}${o.cant.length ? ` -${names(o.cant)}` : ""}${o.maybe.length ? ` ?${names(o.maybe)}` : ""}`;
const read = (text) => readChat(text, NOW), options = (text) => read(text).options.map(show);

const CHATS = [
  ["the plan's own example", "Sam: tues after 6 works\nJo: not thursday\nAna: I'm out till the 9th\nJo: tuesday is fine", ["Tue 5 19:00 +Sam Jo -Ana"]],
  ["a proposal, and answers that don't name the day", "Maya: thursday 7pm?\nSam: works for me\nJo: can't sorry\nLi: maybe", ["Thu 7 19:00 +Maya Sam -Jo ?Li"]],
  ["any day except one", "Sam: any day but tuesday\nJo: tuesday or friday\nAna: friday works", ["Fri 8 19:00 +Sam Jo Ana", "Tue 5 19:00 +Jo -Sam"]],
  ["can't do anything except one", "Sam: can't do any day except friday\nJo: wed or fri", ["Fri 8 19:00 +Sam Jo", "Wed 6 19:00 +Jo -Sam"]],
  ["a list of days that don't work", "Sam: can't do mon, tue or thu\nJo: tue or wed\nSam: wed is good", ["Wed 6 19:00 +Sam Jo", "Tue 5 19:00 +Jo -Sam"]],
  ["a list of days that do", "Sam: mon, wed and fri all work\nJo: wed or thu", ["Wed 6 19:00 +Sam Jo", "Thu 7 19:00 +Jo", "Fri 8 19:00 +Sam", "Mon 11 19:00 +Sam"]],
  ["changing your mind", "Sam: friday works\nJo: friday 8pm\nSam: actually can't do friday anymore\nSam: sat?", ["Sat 9 20:00 +Sam", "Fri 8 20:00 +Jo -Sam"]],
  ["not before and not after", "Sam: wed but not before 7\nJo: can't wed until 7.30\nAna: wed fine, have to go by 10", ["Wed 6 19:30 +Sam Jo Ana"]],
  ["busy until", "Sam: thu busy until 8\nJo: thu evening", ["Thu 7 20:00 +Sam Jo"]],
  ["hours that don't meet", "Sam: sat morning\nJo: sat after 6\nAna: sat evening is good", ["Sat 9 19:00 +Jo Ana -Sam"]],
  ["WhatsApp on an iPhone", "[04/01/2027, 09:12:44] Sam: thursday?\n[04/01/2027, 09:13:02] Jo B: thursday works\n\u200e[04/01/2027, 09:14:00] Jo B: \u200eimage omitted", ["Thu 7 19:00 +Sam Jo B"]],
  ["WhatsApp on Android", "04/01/2027, 09:12 - Messages and calls are end-to-end encrypted. Tap to learn more.\n04/01/2027, 09:12 - Sam: thursday 6pm?\n04/01/2027, 09:13 - +1 555 0100: yes\n04/01/2027, 09:15 - Jo: <Media omitted>", ["Thu 7 18:00 +Sam +1 555 0100"]],
  ["Discord", "Sam \u2014 Today at 9:12 AM\nfriday 8pm?\nJo \u2014 Today at 9:13 AM\ncan't friday\nsaturday works tho", ["Sat 9 20:00 +Jo", "Fri 8 20:00 +Sam -Jo"]],
  ["Slack", "Sam  9:12 AM\nwednesday or thursday?\nJo  9:13 AM\nthursday after 5", ["Thu 7 19:00 +Sam Jo", "Wed 6 19:00 +Sam"]],
  ["no names at all", "tues after 6 works\nnot tuesday\nwed or tues", ["Wed 6 19:00 +wed or tues", "Tue 5 19:00 +tues after 6 works wed or tues -not tuesday"]],
  ["dates", "Sam: the 15th?\nJo: jan 15 works, not the 16th\nAna: 16 january or the 15th", ["Fri 15 19:00 +Sam Jo Ana", "Sat 16 19:00 +Ana -Jo"]],
  ["a weekday with its date is one day", "Sam: friday the 15th works", ["Fri 15 19:00 +Sam"]],
  ["next week", "Sam: this week is bad\nJo: thursday next week?\nAna: next week works", ["Thu 14 19:00 +Jo Ana"]],
  ["away for a stretch", "Sam: away 5th-9th\nJo: friday or sunday", ["Sun 10 19:00 +Jo", "Fri 8 19:00 +Jo -Sam"]],
  ["weekend", "Sam: weekend works\nJo: sunday lunch?", ["Sun 10 12:00 +Sam Jo", "Sat 9 19:00 +Sam"]],
  ["phrases that sound like a no", "Sam: friday\nJo: no problem with friday\nAna: friday's not bad\nLi: don't mind friday", ["Fri 8 19:00 +Sam Jo Ana Li"]],
  ["work", "Sam: i work tuesday\nJo: tuesdays work\nAna: tue after work", ["Tue 5 19:00 +Jo Ana -Sam"]],
  ["tonight and tomorrow", "Sam: tonight?\nJo: tomorrow better, busy tonight", ["Tue 5 19:00 +Jo", "Mon 4 19:00 +Sam -Jo"]],
  ["thumbs up", "Sam: fri 8?\nJo: \ud83d\udc4d\nAna: +1", ["Fri 8 20:00 +Sam Jo Ana"]],
  ["everyone's easy", "Sam: i'm easy, any day\nJo: whenever", ["Tue 5 19:00 +Sam Jo", "Wed 6 19:00 +Sam Jo", "Thu 7 19:00 +Sam Jo", "Fri 8 19:00 +Sam Jo", "Sat 9 19:00 +Sam Jo"]],
  ["nothing to do with dates", "Sam: lol\nJo: did you see the game", []],
];
for (const [what, chat, want] of CHATS) test(`reads: ${what}`, () => assert.deepEqual(options(chat), want));

test("what it can't tell is listed, not guessed", () => {
  const r = read("Sam: wed or thu?\nJo: works for me\nAna: I met your sister at the market on friday and she told me everything\nLi: not in the morning on wed");
  assert.deepEqual(r.unsure.map((u) => u.name), ["Jo", "Ana", "Li"]);
  assert.ok(!r.options.some((o) => [...o.can, ...o.cant].some((p) => p.name !== "Sam")));
});

test("a long or hostile paste is quick and harmless", () => {
  const at = Date.now();
  for (const t of ["a ".repeat(60000), "mon ".repeat(30000), "1".repeat(100000), "Sam: " + "tue,".repeat(200), "x:\n".repeat(30000), "after ".repeat(20000), "\u0001\u0002?!,".repeat(20000)]) read(t);
  assert.ok(Date.now() - at < 5000, `${Date.now() - at} ms`);
});

// Written after the reader, to see what it does with chats it wasn't made for.
const MORE = [
  ["a long real-sounding thread", `Priya: ok who's around this week for dinner
Tom: I can do wed or thurs
Priya: thurs is no good for me, wed works
Dev: wed I have football, could do thurs after 9 or friday
Tom: friday I'm away
Mia: weds 7.30?
Dev: skip football then, wed is ok`, ["Wed 6 19:30 +Priya Tom Dev Mia", "Thu 7 21:00 +Tom Dev -Priya", "Fri 8 21:00 +Dev -Tom"]],
  ["yes and no in one breath", "Tom: yes to tuesday, no to wednesday\nMia: tuesday yes wednesday no", ["Tue 5 19:00 +Tom Mia"]],
  ["can't make it, but", "Tom: can't make thursday but friday is good\nMia: friday after 7", ["Fri 8 19:00 +Tom Mia"]],
  ["only", "Tom: only free saturday\nMia: sat or sun", ["Sat 9 19:00 +Tom Mia", "Sun 10 19:00 +Mia"]],
  ["ranges of days", "Tom: free mon-wed\nMia: tuesday to thursday", ["Tue 5 19:00 +Tom Mia", "Wed 6 19:00 +Tom Mia", "Mon 4 19:00 +Tom", "Thu 7 19:00 +Mia"]],
  ["ranges of hours", "Tom: sat 2-5pm\nMia: saturday between 3 and 6", ["Sat 9 15:00 +Tom Mia"]],
  ["24-hour clock", "Tom: fri 19:30\nMia: friday 20:00 is better", ["Fri 8 20:00 +Tom Mia"]],
  ["shouting and typos of punctuation", "TOM: THURSDAY WORKS!!!\nmia: thursday...ok", ["Thu 7 19:00 +TOM mia"]],
];
for (const [what, chat, want] of MORE) test(`also reads: ${what}`, () => assert.deepEqual(options(chat), want));

// A third batch, written after the fixes for the second.
const LAST = [
  ["when is everyone free", "Ana: when is everyone free?\nBen: not tues\nCy: tues or weds\nAna: weds then?\nBen: weds yes", ["Wed 6 19:00 +Ana Ben Cy", "Tue 5 19:00 +Cy -Ben"]],
  ["a maybe with a reason", "Ana: friday?\nBen: friday maybe, depends on work\nCy: yes!", ["Fri 8 19:00 +Ana Cy ?Ben"]],
  ["after a date", "Ana: away until friday\nBen: thursday or saturday\nAna: sat ok", ["Sat 9 19:00 +Ana Ben", "Thu 7 19:00 +Ben -Ana"]],
  ["two days, one with an hour", "Ana: tues or thurs after 8\nBen: thu", ["Thu 7 20:00 +Ana Ben", "Tue 5 20:00 +Ana"]],
  ["doesn't work for me", "Ana: sunday 3pm?\nBen: doesn't work for me\nCy: sunday at 3 is perfect", ["Sun 10 15:00 +Ana Cy -Ben"]],
  ["neither", "Ana: mon or tue?\nBen: neither works, sorry", ["Tue 5 19:00 +Ana", "Mon 11 19:00 +Ana"]],
  ["small talk around it", "Ana: haha ok so saturday then?\nBen: lol yes\nCy: saturday I'm at my mum's\nBen: how is she?", ["Sat 9 19:00 +Ana Ben"]],
];
for (const [what, chat, want] of LAST) test(`and: ${what}`, () => assert.deepEqual(options(chat), want));
