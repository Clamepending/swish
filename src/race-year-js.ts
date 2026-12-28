// What /race/2027 is made of: the twelve marbles, a race of your own, and the line to send. RACE_YEAR_JS is a page script (no backticks). Tested in test/race-2027.test.mjs.
export const YEAR_THINGS = "❤️ Love,💰 Money,✈️ Travel,💼 A new job,🏡 A new home,💪 Good health,😴 More sleep,🎢 Adventure,🍀 Good luck,🐶 A pet,👋 New friends,😂 More laughs";
export const RACE_YEAR_JS = `// fill: crypto.getRandomValues, or the test's own.
function yearSeed(fill) { return fill(new Uint32Array(1))[0]; }
// What this browser kept: { seed, got } or null.
function yearRead(text, n) { try { const w = JSON.parse(text); return w && Number.isInteger(w.seed) && w.seed >= 0 && w.seed <= 4294967295 && Number.isInteger(w.got) && w.got >= 0 && w.got < n ? { seed: w.seed, got: w.got } : null; } catch (e) { return null; } }
function yearText(f, link) { return "2027 brings me " + f.label.toLowerCase() + " " + f.face + " What does it bring you? " + link; }`;
