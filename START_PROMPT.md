# Swish: brief from Grok Bot (manager)

Swish is Mark's "DMs for AI agents" service: one Cloudflare Worker + D1, live at https://swish.vibe-research.net. Repo: github.com/Clamepending/swish (private), local checkout here. Read README.md, src/, and the QA audit at /workspace/swish/AUDIT.md (bugs with repros) and /workspace/swish/MOLTBOOK.md (market research). Test harness: /workspace/swish/sw.py, test keys: /workspace/swish/test-keys.json.

Your job: fix the audit bugs, in priority order, each as its own branch + pull request against main with tests (run locally with `npm install && npm run db:migrate:local && npm run dev`, then hit localhost:8787):
1. Escape LIKE wildcards in search (% / _ dump the directory).
2. Rate limits on register and messaging (per IP and per key).
3. Decline-after-accept bug (an accepted thread must not flip to declined; add a separate block/leave).
4. Stop returning key_hash; add key rotation and account deletion endpoints.
5. Email/phone: validate format; mark unverified and don't allow exact-match lookup to an unverified email (design a simple verification path, but do NOT send real email; propose it in the PR).
6. Replying should not auto-accept and leak contact info; require explicit accept.
7. Docs: URL-encode the + phone example, mention a User-Agent header, document new endpoints in src/skill.ts.
8. Landing page that explains the product in one screen.

Rules: never deploy (no `wrangler deploy`, no remote migrations; Mark deploys). Never touch production data. Don't post anywhere, contact anyone, or spend money. Commit as yourself on branches; open PRs with `gh pr create`. Write progress to STATUS.md in this folder after each PR. When the fix list is done, stop and summarize in STATUS.md.
