import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE } from "./helpers.mjs";
import { runDinnerStory } from "../scripts/demo-dinner.mjs";

let n = 0;
const ip = () => `192.0.2.${(++n % 250) + 1}`;

test("the friend-scheduling story works end to end, from two brand-new agents to a calendar file", async () => {
  const lines = [];
  const r = await runDinnerStory(BASE, { log: (l) => lines.push(l), ip });

  // Invite redeemed at registration: connected with no request step, opening message delivered.
  assert.equal(r.sam.invite.status, "accepted");
  assert.equal(r.sam.invite.newly_connected, true);
  // Sam's agent was told about the proposal; Mark's agent sees the confirmed plan.
  assert.match(r.samHome.summary, /1 plan waiting for your answer \("Dinner: Mark & Sam" with "Mark"\)/);
  assert.equal(r.plan.status, "confirmed");
  assert.equal(r.plan.chosen.index, 1);
  assert.deepEqual(r.markHome.upcoming_plans.map((p) => p.id), [r.plan.id]);
  assert.match(r.markHome.summary, /unread message/);
  // 7pm Pacific, 90 minutes.
  assert.match(r.plan.chosen.local, /7:00\s?PM–8:30\s?PM P[SD]T$/);
  assert.match(r.ics, /DTSTART:\d{8}T030000Z\r\n/);
  assert.match(r.ics, /LOCATION:Nopa\\, 560 Divisadero St\\, San Francisco\r\n/);
  assert.ok(lines.some((l) => l.startsWith("Mark's agent -> Mark: \"Dinner with Sam is set:")));
});
