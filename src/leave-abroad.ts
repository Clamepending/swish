// The leave planner in French (/conges-2027), German (/brueckentage-2027) and Turkish (/izin-2027): days of leave and a region in, the best breaks and a picture out.
// The words are in src/leave-words.ts. Like /time-off, everything is in the address, and it works without a script.
import { countJs, from, styles } from "./days-off";
import { head } from "./guides";
import { COUNTRIES, LEAVE_MAX, ownList, planLeave, type Planned, type Style } from "./holidays";
import { totalOff } from "./leave-image";
import { LANGUAGES, type Language } from "./leave-words";
import { escapeHtml } from "./pages";
import { more, PICTURE_JS, readDays, SHARE_JS } from "./time-off";

export const languageAt = (path: string) => LANGUAGES.find((l) => l.path === path.replace(/\/$/, ""));
export const shortAddress = (path: string) => LANGUAGES.find((l) => l.shorts.includes(path));
// For /time-off/germany.png?lang=de&land=bayern: the words, with the region's name on the picture, and the holidays it adds.
export function pictureIn(country: string, q: URLSearchParams): { words: Language; also: string } | undefined {
  const l = LANGUAGES.find((x) => x.lang === q.get("lang") && x.country === country), r = l?.regions.find((x) => x.slug && x.slug === q.get("land"));
  return l && { words: r ? { ...l, place: `${r.name}, 2027` } : l, also: r?.also ?? "" };
}
export const languagePaths = () => LANGUAGES.map((l) => l.path);

