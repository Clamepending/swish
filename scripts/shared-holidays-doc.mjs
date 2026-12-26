// Writes docs/shared-public-holidays-2027.md from the dates in src/holidays.ts, the same ones /days-off uses. Search engines and people read
// this repository, so the answer is here too. Run it after changing a date: node scripts/shared-holidays-doc.mjs (a test checks).
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { COUNTRIES, freeWeekends, pathFor, sharedDays } from "../src/holidays.ts";

const SITE = "https://swish.vibe-research.net", REF = "?ref=github";
const fmt = (o) => (d) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(Date.parse(d));
const day = fmt({ weekday: "short", month: "short", day: "numeric" }), md = fmt({ month: "short", day: "numeric" });
const and = (l) => (l.length < 3 ? l.join(" and ") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function sharedHolidaysDoc() {
  const pairs = COUNTRIES.flatMap((a, i) => COUNTRIES.slice(i + 1).map((b) => {
    const cs = [a, b];
    return { cs, name: `${a.short} and ${b.short}`, shared: sharedDays(cs), free: freeWeekends(cs, "2027-01-01") };
  }));
  const most = Math.max(...pairs.map((p) => p.shared.length)), top = pairs.filter((p) => p.shared.length === most), none = pairs.filter((p) => !p.shared.length);
  const everyone = sharedDays(COUNTRIES);
  const count = (a, b) => (a === b ? "" : pairs.find((p) => p.cs.includes(a) && p.cs.includes(b)).shared.length);
  return `# Shared public holidays in 2027: which days off do two countries have in common?

For friends, families and teams spread over ${COUNTRIES.length} countries: ${and(COUNTRIES.map((c) => c.name))}. Only days that fall on a weekday count.

- **Most in common:** ${and(top.map((p) => p.name))}, with ${most} days each.
- **Nothing in common:** ${none.length ? `${and(none.map((p) => p.name))}.` : "no pair. Every two countries share at least one day."}
- **A day all ${COUNTRIES.length} have off:** ${everyone.length ? `${and(everyone.map((d) => day(d.date)))}.` : "none."}

For three to six countries, the leave each side needs for a longer break, and a poll for your group with no account:
**[${SITE.slice(8)}/days-off](${SITE}/days-off${REF})**

## How many days each pair shares

| |${COUNTRIES.map((c) => ` ${c.short} |`).join("")}
|---|${COUNTRIES.map(() => "---|").join("")}
${COUNTRIES.map((a) => `| **${a.short}** |${COUNTRIES.map((b) => ` ${count(a, b)} |`).join("")}`).join("\n")}

## The days, pair by pair

A long weekend with no leave needed is a stretch of three days or more that everyone has off already, counting Saturdays and Sundays.

| Countries | Days off both have in 2027 | Long weekends, no leave needed |
|---|---|---|
${pairs.map((p) => `| [${p.name}](${SITE}${pathFor(p.cs)}${REF}) | ${p.shared.map((d) => day(d.date)).join("; ") || "None"} | ${p.free.map((b) => `${md(b.start)} to ${md(b.end)}`).join("; ") || "None"} |`).join("\n")}

## Who actually gets them

Not everyone does. Ask your employer before you book.

${COUNTRIES.map((c) => `- **${cap(c.name)}.** ${c.about} Dates from [${c.source[0]}](${c.source[1]}).`).join("\n")}

Dates were checked between December 24 and 26, 2026. This page is made from [\`src/holidays.ts\`](../src/holidays.ts). A wrong date? [Open an issue](https://github.com/Clamepending/swish/issues).

For programs: \`curl -A my-app "${SITE}/api/days-off?countries=uk,us"\` gives the same answer as JSON, with no key.
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync(new URL("../docs/shared-public-holidays-2027.md", import.meta.url), sharedHolidaysDoc());
  console.log("wrote docs/shared-public-holidays-2027.md");
}
