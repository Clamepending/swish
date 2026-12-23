// /play/<game>: for small multiplayer games, where the usual problem is an empty lobby. A visitor taps when they'll be on and
// sees how many others will be, with no account and no name. Playing with friends instead? The link maker is on the same page.
//
// Everyone is shown the same few times, chosen by us, so a handful of players land together instead of spreading out.
// To add a game, add it to GAMES: links on a plan's page are only ever made clickable for addresses in this list.
// Page script rules: no backticks, no dollar-brace except the constants filled in here.
import { feedbackHtml } from "./feedback";
import { groupLinkWidget, head, widgetStyles } from "./guides";
import { escapeHtml } from "./pages";

type Game = { slug: string; name: string; url: string; about: string; minutes: number };
export const GAMES: Game[] = [
  { slug: "cal-theft-auto", name: "Cal Theft Auto", url: "https://caltheftauto.vibe-research.net", about: "A free multiplayer game in your browser, set in San Francisco.", minutes: 60 },
];
export const gameAt = (location: string | null) => GAMES.find((g) => g.url === location) ?? null;

const HOUR = 3600000, DAY = 24 * HOUR;
// The next four: every day at 03:00 UTC (evening in the Americas), and at 19:00 UTC on Saturday and Sunday (evening in Europe).
export function playTimes(now: number): number[] {
  const out: number[] = [];
  for (let d = Math.floor(now / DAY) * DAY; out.length < 4; d += DAY) {
    const weekend = [0, 6].includes(new Date(d).getUTCDay());
    for (const h of weekend ? [3, 19] : [3]) if (d + h * HOUR > now + HOUR / 2 && out.length < 4) out.push(d + h * HOUR);
  }
  return out;
}

export function playIcs(g: Game, start: number, page: string): string {
  const at = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Swish//Play//EN", "BEGIN:VEVENT", `UID:play-${g.slug}-${start}@swish.vibe-research.net`, `DTSTAMP:${at(start)}`, `DTSTART:${at(start)}`,
    `DTEND:${at(start + g.minutes * 60000)}`, `SUMMARY:${g.name}`, `LOCATION:${g.url}`, `DESCRIPTION:Who else is on: ${page}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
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
#p-say { min-height: 1.5em; margin: 12px 0 0; }
`;

export function playPage(origin: string, slug: string): string | null {
  const g = GAMES.find((x) => x.slug === slug);
  if (!g) return null;
  const name = escapeHtml(g.name);
  return `${head(origin, `/play/${g.slug}`, `When will people be on? ${g.name} · Swish`, `See when other people will be playing ${g.name}, and say when you will. One tap, no account.`, `<style>${widgetStyles}${styles}</style>`, "og-plan")}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>When will people be on ${name}?</h1>
  <p class="lede">${escapeHtml(g.about)} Tap the times you'll play, so others know to turn up. No account, no name.</p>
  <div id="p-times"></div>
  <p id="p-say" role="status"></p>
  <noscript><p>This page needs JavaScript.</p></noscript>
  <div class="prow"><a class="pbtn primary" href="${escapeHtml(g.url)}">Play now</a><a class="pbtn" id="p-cal" hidden>Add to calendar</a></div>
  ${groupLinkWidget({ what: g.name, ref: `play-${g.slug}`, days: "evenings", hour: 20, minutes: g.minutes, oneField: true, where: g.url, heading: "Playing with friends?", intro: "Get a link for your group chat. Everyone taps when they can play." })}
  ${feedbackHtml("plan", `play-${g.slug}`, "Not for you? Tell us why")}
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
call().then(draw).catch((e) => { $("p-say").textContent = e.message; });
})();
</script>
</main></body></html>`;
}
