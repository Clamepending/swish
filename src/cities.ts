// A place someone typed -> a time zone. Used by /fair's page and by the GitHub action (actions/when), which runs this file as it
// is on Node 24: keep it free of imports and of TypeScript that needs compiling.

// Places people type that aren't the name of a time zone.
export const CITIES: Record<string, string> = {
  ...Object.fromEntries(["San Francisco", "Seattle", "San Diego", "Las Vegas", "Portland", "California"].map((c) => [c, "America/Los_Angeles"])),
  ...Object.fromEntries(["Boston", "Washington", "Miami", "Atlanta", "Philadelphia", "Orlando"].map((c) => [c, "America/New_York"])),
  ...Object.fromEntries(["Austin", "Dallas", "Houston", "Minneapolis", "Nashville", "New Orleans"].map((c) => [c, "America/Chicago"])),
  ...Object.fromEntries(["Mumbai", "Delhi", "New Delhi", "Bangalore", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Pune", "India"].map((c) => [c, "Asia/Kolkata"])),
  ...Object.fromEntries(["Beijing", "Shenzhen", "Guangzhou", "China"].map((c) => [c, "Asia/Shanghai"])),
  ...Object.fromEntries(["Osaka", "Kyoto", "Japan"].map((c) => [c, "Asia/Tokyo"])),
  ...Object.fromEntries(["Munich", "Hamburg", "Frankfurt", "Cologne", "Germany"].map((c) => [c, "Europe/Berlin"])),
  ...Object.fromEntries(["Manchester", "Edinburgh", "Birmingham", "UK"].map((c) => [c, "Europe/London"])),
  ...Object.fromEntries(["Barcelona"].map((c) => [c, "Europe/Madrid"])), ...Object.fromEntries(["Milan", "Naples"].map((c) => [c, "Europe/Rome"])),
  "Montreal": "America/Toronto", "Ottawa": "America/Toronto", "Calgary": "America/Edmonton", "Rio de Janeiro": "America/Sao_Paulo", "Tel Aviv": "Asia/Jerusalem", "Abu Dhabi": "Asia/Dubai",
  "Hanoi": "Asia/Bangkok", "Ho Chi Minh City": "Asia/Ho_Chi_Minh", "Kathmandu": "Asia/Kathmandu", "Cape Town": "Africa/Johannesburg", "Geneva": "Europe/Zurich", "Canberra": "Australia/Sydney", "Wellington": "Pacific/Auckland", "Hawaii": "Pacific/Honolulu", "Kyiv": "Europe/Kiev",
};
// The same as cityZone below, for the page's script.
export const CITY_JS = `const CITIES = ${JSON.stringify(CITIES)};
const placeName = (z) => z.split("/").pop().replace(/_/g, " ");
// A typed place -> a time zone, or null. The start of a name is enough only when a single place starts that way.
function cityZone(typed) {
  const t = typed.trim().toLowerCase();
  if (!t) return null;
  const all = Object.keys(CITIES).map((c) => [c, CITIES[c]]).concat(ZONES.map((z) => [placeName(z), z]));
  const exact = all.find((p) => p[0].toLowerCase() === t) || all.find((p) => p[1].toLowerCase() === t);
  if (exact) return exact[1];
  const starts = [...new Set(all.filter((p) => t.length > 2 && p[0].toLowerCase().startsWith(t)).map((p) => p[1]))];
  return starts.length === 1 ? starts[0] : null;
}`;

const placeName = (z: string) => z.split("/").pop()!.replace(/_/g, " ");
export function cityZone(typed: string, zones: string[]): string | null {
  const t = typed.trim().toLowerCase();
  if (!t) return null;
  const all = [...Object.entries(CITIES), ...zones.map((z) => [placeName(z), z] as [string, string])];
  const exact = all.find((p) => p[0].toLowerCase() === t) ?? all.find((p) => p[1].toLowerCase() === t);
  if (exact) return exact[1];
  const starts = [...new Set(all.filter((p) => t.length > 2 && p[0].toLowerCase().startsWith(t)).map((p) => p[1]))];
  return starts.length === 1 ? starts[0] : null;
}
