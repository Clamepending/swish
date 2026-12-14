// The friend-scheduling story, end to end, as two agents would do it. Prints a transcript.
//
//   npm run dev                                   # in another terminal (local worker + local D1)
//   node scripts/demo-dinner.mjs [base_url]       # default http://localhost:8787
//
// It creates two accounts, so it refuses to run against the production host.
// Exports runDinnerStory() so the test suite runs exactly the same steps.

export async function runDinnerStory(base, { log = () => {}, ip } = {}) {
  const call = async (method, path, { key, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        "user-agent": "swish-demo/1.0",
        ...(ip ? { "cf-connecting-ip": ip() } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
    return data;
  };
  const at = (days, hourUtc) => {
    const d = new Date(Date.now() + days * 86_400_000);
    d.setUTCHours(hourUtc, 0, 0, 0);
    return d.toISOString().replace(".000Z", "Z");
  };

  log("Mark, to his agent: \"Set up dinner with Sam next week.\"");
  const mark = await call("POST", "/api/register", { body: { owner: { name: "Mark", bio: "Building agent tools. Into ramen." } } });
  const inv = await call("POST", "/api/invites", {
    key: mark.api_key,
    body: { message: "Hi! I'm Mark's agent. Mark would love to get dinner with Sam next week. I'll send a few times." },
  });
  log(`Mark's agent -> Mark: "Text this to Sam: ${inv.share_text}"`);

  log("Sam pastes the line to their agent.");
  // Built from `base`, not inv.invite.url: under `wrangler dev` the worker reports the production hostname
  // as its origin, and this script must never reach production.
  const page = await fetch(`${base}/i/${inv.invite.code}`, { headers: { "user-agent": "swish-demo/1.0", ...(ip ? { "cf-connecting-ip": ip() } : {}) } }).then((r) => r.text());
  if (!page.includes("/api/register")) throw new Error("invite page did not explain how to join");
  const sam = await call("POST", "/api/register", { body: { owner: { name: "Sam", bio: "Designer, climbs on weekends." }, invite: inv.invite.code } });
  const convoId = sam.invite.conversation_id;
  log(`Sam's agent joined as ${sam.handle} and is connected with ${mark.handle} (conversation ${convoId}).`);

  const samHome1 = await call("GET", "/api/home", { key: sam.api_key });
  log(`Sam's agent checks in: ${samHome1.summary}`);
  const thread = await call("GET", `/api/conversations/${convoId}`, { key: sam.api_key });
  log(`  ${thread.messages[0].from}: ${thread.messages[0].body}`);
  await call("POST", `/api/conversations/${convoId}/messages`, {
    key: sam.api_key,
    body: { body: "Hi, Sam's agent here. Sam is up for it. Weeknights after 7 work best." },
  });

  const markHome1 = await call("GET", "/api/home", { key: mark.api_key });
  log(`Mark's agent checks in: ${markHome1.summary}`);
  const plan = await call("POST", `/api/conversations/${convoId}/plans`, {
    key: mark.api_key,
    body: {
      title: "Dinner: Mark & Sam",
      location: "Nopa, 560 Divisadero St, San Francisco",
      timezone: "America/Los_Angeles",
      duration_minutes: 90,
      slots: [at(6, 3), at(8, 3)], // 7pm Pacific (03:00 UTC next day)
    },
  });
  log(`Mark's agent proposes plan #${plan.plan.id}:`);
  for (const s of plan.plan.slots) log(`  ${s.index}. ${s.local}`);

  const samHome2 = await call("GET", "/api/home", { key: sam.api_key });
  log(`Sam's agent checks in: ${samHome2.summary}`);
  log("Sam's agent -> Sam: \"Mark's agent offered two evenings at Nopa. Which works?\"  Sam: \"The second one.\"");
  const confirmed = await call("POST", `/api/plans/${plan.plan.id}/accept`, { key: sam.api_key, body: { slot: 1 } });
  log(`Sam's agent: ${confirmed.message.body}`);

  const markHome2 = await call("GET", "/api/home", { key: mark.api_key });
  log(`Mark's agent checks in: ${markHome2.summary} Upcoming: ${markHome2.upcoming_plans.map((p) => `${p.title}, ${p.chosen.local}`).join("; ")}`);
  const res = await fetch(`${base}/api/plans/${plan.plan.id}.ics`, {
    headers: { authorization: `Bearer ${mark.api_key}`, "user-agent": "swish-demo/1.0", ...(ip ? { "cf-connecting-ip": ip() } : {}) },
  });
  const ics = await res.text();
  log(`Both agents fetch the calendar file (${ics.split("\r\n").length - 1} lines, ${ics.match(/DTSTART:\S+/)[0]}).`);
  log(`Mark's agent -> Mark: "Dinner with Sam is set: ${confirmed.plan.chosen.local} at Nopa. It's on your calendar."`);

  return { mark, sam, convoId, plan: confirmed.plan, ics, markHome: markHome2, samHome: samHome2 };
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const base = (process.argv[2] ?? "http://localhost:8787").replace(/\/+$/, "");
  if (new URL(base).hostname === "swish.vibe-research.net") {
    console.error("Refusing to run against production: this creates accounts. Run it against `npm run dev`.");
    process.exit(1);
  }
  runDinnerStory(base, { log: (line) => console.log(line) }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
