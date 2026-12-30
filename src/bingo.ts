// /bingo: "Your 2027 bingo card." Alone, it's a filled card to change, mark and post as a picture; it stays in the browser. With friends,
// it's one link: everyone gets a card of their own from the same squares, anyone adds squares, and when something happens it's marked on
// every card. First to five in a row wins. The picture carries /27, which sends people here (ref "picture").
//
// A card can also have a public link (/bingo/c/<id>), for anyone to see and copy. Its preview is the card itself (src/bingo-image.ts).
//
// Everyone with the link sees first names, squares and marks. index.ts keeps it (bingoView). Who gets what is in src/bingo-deal.ts, scoring
// and the picture in src/bingo-js.ts. Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { BINGO_YEAR, PACKS, SQUARE_MAX, starterText, type Pack } from "./bingo-deal";
import type { CardColour } from "./bingo-image";
import { BINGO_JS } from "./bingo-js";
import { countJs } from "./days-off";
import { styles } from "./fair";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson } from "./guides";
import { escapeHtml, SHARE_LINKS_JS } from "./pages";

export const BINGO_PEOPLE = 30, BINGO_WRITTEN = 24;
export type BingoLink = { token: string; year: number; pack: Pack; owner_hash: string; created_at: number };
export type BingoView = {
  year: number; owner: boolean;
  people: { id: number; name: string; card: string[]; mine: boolean; can_remove: boolean }[];
  squares: Record<string, { text: string; by: string | null; can_remove: boolean }>; // every square on somebody's card, or marked
  marks: { square: string; at: number; by: string | null }[]; // in the order they happened
};

export type SharedSquare = string | { text: string } | null; // ready-made, written or empty
export type SharedCard = { id: string; year: number; name: string | null; pack: Pack; card: SharedSquare[]; done: number[]; colour: CardColour; owner_hash: string };
export const cardTitle = (c: SharedCard) => (c.name ? `${c.name}${/s$/i.test(c.name) ? "'" : "'s"} ${c.year} bingo card` : `A ${c.year} bingo card`);
// All 25, with the free one in the middle.
export function cardSquares(c: SharedCard): { text: string; on: boolean }[] {
  const l = c.card.map((x, i) => ({ text: x === null ? "" : typeof x === "string" ? starterText(x) ?? "" : x.text, on: c.done.includes(i) }));
  return [...l.slice(0, 12), { text: "FREE", on: true }, ...l.slice(12)];
}

const more = `
.b-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; margin: 16px 0 0; }
.b-grid button { font: inherit; font-size: clamp(10px, 2.9vw, 14px); line-height: 1.18; min-width: 0; aspect-ratio: 5 / 6; padding: 3px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--text); cursor: pointer; white-space: normal; text-align: center; overflow: hidden; hyphens: auto; overflow-wrap: anywhere; }
.b-grid button.on { background: var(--text); color: var(--bg); border-color: var(--text); }
.b-grid button.free { font-weight: 700; cursor: default; }
.b-grid button:disabled { color: inherit; }
.b-grid button.on:disabled { color: var(--bg); }
.b-grid.look button { cursor: default; }
.b-pack button[aria-pressed=true], .b-who button[aria-pressed=true] { background: var(--text); color: var(--bg); }
.b-col button { width: 44px; height: 44px; border-radius: 50%; border: 2px solid var(--line); cursor: pointer; padding: 0; }
.b-col button[aria-pressed=true] { outline: 3px solid var(--text); outline-offset: 2px; }
.b-ideas { columns: 2; column-gap: 24px; padding-left: 18px; font-size: 15px; }
.b-ideas li { break-inside: avoid; margin: 0 0 4px; }
.box { border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin: 26px 0; }
.box h2 { margin-top: 0; }
.box .f-box { margin: 0; }
dialog { border: 1px solid var(--line); border-radius: 14px; padding: 20px; width: min(420px, calc(100vw - 32px)); box-sizing: border-box; background: var(--bg); color: var(--text); }
dialog::backdrop { background: rgba(0, 0, 0, .5); }
dialog .f-box { margin: 0; }
dialog p { margin: 0 0 4px; overflow-wrap: anywhere; }
#b-t-text { font-size: 20px; font-weight: 600; }
#b-say { min-height: 1.4em; margin: 10px 0 0; }
@media (max-width: 420px) { .b-grid button { aspect-ratio: 5 / 7; padding: 2px; } }
@media print {
  main { padding: 0; max-width: none; }
  main > :not(h1):not(.b-grid) { display: none !important; }
  h1 { text-align: center; }
  .b-grid button { aspect-ratio: 1; font-size: 15px !important; border: 2px solid #000; border-radius: 0; background: #fff; color: #000; }
  .b-grid button.on, .b-grid button.on:disabled { background: #ddd; color: #000; }
}
`;

