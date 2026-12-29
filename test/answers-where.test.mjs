import { test } from "node:test";
import assert from "node:assert/strict";
import { api, BASE } from "./helpers.mjs";

const page = async (path) => (await fetch(`${BASE}${path}`, { headers: { accept: "text/html" } })).text();
const slot = (d) => new Date(Date.now() + d * 86400000).toISOString();
const HINT = "Come back in this browser to confirm a time. Anywhere else, your link still shows who can make each time.";

test("the link-ready screen says where to confirm, next to the email box, wherever it is shown", async () => {
  for (const [path, p] of [["/", "w"], ["/try", "t"], ["/plan/group-dinner", "w"], ["/pick", "w"]]) {
    const html = await page(path);
    const box = html.slice(html.indexOf(`id="${p}-notify"`), html.indexOf(`id="${p}-saved"`));
    assert.ok(box.includes(HINT), path);
    assert.equal(html.split(HINT).length, 2, `${path}: once`);
  }
});

test("the hint is true: another browser sees who can make it, but only the maker's can confirm, email saved or not", async () => {
  const headers = { "sec-fetch-site": "same-origin" };
  const made = await api("POST", "/api/register", { headers, body: { owner: { name: "Pia" }, via: "try" } });
  const key = made.data.api_key;
  const g = (await api("POST", "/api/group-plans", { key, headers, body: { title: "Dinner", timezone: "UTC", slots: [slot(3), slot(4)], duration_minutes: 120 } })).data.group_plan;
  const path = `/api/g/${g.guest_link.split("/").pop()}`;
  await api("POST", `${path}/answer`, { body: { name: "Priya", available: [0] } });
  assert.equal((await api("PUT", "/api/me/notify-email", { key, headers, body: { email: "pia-where@example.com" } })).status, 200);

  const elsewhere = (await api("GET", path)).data;
  assert.deepEqual(elsewhere.slots[0].available, ["Priya"]);
  assert.equal(elsewhere.organizer_view, undefined);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { body: { slot: 0 } })).status, 401);

  assert.ok((await api("GET", path, { key, headers })).data.organizer_view);
  assert.equal((await api("POST", `/api/group-plans/${g.id}/confirm`, { key, headers, body: { slot: 0 } })).status, 200);
});

test("the inbox sign-in tells someone who made a link in another browser what to do", async () => {
  const html = await page("/inbox");
  const login = html.slice(html.indexOf('<div id="login">'), html.indexOf('<div id="error"'));
  assert.ok(login.includes("Made a group link without an agent? Open this page in the browser where you made it."));
});

test("sample conversations use an invented name", async () => {
  const guide = await (await fetch(`${BASE}/skill.md`)).text();
  for (const [path, text] of [["/", await page("/")], ["/inbox", await page("/inbox")], ["/skill.md", guide],
    ["/plan/ai-agent-scheduling-with-friends", await page("/plan/ai-agent-scheduling-with-friends")]]) {
    assert.doesNotMatch(text, /\bMark(?:'s| Lee| would| wants| is|,|\.|<)|mark@example/, path);
    assert.match(text, /\bRobin\b/, path);
  }
});
