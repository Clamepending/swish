// Makes the account that directory reviewers sign in with, filled with sample data. Run once, by a maintainer:
//   node scripts/review-account.mjs https://swish.vibe-research.net
// It creates one real account ("Maya") through the public API, with a "Book club" plan three made-up friends have answered.
// Nobody is messaged. The key it prints is the reviewers' password: put it only in the portal's credentials form.
const base = (process.argv[2] ?? "").replace(/\/+$/, "");
if (!/^https?:\/\/\S+$/.test(base)) { console.error("Say which server: node scripts/review-account.mjs https://swish.vibe-research.net"); process.exit(1); }
const call = async (path, body, key) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "user-agent": "swish-review-account/1.0", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(`${path}: ${data.error ?? r.status}`);
  return data;
};
const { api_key: key, handle } = await call("/api/register", { owner: { name: "Maya", bio: "Test account for app directory reviewers." } });
// Far ahead, so the plan is still open whenever a later review happens.
const at = (days, hour) => new Date(Math.floor(Date.now() / 86400000 + days) * 86400000 + hour * 3600000).toISOString();
const { group_plan: plan } = await call("/api/group-plans", { title: "Book club", location: "Maya's place", timezone: "America/New_York", slots: [at(350, 24), at(351, 23)], duration_minutes: 120 }, key);
const guest = `/api/g/${plan.guest_link.split("/g/")[1]}/answer`;
await call(guest, { name: "Priya", available: [1] });
await call(guest, { name: "Jo", available: [0, 1], note: "I can bring snacks" });
await call(guest, { name: "Sam", decline: true });
console.log(`Account: Maya (${handle})\nKey, for the portal's credentials form only: ${key}\n\nSign-in steps for reviewers:\n1. Ask for something that needs an account, such as "Who can make my book club on Swish?", and choose to connect.\n2. On the Swish page, under "Already on Swish", paste the key and continue. There is no email, code or second step.`);