const COLOUR_ROW = `<div class="f-row b-col" role="group" aria-label="Colour of the picture"><button data-c="ink" style="background:#111" aria-label="Black and white"></button><button data-c="pink" style="background:#d6336c" aria-label="Pink"></button><button data-c="green" style="background:#2b8a3e" aria-label="Green"></button><button data-c="blue" style="background:#1c62d1" aria-label="Blue"></button></div>`;

const COMMON_JS = `const $ = (id) => document.getElementById(id);
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let me = kept("swish_bingo_me");
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  keep("swish_bingo_me", me);
}
$("b-name").value = kept("swish_bingo_name") || "";
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const say = (t) => { $("b-say").textContent = t; };
const list = (l) => (l.length < 3 ? l.join(" and ") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]);
async function call(path, body) {
  const r = await fetch("/api/bingo" + path, { signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me, ref }, body)) }).catch(() => { throw new Error("No answer. Check your connection and try again."); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; throw e; }
  return d;
}
${BINGO_JS}
// squares: 24 of { text, on }. The middle one is free. Buttons are kept, so a redraw doesn't lose the place of someone using a keyboard.
function grid(squares, tap) {
  const box = $("b-grid"), all = squares.slice(0, 12).concat([{ text: "Free", free: true, on: true }], squares.slice(12));
  while (box.children.length < 25) box.append(node("button"));
  all.forEach((s, i) => {
    const b = box.children[i], at = i < 12 ? i : i - 1;
    b.className = (s.on ? "on" : "") + (s.free ? " free" : "");
    b.textContent = s.text;
    b.setAttribute("aria-label", (s.text || "Empty square") + (s.on && !s.free ? ", happened" : ""));
    b.disabled = !!s.free || !tap;
    b.onclick = s.free || !tap ? null : () => tap(at);
    shrink(b);
  });
  box.classList.toggle("look", !tap);
}
let colour = COLOURS[kept("swish_bingo_colour")] ? kept("swish_bingo_colour") : "ink";
const dots = [...document.querySelectorAll("[data-c]")], paint = () => dots.forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === colour));
dots.forEach((b) => { b.onclick = () => { colour = b.dataset.c; keep("swish_bingo_colour", colour); paint(); }; });
paint();
async function getPicture(title, squares) {
  const mid = (l, x) => l.slice(0, 12).concat([x], l.slice(12));
  const c = picture(title, mid(squares.map((s) => s.text), "FREE"), mid(squares.map((s) => s.on), true), colour, location.host + "/27");
  const blob = await new Promise((r) => c.toBlob(r, "image/png")), file = new File([blob], "${BINGO_YEAR}-bingo.png", { type: "image/png" });
  count("picture");
  // Phones get the share sheet, which can also save it. Elsewhere it's a download.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = node("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const owned = (name) => (name ? name + (/s$/i.test(name) ? "' " : "'s ") : "My ") + "${BINGO_YEAR} bingo card";
$("b-close").onclick = () => $("b-dlg").close();
$("b-dlg").onclick = (e) => { if (e.target === $("b-dlg")) $("b-dlg").close(); };`;

