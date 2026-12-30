// /calendar-2027 and /calendar-2027/uk: a 2027 calendar on one page to print or send, with the public holidays, and the best days of leave if
// you say how many you have. The sheet itself is src/wall-calendar.ts. Nothing is stored; the days of leave are only in the address.
import { cap, countJs, days, long, styles } from "./days-off";
import { feedbackHtml } from "./feedback";
import { footer, head, trail } from "./guides";
import { COUNTRIES, LEAVE_MAX, planLeave, type Country } from "./holidays";
import { planTitle } from "./leave-image";
import { escapeHtml } from "./pages";
import { qrMatrix } from "./qr";
import { PAPERS, sheet, toPdf, toSvg, type Paper } from "./wall-calendar";

const PATH = "/calendar-2027", DEFAULT = 10;
export const calendarPaths = () => [PATH, ...COUNTRIES.map((c) => `${PATH}/${c.slug}`)];
// What people there print on, and what they call the days.
const paperOf = (c: Country): Paper => (["us", "canada", "mexico", "philippines"].includes(c.slug) ? "letter" : "a4");
const DAYS: Record<string, string> = { uk: "UK bank holidays", ireland: "Irish bank holidays", us: "US federal holidays", philippines: "Philippines holidays", canada: "Canadian holidays" };
const holidaysOf = (c: Country) => DAYS[c.slug] ?? `${c.short} public holidays`;
const PAPER_NAMES: Record<Paper, string> = { a4: "A4", letter: "US Letter" };

// The file, as a PDF or as the picture on the page. "from" is the day the plan starts: tomorrow, or January 1.
export function calendarFile(origin: string, c: Country, kind: "pdf" | "svg", leave: number | null, asked: string | null, from: string): Uint8Array | string {
  const plan = leave ? planLeave([{ country: c, days: leave }], from, "best") : null, title = plan?.breaks.length ? planTitle(c, plan) : undefined;
  const s = sheet({ country: c, paper: asked && asked in PAPERS ? (asked as Paper) : paperOf(c), plan: title ? plan : null, title, qr: qrMatrix(`${origin}${PATH}/${c.slug}?ref=paper`, "M")!, link: `${origin}${PATH}/${c.slug}?ref=pdf` });
  const name = `2027 calendar with ${holidaysOf(c)}`;
  return kind === "pdf" ? toPdf(s, name) : toSvg(s, name);
}

const more = `
.w-pic { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
.f label { display: block; font-weight: 500; margin: 12px 0 6px; }
.f input { font: inherit; width: 100%; min-height: 48px; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); }
.f .c-btn { width: 100%; min-height: 54px; font-size: 18px; margin: 14px 0 0; }
main .w-next { margin-top: 14px; }
`;
// Page script: no backticks, no dollar-brace. Downloads are counted by the server (calendarSheet in index.ts).
const JS = `const pdf = document.getElementById("w-pdf"), send = document.getElementById("w-send");
if (pdf && typeof File === "function" && navigator.canShare && navigator.canShare({ files: [new File([""], "a.pdf", { type: "application/pdf" })] })) {
  send.hidden = false;
  let file = null;
  const load = () => (file = file || fetch(pdf.href).then((r) => r.blob()).then((b) => new File([b], send.dataset.name, { type: "application/pdf" })).catch(() => { file = null; }));
  // Fetched before the tap: a phone only shares right after one.
  send.addEventListener("pointerdown", load); send.addEventListener("focus", load);
  send.onclick = async () => { const f = await load(); if (!f) return pdf.click(); navigator.share({ files: [f] }).then(() => count("sent")).catch((e) => { if (e.name === "NotAllowedError") pdf.click(); }); };
}`;
const page = (origin: string, path: string, title: string, description: string, body: string, crumbs: { ld: string; nav: string }, noindex = false) =>
  `${head(origin, path, `${title} \u00b7 Swish`, description, `${noindex ? `<meta name="robots" content="noindex">\n` : ""}${crumbs.ld}<style>${styles}${more}</style>`, "og-time-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  ${crumbs.nav}${body}
  ${feedbackHtml("plan", "calendar", "Something wrong, or missing? Tell us")}
  ${footer}
<script>
(() => {
${countJs("calendar")}
count("home");
${JS}
})();
</script>
</main></body></html>`;
// Our own free book on another site of ours, for people who are printing anyway.
const BOOK = `<p>Printing things for the new year? Here's <a href="https://pencilbound.vibe-research.net/books/newyear?ref=swish-calendar">a free New Year puzzle book</a>, 24 puzzles with answers, from our sister site Pencilbound.</p>`;
const others = (c?: Country) => `<ul class="pairs">${COUNTRIES.filter((x) => x.slug !== c?.slug).map((x) => `<li><a href="${PATH}/${x.slug}">2027 calendar with ${escapeHtml(holidaysOf(x))}</a></li>`).join("")}</ul>`;

