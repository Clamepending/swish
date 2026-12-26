// Page script for /snack-schedule: names and dates in, whose turn it is out. Tested on its own (test/snacks.test.mjs).
// Page script rules: no backticks, no dollar-brace.
export const SNACK_JS = `function names(text) {
  const seen = new Set();
  return text.split(/[\\n,;]+/).map((s) => s.replace(/^\\s*(?:[-*\\u2022]|\\d{1,3}[.)])\\s*/, "").replace(/\\s+/g, " ").trim()).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}
const dates = (first, every, n) => (/^\\d{4}-\\d\\d-\\d\\d$/.test(first) ? Array.from({ length: n }, (_, i) => new Date(Date.parse(first) + i * every * 86400000).toISOString().slice(0, 10)) : []);
// Down the list and round again, so nobody is ever two turns ahead of anyone else. An empty place is null.
function rota(days, who, per) {
  let next = 0;
  return days.map(() => Array.from({ length: per }, (_, i) => (i < who.length ? who[next++ % who.length] : null)));
}
function turns(plan, who) {
  const n = who.map((w) => plan.flat().filter((x) => x === w).length), low = Math.min(...n), high = Math.max(...n), idle = n.filter((x) => !x).length;
  if (!who.length || !plan.length) return "";
  if (idle) return (idle === 1 ? "1 person doesn't" : idle + " people don't") + " have a turn: more names than places.";
  return "Everyone brings snacks " + (low !== high ? low + " or " + high + " times" : low === 1 ? "once" : low + " times") + ".";
}
// A cell that starts like a formula gets a quote in front, so a spreadsheet shows it as text.
const csv = (rows) => rows.map((r) => r.map((c) => { const s = String(c).replace(/^([=+@\\t-])/, "'$1"); return /[",\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(",") + "\\r\\n").join("");`;