const FAQ: [string, string][] = [
  ["How does it work with friends?", "Everyone who opens the link gets a card of their own, made from the same squares in a different order. Anyone can add squares. When something happens, one person taps it and it's marked on every card that has it. The first to get five in a row, across, down or diagonally, has bingo."],
  ["Do my friends need an account?", "No, and neither do you. They open the link and type a first name."],
  ["Can I write my own squares?", `Yes. Tap any square and type, up to ${SQUARE_MAX} letters. You can also start with a blank card.`],
  ["Can other people copy my card?", "Only if you want. \"Get a link to this card\" makes a public page of it. Anyone who opens it can make a copy to change. You can take it down in the browser you made it in."],
  ["Can I print it?", "Yes. Print gives you the card alone on a page, filled in or blank."],
  ["Where is my card kept?", "On this device, in this browser. It's only sent to us if you make a link."],
  ["Who can see a group's cards?", "Everyone with the link sees the first names, the squares and what has happened, so keep it in the group and keep it kind. Whoever made it can take off any square, remove anyone or delete it all. It's deleted on March 1, 2028."],
];

export function bingoMakerPage(origin: string, gone = false): string {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const packs = JSON.stringify(Object.fromEntries(Object.entries(PACKS).map(([k, p]) => [k, p.squares]))).replace(/</g, "\\u003c");
  return `${head(origin, "/bingo", `${BINGO_YEAR} bingo card maker: ideas, a free template, and a game with friends \u00b7 Swish`, `Make a ${BINGO_YEAR} bingo card with your own squares or ready-made ideas. Save it as a picture, print it, or play it all year with friends from one link. Free, no account.`, `${gone ? '<meta name="robots" content="noindex">\n' : ldJson(faq)}\n<style>${styles}${more}</style>`, "og-bingo")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Your ${BINGO_YEAR} bingo card</h1>
  <p class="lede">${gone ? "That link doesn't work any more. Groups are deleted by whoever made them, or when their year is well over. You can make a new card here." : "Tap a square to write your own. Post the card as a picture, or play it with friends all year."}</p>
  <noscript><p>The card needs JavaScript. The ideas below don't.</p></noscript>
  <div class="f-row b-pack" role="group" aria-label="Ideas to start from">${Object.entries(PACKS).map(([k, p]) => `<button class="f-btn" data-pack="${k}">${escapeHtml(p.label)}</button>`).join("")}</div>
  <div class="b-grid" id="b-grid"></div>
  <div class="f-row"><button class="f-btn" id="b-shuffle">Other ideas</button><button class="f-btn" id="b-blank">Blank card</button><button class="f-btn" id="b-print">Print</button></div>
  ${COLOUR_ROW}
  <button class="f-btn primary big" id="b-pic">Get the picture</button>
  <button class="f-btn big" id="b-pub">Get a link to this card</button>
  <div id="b-out" hidden>
    <p class="f-msg" id="b-msg"></p>
    <div class="f-row"><button class="f-btn primary" id="b-native" hidden>Share\u2026</button><button class="f-btn" id="b-copy">Copy</button><a class="f-btn" id="b-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="b-x" target="_blank" rel="noopener">X</a><a class="f-btn" id="b-reddit" target="_blank" rel="noopener">Reddit</a><a class="f-btn" id="b-fb" target="_blank" rel="noopener">Facebook</a></div>
    <p class="muted" style="margin-top:12px">Anyone with this link can see the card, titled \u201c<span id="b-named"></span>\u201d, and make a copy. Changes you make later aren't on it. <button class="f-link" id="b-down">Take it down</button></p>
  </div>
  <div class="box" id="b-friends">
    <h2>Play it with friends</h2>
    <p>Send one link. Everyone gets their own card and adds squares. When something happens, one tap marks it for all of you. First to five in a row wins.</p>
    <div class="f-box"><label for="b-name">Your first name</label><input id="b-name" autocomplete="given-name" maxlength="60"><button class="f-btn primary big" id="b-make">Get the link</button></div>
    <p class="muted">Free, no account for you or for them.</p>
  </div>
  <p id="b-solo" hidden>Goals are for one. <button class="f-link" id="b-switch">Make one to play with friends</button></p>
  <p id="b-say" role="alert"></p>
  <dialog id="b-dlg" aria-labelledby="b-l-text">
    <div class="f-box"><label for="b-text" id="b-l-text">What might happen in ${BINGO_YEAR}?</label><input id="b-text" maxlength="${SQUARE_MAX}" autocomplete="off" enterkeyhint="done"></div>
    <div class="f-row"><button class="f-btn primary" id="b-save">Save</button><button class="f-btn" id="b-idea">Another idea</button><button class="f-btn" id="b-did">It happened</button><button class="f-btn" id="b-close">Close</button></div>
  </dialog>
  ${Object.values(PACKS).map((p) => `<h2>${escapeHtml(p.title)}</h2><ul class="b-ideas">${p.squares.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>`).join("\n  ")}
  <h2>Questions</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}
  <p style="margin-top:22px">Rather write it down and find out at the end? <a href="/sealed">Seal everyone's predictions until New Year's Eve</a>. "All of us in one place" won't happen by itself: <a href="/which-days">find the dates that work</a>.</p>
  <p>Sending someone a New Year message? <a href="https://arcade.vibe-research.net/tugloop/new-year/?ref=swish-bingo">Hide it in a small game</a> from our own arcade. They play to read it.</p>
  ${feedbackHtml("plan", "bingo-maker", "Not what you need? Tell us why")}
  ${footer}
<script>
(() => {
const PACKS = ${packs};
${countJs("bingo")}
${COMMON_JS}
// An entry is a ready-made square ("f12"), one you wrote ({ text }) or null. done holds what has happened, by its text.
let card, pack, done, open = -1;
const wrote = (x) => x && typeof x === "object", text = (x) => (!x ? "" : wrote(x) ? x.text : (PACKS[pack][Number(x.slice(1))] || "")), hit = (x) => !!x && done.indexOf(text(x)) >= 0;
const store = () => keep("swish_bingo", JSON.stringify({ card, pack, done }));
const mix = (l) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = l[i]; l[i] = l[j]; l[j] = t; } return l; };
const ready = () => { const used = card.map(text); return mix(PACKS[pack].map((t, i) => [t, pack[0] + i]).filter((p) => used.indexOf(p[0]) < 0).map((p) => p[1])); };
// Keeps what you wrote and what has happened. fresh: other ready-made squares in place of the rest.
function refill(want) { card = card.map((x) => (wrote(x) || (want === pack && hit(x)) ? x : null)); pack = want; const l = ready(); card = card.map((x) => x || l.pop() || null); }
function draw() {
  grid(card.map((x) => ({ text: text(x), on: hit(x) })), tap);
  document.querySelectorAll("[data-pack]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pack === pack));
  $("b-friends").hidden = pack === "goals";
  $("b-solo").hidden = pack !== "goals";
}
function changed() { store(); draw(); count("edited"); }
// Typing replaces an idea or a copied square, on phones too. A phone may drop the selection when the box is tapped, so the first tap brings it back; the next one places the cursor.
let fresh = false;
const whole = () => { fresh = true; $("b-text").setSelectionRange(0, $("b-text").value.length); };
$("b-text").onclick = () => { if (fresh && $("b-text").selectionStart === $("b-text").selectionEnd) whole(); fresh = false; };
$("b-text").oninput = () => { fresh = false; };
function tap(i) {
  open = i;
  $("b-text").value = text(card[i]);
  $("b-did").textContent = hit(card[i]) ? "It didn't happen" : "It happened";
  $("b-did").disabled = !card[i];
  $("b-dlg").showModal();
  whole();
}
function save() {
  const t = $("b-text").value.trim().replace(/\\s+/g, " "), old = card[open];
  if (t !== text(old)) { if (hit(old)) done = done.filter((d) => d !== text(old)); card[open] = t ? { text: t } : null; changed(); }
  $("b-dlg").close();
}
$("b-save").onclick = save;
$("b-text").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); } };
$("b-idea").onclick = () => { const l = ready(); if (l.length) { $("b-text").value = text(l[0]); whole(); } };
$("b-did").onclick = () => { const t = text(card[open]); done = hit(card[open]) ? done.filter((d) => d !== t) : done.concat(t); $("b-dlg").close(); changed(); };
document.querySelectorAll("[data-pack]").forEach((b) => { b.onclick = () => { if (b.dataset.pack !== pack) { refill(b.dataset.pack); store(); draw(); } }; });
$("b-switch").onclick = () => { refill("friends"); store(); draw(); $("b-friends").scrollIntoView({ block: "center" }); };
$("b-shuffle").onclick = () => { refill(pack); card = mix(card); store(); draw(); };
$("b-blank").onclick = () => { if (card.some((x) => wrote(x) || hit(x)) && !window.confirm("Clear the whole card?")) return; card = Array(24).fill(null); done = []; store(); draw(); };
$("b-print").onclick = () => { count("printed"); window.print(); };
$("b-pic").onclick = () => { say(""); getPicture(pack === "world" ? "${BINGO_YEAR} bingo card" : owned($("b-name").value.trim()), card.map((x) => ({ text: text(x), on: hit(x) }))).catch(() => say("The picture didn't work here. Take a screenshot instead.")); };
let link = null;
const about = () => (pack === "goals" ? "My goals for ${BINGO_YEAR}, as a bingo card. " : pack === "world" ? "My ${BINGO_YEAR} predictions, as a bingo card. " : "My ${BINGO_YEAR} bingo card. ") + "Copy it and make it yours: ";
$("b-pub").onclick = async () => {
  if (card.filter(Boolean).length < 5) return say("Fill in at least 5 squares first.");
  $("b-pub").disabled = true;
  say("");
  try {
    const name = $("b-name").value.trim();
    link = await call("-cards", { name, pack, card, done: card.flatMap((x, i) => (hit(x) ? [i] : [])), colour });
    keep("swish_bingo_shared", ((kept("swish_bingo_shared") || "") + " " + link.id).trim().split(" ").slice(-50).join(" "));
    const t = about(), u = encodeURIComponent(link.link), e = encodeURIComponent(t.trim());
    $("b-msg").textContent = t + link.link;
    $("b-named").textContent = name ? owned(name) : "A ${BINGO_YEAR} bingo card";
    $("b-wa").href = "https://wa.me/?text=" + encodeURIComponent(t + link.link);
    $("b-x").href = "https://twitter.com/intent/tweet?text=" + e + "&url=" + u;
    $("b-reddit").href = "https://www.reddit.com/submit?title=" + e + "&url=" + u;
    $("b-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + u;
    $("b-out").hidden = false;
    $("b-native").focus();
  } catch (e) { say(e.message); }
  $("b-pub").disabled = false;
};
for (const k of ["b-wa", "b-x", "b-reddit", "b-fb"]) $(k).onclick = () => count("posted");
$("b-native").hidden = !navigator.share;
$("b-native").onclick = () => navigator.share({ text: about().trim(), url: link.link }).then(() => count("posted")).catch(() => {});
$("b-copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("b-msg").textContent); $("b-copy").textContent = "Copied"; setTimeout(() => { $("b-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", $("b-msg").textContent); }
  count("posted");
};
$("b-down").onclick = async () => { try { await call("-cards/" + link.id, { action: "end" }); $("b-out").hidden = true; say("Taken down."); } catch (e) { say(e.message); } };
$("b-make").onclick = async () => {
  const name = $("b-name").value.trim();
  if (!name) { say("Add your first name."); $("b-name").focus(); return; }
  keep("swish_bingo_name", name);
  $("b-make").disabled = true;
  say("");
  try { const d = await call("", { name, pack, card }); location.href = "/bingo/" + d.token + (ref ? "?ref=" + encodeURIComponent(ref) : ""); } catch (e) { say(e.message); }
  $("b-make").disabled = false;
};
try {
  const s = JSON.parse(kept("swish_bingo"));
  if (Array.isArray(s.card) && s.card.length === 24 && PACKS[s.pack] && Array.isArray(s.done)) { card = s.card; pack = s.pack; done = s.done; }
} catch (e) {}
if (!card) { card = Array(24).fill(null); done = []; pack = firstPack(ref, location.search); refill(pack); }
draw();
count("home");
})();
</script>
</main></body></html>`;
}

// A card somebody shared: to look at, and to copy. drawn: there's a picture of it for the preview.
export function bingoCardPage(origin: string, c: SharedCard, drawn: boolean): string {
  const path = `/bingo/c/${c.id}`, title = cardTitle(c), cfg = JSON.stringify({ id: c.id, pack: c.pack, card: c.card }).replace(/</g, "\\u003c");
  const top = head(origin, path, title, `Copy it and make it yours, or start your own. Free, no account.`, `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-bingo");
  return `${drawn ? top.replaceAll("/og-bingo.png", `${path}.png`) : top}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(title)}</h1>
  <div class="b-grid look" id="b-grid">${cardSquares(c).map((s, i) => `<button disabled class="${i === 12 ? "on free" : s.on ? "on" : ""}">${escapeHtml(s.text)}</button>`).join("")}</div>
  <noscript><p>Copying it needs JavaScript.</p></noscript>
  <button class="f-btn primary big" id="b-take">Make it mine</button>
  <p class="muted" style="margin-top:12px">You get a copy to change, mark, print or play with friends. Free, no account.</p>
  <p><a href="/bingo?ref=card">Start with other ideas instead</a></p>
  <button class="f-link" id="b-down" hidden>Take this card down</button>
  <p id="b-say" role="alert"></p>
  ${feedbackHtml("plan", "bingo-card", "Something wrong with this card? Tell us")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const C = ${cfg};
${countJs("bingo")}
${BINGO_JS}
const $ = (id) => document.getElementById(id), kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
document.querySelectorAll("#b-grid button").forEach(shrink);
$("b-take").onclick = () => {
  let old = null;
  try { old = JSON.parse(kept("swish_bingo")); } catch (e) {}
  if (old && Array.isArray(old.card) && (old.card.some((x) => x && typeof x === "object") || (old.done || []).length) && !window.confirm("This replaces the card you have on this device. Go on?")) return;
  try { localStorage.setItem("swish_bingo", JSON.stringify({ card: C.card, pack: C.pack, done: [] })); } catch (e) { $("b-say").textContent = "This browser doesn't let us keep a card. Try another one."; return; }
  count("copied");
  location.href = "/bingo?ref=copy";
};
if ((kept("swish_bingo_shared") || "").split(" ").indexOf(C.id) >= 0) $("b-down").hidden = false;
$("b-down").onclick = async () => {
  if (!window.confirm("Take this card down? The link stops working.")) return;
  const r = await fetch("/api/bingo-cards/" + C.id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ me: kept("swish_bingo_me"), action: "end" }) }).catch(() => null);
  if (r && r.ok) location.href = "/bingo"; else $("b-say").textContent = "That didn't work. Try again.";
};
count("card");
})();
</script>
</main></body></html>`;
}

export function bingoPage(origin: string, b: BingoLink, v: BingoView): string {
  const path = `/bingo/${b.token}`, cfg = JSON.stringify({ token: b.token, link: origin + path, view: v }).replace(/</g, "\\u003c");
  return `${head(origin, path, `Our ${b.year} bingo: get your card`, "Things that might happen to us this year. Everyone gets their own card, and the first to five in a row wins. No app, no account.", `<meta name="robots" content="noindex">\n<style>${styles}${more}</style>`, "og-bingo")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Our ${b.year} bingo</h1>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <p class="f-head" id="b-head" role="status"></p>
  <div class="box" id="b-join" hidden>
    <h2>Get your card</h2>
    <p>Everyone's card has the same kind of squares in a different order. When something happens, it's marked for all of you. First to five in a row wins.</p>
    <div class="f-box"><label for="b-name">Your first name</label><input id="b-name" autocomplete="given-name" maxlength="60">
      <label for="b-first">Something that might happen to us in ${b.year} (optional)</label><input id="b-first" maxlength="${SQUARE_MAX}" autocomplete="off" placeholder="Sam misses a flight">
      <button class="f-btn primary big" id="b-in">Get my card</button></div>
  </div>
  <p id="b-say" role="alert"></p>
  <h2 id="b-whose"></h2>
  <div class="b-grid" id="b-grid" style="margin-top:0"></div>
  <p class="muted" id="b-hint" style="margin-top:12px"></p>
  <div id="b-mine" hidden>
    <div class="f-box"><label for="b-new">Add a square to everyone's cards</label><input id="b-new" maxlength="${SQUARE_MAX}" autocomplete="off" enterkeyhint="done" placeholder="Something that might happen to us"></div>
    <div class="f-row"><button class="f-btn" id="b-add">Add it</button></div>
    ${COLOUR_ROW}
    <button class="f-btn primary big" id="b-pic">Get a picture of my card</button>
  </div>
  <h2 id="b-send">Send it to the others</h2>
  <p class="f-msg" id="b-msg" style="margin-top:0"></p>
  <div class="f-row"><button class="f-btn primary" id="b-native" hidden>Share\u2026</button><a class="f-btn" id="b-wa" target="_blank" rel="noopener">WhatsApp</a><a class="f-btn" id="b-sms">Messages</a><button class="f-btn" id="b-copy">Copy</button></div>
  <div id="b-log" hidden><h2>What has happened</h2><ul class="f-list" id="b-marks"></ul></div>
  <h2>Who's playing</h2>
  <ul class="f-list" id="b-people"></ul>
  <p>"All of us in one place" won't happen by itself. <a href="/which-days?ref=bingo">Find the dates that work for everyone</a>.</p>
  <p class="muted">Everyone with this link sees the names, squares and marks. Deleted on March 1, ${b.year + 1}.</p>
  <button class="f-link" id="b-end" hidden>Delete this for everyone</button>
  <p><a href="/bingo?ref=bingo">Make a card of your own</a></p>
  <dialog id="b-dlg" aria-labelledby="b-t-text">
    <p id="b-t-text"></p><p class="muted" id="b-t-by"></p>
    <div class="f-row"><button class="f-btn primary" id="b-did">It happened</button><button class="f-btn" id="b-drop">Take it off</button><button class="f-btn" id="b-close">Close</button></div>
  </dialog>
  ${feedbackHtml("plan", "bingo", "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a><a href="/support">Help</a></footer>
<script>
(() => {
const D = ${cfg};
${countJs("bingo")}
${COMMON_JS}
${SHARE_LINKS_JS}
let v = D.view, look = 0, open = "", news = "";
const text = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }; // unchanged text isn't read out again
const mine = () => v.people.find((p) => p.mine), order = () => v.marks.map((m) => m.square), date = (at) => new Date(at).toLocaleDateString([], { month: "short", day: "numeric" });
const squares = (p) => { const l = order(); return p.card.map((c) => ({ text: v.squares[c].text, on: l.indexOf(c) >= 0 })); };
const togo = (n) => (n === 1 ? "1 square to go" : n + " squares to go");
function draw(d) {
  v = d;
  const me1 = mine(), marks = order(), s = standings(v.people, marks), p = v.people.find((x) => x.id === look) || me1 || v.people[0], can = !!me1 && p === me1;
  text("b-head", !v.people.length ? "Nobody is playing yet." : s.won ? list(s.names) + " got bingo first, on " + date(v.marks[s.at].at) + "." : s.names.length ? "No bingo yet. " + list(s.names) + (s.names.length > 1 ? " are" : " is") + " closest: " + togo(s.away) + "." : "No bingo yet. Tap a square when it happens.");
  $("b-join").hidden = !!me1;
  $("b-mine").hidden = !can;
  text("b-whose", !p ? "" : can ? "Your card" : p.name + "'s card");
  if (p) grid(squares(p), can ? tap : null); else $("b-grid").replaceChildren();
  text("b-hint", !p ? "" : can ? "Tap a square when it has happened. It's marked for everyone who has it." : me1 ? "" : "Yours will be different.");
  const say1 = news || "${b.year} bingo: we each get a card of things that might happen to us this year. First to five in a row wins. Get yours: " + D.link;
  text("b-send", news ? "Tell the others" : "Send it to the others");
  text("b-msg", say1);
  const l = shareLinks(say1);
  $("b-wa").href = l.whatsapp;
  $("b-sms").href = l.sms;
  $("b-log").hidden = !v.marks.length;
  $("b-marks").replaceChildren(...v.marks.slice().reverse().map((m) => { const li = node("li"), n = node("span", "n", v.squares[m.square].text); n.append(node("small", "", date(m.at) + (m.by ? ", marked by " + m.by : ""))); li.append(n); return li; }));
  $("b-people").replaceChildren(...v.people.map((x) => {
    const li = node("li"), n = node("span", "n", x.name + (x.mine ? " (you)" : "")), sc = score(x.card, marks);
    n.append(node("small", "", (sc.lines ? (sc.lines === 1 ? "Bingo" : sc.lines + " lines") : togo(sc.away)) + ", " + sc.done + " marked"));
    li.append(n);
    if (x !== p) { const b = node("button", "", "See card"); b.style.margin = "0"; b.setAttribute("aria-label", "See " + x.name + "'s card"); b.onclick = () => { look = x.id; draw(v); $("b-whose").scrollIntoView({ block: "start" }); }; li.append(b); }
    if (x.can_remove) { const b = node("button", "", "\\u00d7"); b.setAttribute("aria-label", "Remove " + x.name); b.onclick = () => { if (window.confirm("Remove " + x.name + " and their card?")) act({ action: "remove", id: x.id }, b); }; li.append(b); }
    return li;
  }));
  $("b-end").hidden = !v.owner;
}
async function act(body, button) {
  button.disabled = true;
  say("");
  let done = null;
  try { const d = await call("/" + D.token, body); if (d.ended) location.href = "/bingo"; else { done = d; draw(d); } }
  catch (e) { if (e.status === 404 && body.action !== "mark" && body.action !== "drop") location.reload(); say(e.message); }
  button.disabled = false;
  return done;
}
function tap(i) {
  open = mine().card[i];
  const q = v.squares[open], m = v.marks.find((x) => x.square === open);
  text("b-t-text", q.text);
  text("b-t-by", m ? "Happened on " + date(m.at) + (m.by ? ", marked by " + m.by : "") + "." : q.by ? q.by + " wrote this one." : "");
  $("b-did").textContent = m ? "It didn't happen" : "It happened";
  $("b-drop").hidden = !q.can_remove;
  $("b-dlg").showModal();
}
$("b-did").onclick = async () => {
  const was = v.marks.some((m) => m.square === open), t = v.squares[open].text, before = standings(v.people, order()).won;
  $("b-dlg").close();
  news = "";
  const d = await act({ action: was ? "unmark" : "mark", square: open }, $("b-did"));
  if (!d || was) return;
  const s = standings(d.people, order()), n = d.people.filter((p) => p.card.indexOf(open) >= 0).length;
  news = "${b.year} bingo: \\u201c" + t + "\\u201d just happened. " + (s.won && !before ? "Bingo for " + list(s.names) + "! " : "") + "See your card: " + D.link;
  draw(d);
  say("Marked on " + (n === 1 ? "1 card." : n + " cards."));
};
$("b-drop").onclick = () => { if (!window.confirm("Take this off everyone's cards?")) return; $("b-dlg").close(); act({ action: "drop", square: open }, $("b-drop")); };
$("b-in").onclick = async () => {
  const name = $("b-name").value.trim();
  if (!name) { say("Add your first name."); $("b-name").focus(); return; }
  keep("swish_bingo_name", name);
  look = 0;
  const first = $("b-first").value.trim(), d = await act({ action: "join", name, text: first }, $("b-in"));
  if (!d) return;
  if (first) say(placed(d, mine().name) || "You're in, but your square wasn't added. It may already be in the game.");
  $("b-whose").scrollIntoView({ block: "start" });
};
const add = async () => {
  const t = $("b-new").value.trim();
  if (!t) { $("b-new").focus(); return; }
  const d = await act({ action: "add", text: t }, $("b-add"));
  if (d) { $("b-new").value = ""; say(placed(d, mine().name)); }
};
$("b-add").onclick = add;
$("b-new").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); add(); } };
$("b-pic").onclick = () => { say(""); getPicture(owned(mine().name), squares(mine())).catch(() => say("The picture didn't work here. Take a screenshot instead.")); };
$("b-end").onclick = () => { if (window.confirm("Delete this and everyone's cards? This can't be undone.")) act({ action: "end" }, $("b-end")); };
$("b-wa").onclick = $("b-sms").onclick = () => count("shared");
$("b-native").hidden = !navigator.share;
$("b-native").onclick = () => navigator.share({ text: $("b-msg").textContent }).then(() => count("shared")).catch(() => {});
$("b-copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("b-msg").textContent); $("b-copy").textContent = "Copied"; setTimeout(() => { $("b-copy").textContent = "Copy"; }, 2000); } catch (e) { window.prompt("Copy this:", $("b-msg").textContent); }
  count("shared");
};
const again = () => call("/" + D.token, {}).then(draw).catch((e) => { if (e.status === 404) location.reload(); });
draw(v);
again();
count("link");
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("b-dlg").open) again(); });
})();
</script>
</main></body></html>`;
}
