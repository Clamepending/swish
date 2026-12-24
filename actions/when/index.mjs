// Entry point: reads the event and the inputs, and runs one command. Everything else is in when.mjs.
import { readFileSync } from "node:fs";
import { run } from "./when.mjs";

const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

try {
  const done = await run({
    event: JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")),
    api: process.env.GITHUB_API_URL || "https://api.github.com",
    token: input("token"),
    swish: input("server").replace(/\/+$/, "") || "https://swish.vibe-research.net",
    timezone: input("timezone") || "UTC",
    minutes: Number(input("minutes") || 60),
    who: input("who") || "contributors",
    key: input("key"),
    guess: !/^(off|no|false)$/i.test(input("guess")),
  });
  console.log(done); // one word. Anyone can read a public repository's logs: never print a link or a comment here.
} catch (err) {
  console.log(`::error::${String(err?.message ?? err).replace(/[\r\n]+/g, " ").slice(0, 300)}`);
  process.exitCode = 1;
}
