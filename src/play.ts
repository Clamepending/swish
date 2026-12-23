// /play/<game>: for small multiplayer games and clubs, where the usual problem is an empty lobby. A visitor taps when they'll be
// on and sees how many others will be, with no account and no name. Playing with friends instead? The link maker is on the same page.
//
// Everyone is shown the same few times, so a handful of players land together instead of spreading out.
//
// GAMES are ours: in search, and their address becomes a button on a friends' plan. Anyone can make a page for their own at /play.
// Those are written by strangers, so they get a random ending, stay out of search, and show the real host name on the button.
//
// The badge (/play/<game>/badge.svg) goes in a README or a lobby. It says "in 5 hours" because an image can't know a time zone.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { feedbackHtml } from "./feedback";
import { footer, groupLinkWidget, head, widgetStyles } from "./guides";
import { escapeHtml } from "./pages";
import type { Game } from "./play-view";

export { badgeSvg, playStatus, playTimes, type Game } from "./play-view";

export const GAMES: (Game & { url: string })[] = [
  { slug: "cal-theft-auto", name: "Cal Theft Auto", url: "https://caltheftauto.vibe-research.net", about: "A free multiplayer game in your browser, set in San Francisco.", minutes: 60 },
];
export const gameAt = (location: string | null) => GAMES.find((g) => g.url === location) ?? null;

