// /public-holidays-2027: the dates behind /days-off (src/holidays.ts) as one table, a CSV and a JSON file. Marked up as a schema.org Dataset,
// which is what Google Dataset Search reads. The files (not the code) are CC BY 4.0: anyone can use them and says where they came from.
import { cap, countJs, styles } from "./days-off";
import { feedbackHtml } from "./feedback";
import { footer, head, ldJson, trail } from "./guides";
import { COUNTRIES } from "./holidays";
import { escapeHtml } from "./pages";

export const DATA_PATH = "/public-holidays-2027";
const LICENSE = "https://creativecommons.org/licenses/by/4.0/", CREDIT = "Public holidays 2027 by Swish";
const CHECKED = "2026-12-26", NAME = `Public holidays in 2027 in ${COUNTRIES.length} countries`;
// ISO 3166-1, by the slug in src/holidays.ts.
const CODES: Record<string, string> = { australia: "AU", canada: "CA", france: "FR", germany: "DE", india: "IN", ireland: "IE", mexico: "MX", netherlands: "NL", "new-zealand": "NZ", singapore: "SG", "hong-kong": "HK", philippines: "PH", "south-africa": "ZA", turkey: "TR", uk: "GB", us: "US" };

const weekday = (d: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(Date.parse(d));
// Where a connection is, as Cloudflare says it ("US"), to the country we have.
export const countryAt = (code: unknown) => COUNTRIES.find((c) => CODES[c.slug] === code)?.slug;
const ROWS = COUNTRIES.flatMap((c) => c.days.map((d) => ({ date: d.date, weekday: weekday(d.date), country_code: CODES[c.slug], country: c.short, holiday: d.name, note: d.note ?? "" })))
  .sort((a, b) => (a.date === b.date ? (a.country < b.country ? -1 : 1) : a.date < b.date ? -1 : 1));
const COLUMNS = ["date", "weekday", "country_code", "country", "holiday", "note"] as const;

const cell = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const dataCsv = () => [COLUMNS.join(","), ...ROWS.map((r) => COLUMNS.map((k) => cell(r[k])).join(","))].join("\r\n") + "\r\n";
export const dataJson = (origin: string) => ({
  name: NAME, year: 2027, checked: CHECKED, license: LICENSE, credit: `${CREDIT}, ${origin}${DATA_PATH}`, page: `${origin}${DATA_PATH}`,
  countries: COUNTRIES.map((c) => ({ country_code: CODES[c.slug], country: c.short, about: c.about, source: c.source[1] })),
  holidays: ROWS,
});

export function dataPage(origin: string): string {
  const url = `${origin}${DATA_PATH}`, names = COUNTRIES.map((c) => c.short), crumbs = trail(origin, [["Days off", "/days-off"], ["2027 public holidays", DATA_PATH]]);
  const about = `${ROWS.length} public holidays in 2027 in ${names.slice(0, -1).join(", ")} and ${names.at(-1)}: the date people are actually off, the weekday, the country and the name of the holiday.`;
  const limits = "Holidays that only some states, provinces or regions have are marked in a note, or left out: each country's entry says which.";
  const set = {
    "@context": "https://schema.org", "@type": "Dataset", name: NAME, description: `${about} ${limits} Checked by December 26, 2026 against a published list for each country.`, url,
    keywords: ["public holidays 2027", "bank holidays 2027", "federal holidays 2027", "holiday calendar", "CSV", "JSON"], isAccessibleForFree: true, license: LICENSE, creditText: CREDIT, dateModified: CHECKED,
    creator: { "@type": "Organization", name: "Swish", url: `${origin}/` }, temporalCoverage: "2027-01-01/2027-12-31",
    spatialCoverage: COUNTRIES.map((c) => ({ "@type": "Place", name: cap(c.name).replace(/^The /, "") })), variableMeasured: [...COLUMNS], isBasedOn: COUNTRIES.map((c) => c.source[1]),
    distribution: [["CSV", "text/csv", "csv"], ["JSON", "application/json", "json"]].map(([name, encodingFormat, end]) => ({ "@type": "DataDownload", name, encodingFormat, contentUrl: `${url}.${end}` })),
  };
  return `${head(origin, DATA_PATH, `Public holidays 2027 in ${COUNTRIES.length} countries: CSV, JSON and table \u00b7 Swish`, `${ROWS.length} public holidays in 2027 for ${names.join(", ")}. Download as CSV or JSON, or load it in a spreadsheet. No account.`,
    `${crumbs.ld}${ldJson(set)}\n<style>${styles}</style>`, "og-days-off")}
<body><main>
  <a class="brand" href="/">Swish</a>
  ${crumbs.nav}
  <h1>Public holidays in 2027, as a file</h1>
  <p class="lede">${escapeHtml(about)}</p>
  <div class="c-row"><a class="c-btn primary" href="${DATA_PATH}.csv" download="public-holidays-2027.csv">Download CSV</a><a class="c-btn" href="${DATA_PATH}.json" download="public-holidays-2027.json">Download JSON</a></div>
  <p class="hint">No account or key. ${escapeHtml(limits)}</p>
  <h2>Load it straight from here</h2>
  <p>In Google Sheets:</p>
  <pre>=IMPORTDATA("${escapeHtml(url)}.csv")</pre>
  <p style="margin-top:12px">In a terminal:</p>
  <pre>curl -s ${escapeHtml(url)}.json</pre>
  <p style="margin-top:12px">Web pages on other sites can fetch both files too.</p>
  <h2>Using it somewhere else</h2>
  <p>The files are under <a href="${LICENSE}" rel="license noopener">CC BY 4.0</a>: use them for anything, also commercially, as long as you credit us with a link and say if you changed something. For example:</p>
  <pre id="d-credit">${escapeHtml(`<a href="${url}">${CREDIT}</a> (CC BY 4.0)`)}</pre>
  <h2>Every date</h2>
  <div class="t-wrap"><table><thead><tr><th>Date</th><th>Country</th><th>Holiday</th></tr></thead><tbody>
  ${ROWS.map((r) => `<tr><td>${r.date}<small>${r.weekday}</small></td><td>${escapeHtml(r.country)}</td><td>${escapeHtml(r.holiday)}${r.note ? `<small>${escapeHtml(r.note)}</small>` : ""}</td></tr>`).join("\n  ")}
  </tbody></table></div>
  <h2>Where the dates come from</h2>
  <p>A holiday that moves from a weekend to a weekday is listed on the weekday. We checked each list between December 24 and 26, 2026. Governments can still add or move a day.</p>
  ${COUNTRIES.map((c) => `<p><b>${escapeHtml(cap(c.name))}.</b> ${escapeHtml(c.about)} <a href="${c.source[1]}" rel="noopener">Dates from ${escapeHtml(c.source[0])}</a>.</p>`).join("\n  ")}
  <h2>Planning something with them?</h2>
  <p><a href="/days-off">See which days off two or more countries share</a>, or <a href="/time-off">which days of leave to take</a>. For the wall, <a href="/calendar-2027">a one-page 2027 calendar to print</a>.</p>
  ${feedbackHtml("plan", "holidays", "Something wrong with a date? Tell us")}
  ${footer}
<script>
(() => {
${countJs("holidays")}
count("home");
const credit = document.getElementById("d-credit"), b = document.createElement("button");
b.className = "c-btn"; b.style.marginTop = "10px"; b.textContent = "Copy the credit";
b.onclick = async () => { try { await navigator.clipboard.writeText(credit.textContent); b.textContent = "Copied"; count("credit"); } catch (e) { prompt("Copy this:", credit.textContent); } };
credit.after(b);
})();
</script>
</main></body></html>`;
}
