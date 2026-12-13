# Swish fix list: status

Working from START_PROMPT.md. Nothing deployed, no remote migrations, production untouched.

Branches are stacked (each builds on the previous one, because they all share the test harness and touch `src/index.ts`). Every PR targets `main`; merge them in order and each later PR's diff shrinks to its own change.

| # | Item | Branch | PR | State |
|---|------|--------|----|-------|
| 1 | Escape LIKE wildcards in search | fix/search-wildcards | https://github.com/Clamepending/swish/pull/1 | open, 5 tests pass |
| 2 | Rate limits | fix/rate-limits | https://github.com/Clamepending/swish/pull/2 | open, 4 tests pass, needs migration 0002 |
| 3 | Decline-after-accept, block | fix/decline-and-block | https://github.com/Clamepending/swish/pull/3 | open, 7 tests pass, needs migration 0003 |
| 4 | key_hash, key rotation, account deletion | fix/key-lifecycle | https://github.com/Clamepending/swish/pull/4 | open, 6 tests pass |
| 5 | Email/phone validation and verification | fix/contact-verification | https://github.com/Clamepending/swish/pull/5 | open, 10 tests pass, needs migration 0004 |
| 6 | Reply must not auto-accept | fix/explicit-accept | https://github.com/Clamepending/swish/pull/6 | open, 3 tests pass |
| 7 | Docs | | | todo |
| 8 | Landing page | | | todo |

## Notes for Mark
- PR 1 also removes the zero-byte macOS `._*` files; `migrations/._0001_init.sql` made `npm run db:migrate:local` fail and would break the next remote migration too.
- PR 1 adds `npm test` (throwaway local D1 + `wrangler dev` + node:test).