export function abroadPage(origin: string, l: Language, q: URLSearchParams, today: string): string {
  const t = l.t, typed = q.get("days"), days = readDays(typed) ?? l.days, region = l.regions.find((r) => r.slug === q.get("land")) ?? l.regions[0], like = (["best", "weekends", "weeks"] as Style[]).find((s) => s === q.get("like")) ?? "best";
  const country = ownList(COUNTRIES.find((c) => c.slug === l.country)!, null, region.also), plan = planLeave([{ country, days }], from(today), like), off = totalOff(plan), key = (d: string) => d.slice(5).replace("-", "");
  const weekday = country.days.filter((d) => ![0, 6].includes(new Date(d.date).getUTCDay())), named = (b: Planned) => weekday.filter((d) => d.date >= b.start && d.date <= b.end).map((d) => l.names[key(d.date)]).join(", ");
  const row = (b: Planned) => `<li><b>${escapeHtml(l.span(b.start, b.end))}</b><small>${escapeHtml(`${b.take[0].length ? t.row(b.days, b.take[0].length, l.list(b.take[0])) : t.freeRow(b.days)} ${named(b)}.`)}</small></li>`;
  const mine = `days=${days}${region.slug ? `&land=${region.slug}` : ""}${like === "best" ? "" : `&like=${like}`}`, picture = `/time-off/${l.country}.png?${mine}&lang=${l.lang}`;
  const text = t.sendText(plan.used[0], off, `${origin}${l.path}?${mine}&ref=friend`), ref = /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(q.get("ref") ?? "") ? q.get("ref")! : "";
  const rest = days - plan.used[0], places = l.regions.map((r) => `<option value="${r.slug}"${r === region ? " selected" : ""}>${escapeHtml(r.name)}</option>`).join("");
  const html = `${head(origin, l.path, `${t.title} \u00b7 Swish`, t.description, `<style>${styles}${more}</style>`, "og-time-off", l.lang)}
<body><main>
  <a class="brand" href="/">Swish</a>
  <h1>${escapeHtml(t.h1)}</h1>
  <p class="lede">${escapeHtml(t.lede)}</p>
  ${typed !== null && readDays(typed) === null ? `<p role="alert"><b>${escapeHtml(t.wrong(LEAVE_MAX))}</b></p>` : ""}
  <form class="f" action="${l.path}" method="get">
    <label for="f-days">${escapeHtml(t.howMany)}</label><input id="f-days" name="days" type="number" inputmode="numeric" min="1" max="${LEAVE_MAX}" required value="${days}">
    ${l.regions.length > 1 ? `<label for="f-land">${escapeHtml(t.where)}</label><select id="f-land" name="land">${places}</select>` : ""}
    <fieldset class="c-pick"><legend>${escapeHtml(t.like)}</legend>${Object.entries(t.likes).map(([v, w]) => `<label><input type="radio" name="like" value="${v}"${v === like ? " checked" : ""}>${escapeHtml(w)}</label>`).join("")}</fieldset>${ref ? `<input type="hidden" name="ref" value="${escapeHtml(ref)}">` : ""}
    <button class="c-btn primary">${escapeHtml(t.button)}</button>
  </form>
  ${plan.breaks.length ? `<p class="sum">${escapeHtml(l.title(plan.used[0], off))}</p>
  <p>${escapeHtml(t.sum(plan.off, plan.breaks.length, plan.free.length))}${rest ? ` ${escapeHtml(t.spare(rest))}` : ""}</p>
  <ul class="list">${plan.breaks.map(row).join("")}</ul>` : `<p class="sum">${escapeHtml(t.none)}</p>`}
  ${plan.free.length ? `<h2>${escapeHtml(t.free)}</h2><ul class="list">${plan.free.map(row).join("")}</ul>` : ""}
  ${plan.breaks.length ? `<h2>${escapeHtml(t.picture)}</h2>
  <img class="y-pic" src="${escapeHtml(picture)}" width="1080" height="1440" loading="lazy" alt="${escapeHtml(`${l.title(plan.used[0], off)}. ${plan.breaks.map((b) => l.range(b.start, b.end)).join(", ")}.`)}">
  <div class="c-row"><button class="c-btn primary" id="y-share" hidden>${escapeHtml(t.share)}</button><a class="c-btn" id="y-save" href="${escapeHtml(picture)}" download="${l.path.slice(1)}.png">${escapeHtml(t.save)}</a></div>
  <h2>${escapeHtml(t.send)}</h2>
  <p class="hint" id="s-text">${escapeHtml(text)}</p>
  <div class="c-row"><button class="c-btn primary" id="s-native" hidden>${escapeHtml(t.more)}</button><a class="c-btn primary" id="s-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">WhatsApp</a><button class="c-btn" id="s-copy" hidden data-done="${escapeHtml(t.copied)}" data-ask="${escapeHtml(t.copyThis)}">${escapeHtml(t.copy)}</button></div>` : ""}
  <h2>${escapeHtml(t.table)}</h2>
  <div class="t-wrap"><table><thead><tr>${t.tableHead.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>
  ${[5, 10, 15, 20, 25, 30].map((n) => [n, planLeave([{ country, days: n }], from(today), like)] as const).map(([n, p]) => `<tr><td><a href="${escapeHtml(`${l.path}?${mine.replace(/^days=\d+/, `days=${n}`)}`)}">${t.dayCount(n)}</a></td><td>${t.dayCount(p.used[0])}</td><td>${t.dayCount(totalOff(p))}</td></tr>`).join("")}
  </tbody></table></div>
  <h2>${escapeHtml(t.holidays)}</h2>
  <ul class="list">${weekday.map((d) => `<li>${escapeHtml(l.long(d.date))}<small>${escapeHtml(l.names[key(d.date)])}</small></li>`).join("")}</ul>
  <p>${escapeHtml(t.about)} <a href="${t.source[1]}" rel="noopener">${escapeHtml(t.source[0])}</a>.</p>
  <p class="hint">${escapeHtml(t.private)}</p>
  <footer><a href="/time-off/${l.country}" hreflang="en">${escapeHtml(t.english)}</a><a href="/calendar-2027/${l.country}" hreflang="en">${escapeHtml(t.calendar)}</a>${LANGUAGES.filter((x) => x !== l).map((x) => `<a href="${x.path}" hreflang="${x.lang}">${escapeHtml(x.t.h1)}</a>`).join("")}<a href="/privacy" hreflang="en">${escapeHtml(t.policy)}</a></footer>
</main>
<script>
(() => {
${countJs(l.tool)}
const $ = (id) => document.getElementById(id);
count("plan");
${SHARE_JS}
${PICTURE_JS}
})();
</script></body></html>`;
  return plan.breaks.length ? html.replaceAll("/og-time-off.png", `${escapeHtml(picture)}&amp;wide=1`).replace(/(og:image:alt" content=")[^"]*/, `$1${escapeHtml(l.title(plan.used[0], off))}`) : html;
}
