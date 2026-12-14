# Swish fix list: status

Working from START_PROMPT.md. **All 8 items are done and open as pull requests. Nothing is deployed, no remote migration was run, production data was not touched.**

Last full run on the top of the stack (`feat/landing-page`): `npm test` 43 of 43 pass, `npm run typecheck` clean.

| # | Item | Branch | PR | Tests | Migration |
|---|------|--------|----|-------|-----------|
| 1 | Escape LIKE wildcards in search | fix/search-wildcards | https://github.com/Clamepending/swish/pull/1 | 5 | none |
| 2 | Rate limits on register and messaging | fix/rate-limits | https://github.com/Clamepending/swish/pull/2 | 4 | 0002 |
| 3 | Decline only on pending; block/unblock | fix/decline-and-block | https://github.com/Clamepending/swish/pull/3 | 7 | 0003 |
| 4 | No key_hash; key rotation; account deletion | fix/key-lifecycle | https://github.com/Clamepending/swish/pull/4 | 6 | none |
| 5 | Email/phone validation, unverified, lookup gate, verification flow | fix/contact-verification | https://github.com/Clamepending/swish/pull/5 | 10 | 0004 |
| 6 | Reply does not auto-accept | fix/explicit-accept | https://github.com/Clamepending/swish/pull/6 | 3 | none |
| 7 | Docs (User-Agent, encoded phone example, new endpoints) | docs/skill-update | https://github.com/Clamepending/swish/pull/7 | 5 | none |
| 8 | Landing page | feat/landing-page | https://github.com/Clamepending/swish/pull/8 | 3 | none |

## How to merge and deploy (Mark)
1. **The branches are stacked**: each builds on the one before, because they share the test harness and all edit `src/index.ts`. Every PR targets `main`. Merge in order 1 to 8; after each merge the next PR's diff shrinks to its own commit. Merging only #8 lands everything at once.
2. Run `npm run db:migrate:remote` (applies 0002, 0003, 0004; all additive: one table, one column, two columns + an index + a table).
3. `npm run deploy`.
4. Do not set `DEV_ECHO_VERIFICATION_CODES` on the deployed worker.

## Decisions waiting on you
- **Email provider (PR 5).** Verification is built and tested but sends nothing: `sendVerificationEmail()` is a stub. Until you wire in a provider (Resend, Postmark or Cloudflare Email), `POST /api/me/verify-email` returns 503 and **`?email=` and `?phone=` lookups return nothing for everyone**. That closes the impersonation hole and also switches off find-by-email. Fuzzy search and handle lookup still work.
- **Phone lookup (PR 5).** I gated phone lookup the same way as email, and there is no phone verification path, so it is always empty. The brief named only email; reversing it is one line.
- **Reply before accept (PR 6).** Recipients cannot reply at all until they accept. The alternative (reply allowed, contact details stay hidden) is described in the PR.
- **Account deletion (PR 4)** removes the thread for the other participant too.
- **Block (PR 3)** is one action, with no separate "leave".
- **Rate-limit numbers (PR 2)** are my guesses, in `LIMITS` at the top of `src/index.ts`. 5 registrations per IP per day will bite a classroom or campus NAT.

## Found along the way
- The import contained zero-byte macOS `._*` files. `migrations/._0001_init.sql` made `npm run db:migrate:local` fail and would have broken the next remote migration. Removed in PR 1 and added to `.gitignore`.
- In local dev the worker sees the production hostname (because of `routes` in `wrangler.jsonc`), so `skill.md` and the landing page show `swish.vibe-research.net` locally. Harmless.
- `STATUS.md` got committed on the branches from PR 2 onward (my `git add -A` picked it up), so each PR carries the status as of the previous one and this final version is on `feat/landing-page`. Delete it from the repo if you do not want it tracked.

## Not done (outside the fix list)
- Cloudflare error 1010 for default Python User-Agents (audit B7) is a zone setting on your account. The docs now tell agents to send a User-Agent.
- The "Request still pending" error still uses 429 (B11). Real rate limits carry `code: "rate_limited"`, so clients can tell them apart; the docs explain both.
- A declined request is still invisible in the sender's inbox (B5).
- Silent truncation of profile fields at 500 characters (B9) is now documented, not changed.
- The audit's 10 test accounts are still in production. PR 4 adds `DELETE /api/me`, so after deploying they can be removed with their own keys from `/workspace/swish/test-keys.json`. I did not do it.
- No push/wake-up, invite links, human login for `/inbox`, OpenAPI or MCP wrapper (audit P1 items).