export const icsText = (t: string) => t.replace(/[\\;,]/g, "\\$&");
export function playIcs(g: Game, start: number, page: string): string {
  const at = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Play//EN", "BEGIN:VEVENT", `UID:play-${g.slug}-${start}@swish.vibe-research.net`, `DTSTAMP:${at(start)}`, `DTSTART:${at(start)}`,
    `DTEND:${at(start + g.minutes * 60000)}`, `SUMMARY:${icsText(g.name)}`, ...(g.url ? [`LOCATION:${g.url}`] : []), `DESCRIPTION:Who else is on: ${page}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
}

const styles = `
main { max-width: 560px; }
.ptime { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; width: 100%; min-height: 56px; padding: 12px 14px; margin: 0 0 8px; border: 0; border-radius: 10px; background: var(--soft); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.ptime .when { flex: 1; font-size: 16px; }
.ptime .who { font-size: 14px; color: var(--muted); }
.ptime[aria-pressed=true] { outline: 2px solid var(--text); }
.ptime[aria-pressed=true] .who { color: var(--text); }
.prow { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 0; }
.pbtn { display: inline-block; min-height: 44px; padding: 11px 16px; box-sizing: border-box; border: 0; border-radius: 8px; background: var(--soft); }
.pbtn.primary { background: var(--text); color: var(--bg); }
#p-times { margin-top: 20px; }
main img { max-width: 100%; height: auto; margin: 12px 0 4px; vertical-align: middle; }
main p.small { margin: 12px 0 0; } #m-form { margin-top: 14px; }
.own { margin: 22px 0 0; } .own summary { cursor: pointer; min-height: 40px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--soft); border-radius: 8px; padding: 10px 12px; font-size: 13px; }
.small { font-size: 13px; }
main input.big { display: block; width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); margin: 4px 0 14px; }
#p-say { min-height: 1.5em; margin: 12px 0 0; }
`;

const markdownBadge = (page: string) => `[![Who's on](${page}/badge.svg)](${page})`;
const htmlBadge = (page: string) => `<a href="${page}"><img src="${page}/badge.svg" alt="See who's on" height="32"></a>`;
const snippets = (page: string) => `<p class="small muted">For a README or a forum:</p><pre><code>${escapeHtml(markdownBadge(page))}</code></pre>
    <p class="small muted">For a website or a game's lobby:</p><pre><code>${escapeHtml(htmlBadge(page))}</code></pre>
    <p class="small muted">To draw it yourself: <a href="${escapeHtml(new URL(page).pathname)}/status.json">status.json</a>, readable from any site.</p>`;

export function playPage(origin: string, g: Game): string {
  const name = escapeHtml(g.name), page = `${origin}/play/${g.slug}`, ours = g.daily === undefined;
  return `${head(origin, `/play/${g.slug}`, `When will people be on? ${g.name} · Swish`, `See when other people will be playing ${g.name}, and say when you will. One tap, no account.`, `<style>${widgetStyles}${styles}</style>${ours ? "" : '<meta name="robots" content="noindex">'}`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>When will people be on ${name}?</h1>
  <p class="lede">${escapeHtml(g.about)} Tap the times you'll play, so others know to turn up. No account, no name.</p>
  <div id="p-times"></div>
  <p id="p-say" role="status"></p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="prow">${g.url ? `<a class="pbtn primary" href="${escapeHtml(g.url)}" rel="${ours ? "noopener" : "noopener nofollow ugc"}">${ours ? "Play now" : `Open ${escapeHtml(new URL(g.url).hostname)}`}</a>` : ""}<a class="pbtn" id="p-cal" hidden>Add to calendar</a></div>
  ${groupLinkWidget({ what: g.name, ref: `play-${ours ? g.slug : "page"}`, days: "evenings", hour: 20, minutes: g.minutes, oneField: true, where: g.url ?? undefined, heading: "Playing with friends?", intro: "Get a link for your group chat. Everyone taps when they can play." })}
  <details class="own"><summary>Is this yours? Put a live badge on your site</summary>
    <p><img src="/play/${g.slug}/badge.svg" alt="The badge" height="32"></p>
    ${snippets(page)}
    <p id="p-del" hidden><button class="pbtn" id="p-delete">Delete this page</button></p>
  </details>
  ${ours ? "" : `<p class="small muted">Made by one of its players or makers, not by Swish. <a href="/support">Report a problem</a>. <a href="/play">Make one for your game</a></p>`}
  ${feedbackHtml("plan", `play-${g.slug}`.slice(0, 80), "Not for you? Tell us why")}
  <footer><a href="/">What is Swish?</a><a href="/privacy">Privacy</a></footer>
<script>
(() => {
const GAME = ${JSON.stringify(g.slug)};
const $ = (id) => document.getElementById(id);
// A random code that marks this browser's taps, so they can be undone and aren't counted twice.
let me = null;
try { me = localStorage.getItem("swish_play"); } catch (e) {}
if (!/^[0-9a-f]{32}$/.test(me || "")) {
  me = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem("swish_play", me); } catch (e) {}
}
const when = (iso) => new Date(iso).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
async function call(body) {
  const r = await fetch("/api/play/" + GAME, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ me }, body || {})) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
  return d;
}
function draw(d) {
  $("p-times").replaceChildren(...d.times.map((t) => {
    const others = t.count - (t.mine ? 1 : 0);
    const b = document.createElement("button");
    b.className = "ptime";
    b.setAttribute("aria-pressed", String(t.mine));
    const w = document.createElement("span"), c = document.createElement("span");
    w.className = "when"; w.textContent = when(t.start);
    c.className = "who"; c.textContent = t.mine ? (others ? "You and " + others + (others === 1 ? " other" : " others") : "You, so far") : t.count ? t.count + " will be on" : "Be the first";
    b.append(w, c);
    b.onclick = async () => {
      b.disabled = true;
      try {
        draw(await call({ start: t.start, on: !t.mine }));
        $("p-say").textContent = t.mine ? "Taken back." : others ? "See you there. " + others + (others === 1 ? " other person" : " other people") + " will be on." : "You're in. Send this page to someone so you're not alone.";
        if (!t.mine) { $("p-cal").href = "/play/" + GAME + ".ics?start=" + encodeURIComponent(t.start); $("p-cal").hidden = false; }
      } catch (e) { $("p-say").textContent = e.message; b.disabled = false; }
    };
    return b;
  }));
}
// Whoever made this page can delete it, from the browser they made it in.
let own = null;
try { own = localStorage.getItem("swish_play_own_" + GAME); } catch (e) {}
if (own) {
  $("p-del").hidden = false;
  $("p-delete").onclick = async () => {
    if (!window.confirm("Delete this page? The badge will stop working.")) return;
    const r = await fetch("/api/play/" + GAME + "/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: own }) });
    if (r.ok) { localStorage.removeItem("swish_play_own_" + GAME); location.href = "/play"; } else $("p-say").textContent = "Couldn't delete it. Try again.";
  };
}
call().then(draw).catch((e) => { $("p-say").textContent = e.message; });
})();
</script>
</main></body></html>`;
}

// /play: make a page for your own game or club.
export function playIndexPage(origin: string): string {
  return `${head(origin, "/play", "Fix your empty lobby: see when players will be on · Swish", "A free page and live badge for your multiplayer game or club. Players tap when they'll be on and see who else will be. No account.", `<style>${widgetStyles}${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>Nobody on? Fix your empty lobby.</h1>
  <p class="lede">Get a page where players tap when they'll be on and see how many others will be there. Put its live badge in your
    lobby or README. Free, and nobody needs an account.</p>
  <p><img src="/play/${GAMES[0].slug}/badge.svg" alt="An example badge" height="32"></p>
  <div id="m-form">
    <label for="m-name">Your game or club</label><input class="big" id="m-name" maxlength="40" placeholder="Tuesday Chess">
    <label for="m-url">Its web address (optional)</label><input class="big" id="m-url" maxlength="200" inputmode="url" placeholder="https://">
    <label for="m-time">When people usually play, in your time</label><input class="big" id="m-time" type="time" value="20:00">
    <button class="pbtn primary" id="m-go">Make the page</button>
  </div>
  <div id="m-done" hidden>
    <p><strong>It's ready.</strong> <a id="m-link"></a></p>
    <p>Now put the badge where players look. It updates by itself.</p>
    <p class="small muted">For a README or a forum:</p><pre><code id="m-md"></code></pre>
    <p class="small muted">For a website or a game's lobby:</p><pre><code id="m-html"></code></pre>
    <p class="small muted">Only this browser can delete the page. It's removed by itself if nobody taps for 60 days.</p>
  </div>
  <p id="p-say" role="status"></p>
  <h2>See one</h2>
  <ul>${GAMES.map((g) => `<li><a href="/play/${g.slug}">${escapeHtml(g.name)}</a></li>`).join("")}</ul>
  <p class="small muted">Make pages only for games and clubs you run or play. No adult content, gambling for money, or anything against our <a href="/terms">terms</a>.</p>
  ${footer}
<script>
(() => {
const $ = (id) => document.getElementById(id);
$("m-go").onclick = async () => {
  const name = $("m-name").value.trim(), url = $("m-url").value.trim(), t = $("m-time").value.split(":").map(Number);
  if (!name) { $("p-say").textContent = "What's it called?"; $("m-name").focus(); return; }
  if (t.length < 2 || t.some(isNaN)) { $("p-say").textContent = "Pick a time."; return; }
  const at = new Date();
  at.setHours(t[0], t[1], 0, 0);
  $("m-go").disabled = true;
  $("p-say").textContent = "";
  try {
    const r = await fetch("/api/play", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ name, daily: at.toISOString().slice(11, 16) }, url ? { url: url.includes("://") ? url : "https://" + url } : {})) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
    try { localStorage.setItem("swish_play_own_" + d.slug, d.secret); } catch (e) {}
    $("m-link").href = $("m-link").textContent = d.page;
    $("m-md").textContent = d.markdown;
    $("m-html").textContent = d.html;
    $("m-form").hidden = true;
    $("m-done").hidden = false;
  } catch (e) { $("p-say").textContent = e.message; }
  $("m-go").disabled = false;
};
})();
</script>
</main></body></html>`;
}
export const playSnippets = (page: string) => ({ markdown: markdownBadge(page), html: htmlBadge(page) });