export function calendarHubPage(origin: string, problem = ""): string {
  return page(origin, PATH, "2027 calendar with public holidays: free printable PDF, one page", `A free 2027 calendar on one page for ${COUNTRIES.length} countries, with the public holidays marked. Add your days of leave and it marks the best ones to book. A4 or US Letter, no account.`,
    `<h1>A 2027 calendar with your holidays on it</h1>
  ${problem ? `<p class="error">${escapeHtml(problem)}</p>` : ""}
  <p>One page to print or send, free. It has the public holidays where you live. Say how many days of leave you have, and it marks the best ones to book too.</p>
  <h2>Pick your country</h2>
  ${others()}
  ${BOOK}`, trail(origin, [["2027 calendar", PATH]]), !!problem);
}

export function calendarPage(origin: string, c: Country, leave: number | null, from: string): string {
  const path = `${PATH}/${c.slug}`, plan = leave ? planLeave([{ country: c, days: leave }], from, "best") : null, title = plan?.breaks.length ? planTitle(c, plan) : "", own = c.own ? escapeHtml(c.own) : "", q = [title ? `days=${leave}` : "", own].filter(Boolean).join("&amp;");
  const mine = paperOf(c), other: Paper = mine === "a4" ? "letter" : "a4", file = (end: string, extra = "") => { const l = [q, extra].filter(Boolean).join("&amp;"); return `${path}.${end}${l ? `?${l}` : ""}`; };
  const what = holidaysOf(c), weekdays = c.days.filter((d) => ![0, 6].includes(new Date(d.date).getUTCDay()));
  const html = page(origin, path, `2027 calendar with ${what}: free printable PDF`, `A free 2027 calendar on one page with all ${c.days.length} ${what}. Print it on A4 or US Letter, or send the PDF. Add your days of leave to see the best ones to book. No account.`,
    `<h1>2027 calendar with ${escapeHtml(what)}</h1>
  <p>${title ? `<b>${escapeHtml(title)}.</b> Orange days are the ones to book.` : "One page, free to print or send."}</p>
  <div class="c-row"><a class="c-btn primary" id="w-pdf" href="${file("pdf")}">Get the PDF (${PAPER_NAMES[mine]})</a><button class="c-btn" id="w-send" data-name="2027-calendar-${c.slug}.pdf" hidden>Send the PDF</button><a class="c-btn" href="${file("pdf", `paper=${other}`)}">${PAPER_NAMES[other]} size</a></div>
  <img class="w-pic" src="${file("svg")}" width="${PAPERS[mine][0]}" height="${PAPERS[mine][1]}" alt="${escapeHtml(`2027 calendar for ${c.name} on one page, with ${what} marked${title ? ` and the best days to book: ${title}` : ""}.`)}">
  <h2>${title ? "Change your days of leave" : "Mark the best days to book"}</h2>
  <form class="f" action="${path}" method="get">${[...new URLSearchParams(c.own ?? "")].map(([k, v]) => `<input type="hidden" name="${k}" value="${escapeHtml(v)}">`).join("")}<label for="w-days">How many days of leave can you use in 2027?</label>
    <input id="w-days" name="days" type="number" inputmode="numeric" min="1" max="${LEAVE_MAX}" value="${leave ?? DEFAULT}" required>
    <button class="c-btn primary">Mark them on my calendar</button></form>
  ${title ? `<p class="w-next"><a href="${path}">Only the holidays</a>, or see <a href="/time-off/${c.slug}?days=${leave}${own ? `&amp;${own}` : ""}">each break and who could join you</a>.</p>` : ""}
  <h2>${escapeHtml(cap(what))} in 2027</h2>
  <ul class="list">${c.days.map((d) => `<li>${escapeHtml(long(d.date))}<small>${escapeHtml(d.name)}${d.note ? `, ${escapeHtml(d.note)}` : ""}</small></li>`).join("")}</ul>
  <p>${escapeHtml(cap(c.name))}: ${weekdays.length} of the ${days(c.days.length)} fall on a weekday. ${escapeHtml(c.about)} <a href="${c.source[1]}" rel="noopener">Dates from ${escapeHtml(c.source[0])}</a>, checked in December 2026.</p>
  <p>Your team is off on different days? <a href="/whos-off">Put everyone's days off in one calendar</a>.</p>
  ${BOOK}
  <h2>Another country</h2>
  ${others(c)}`, trail(origin, [["2027 calendar", PATH], [c.short, path]]));
  // The preview of the link is this year's leave as a picture.
  return html.replaceAll("/og-time-off.png", `/time-off/${c.slug}.png?wide=1${title && leave !== DEFAULT ? `&amp;days=${leave}` : ""}${own ? `&amp;${own}` : ""}`);
}
