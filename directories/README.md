# App directory submissions

Everything needed to list Swish in the Claude and ChatGPT directories, ready to paste. Rules checked 2026-12-22 and 23.

- [Claude connector](claude-connector.md): paste the fields into a form. About 15 minutes.
- [ChatGPT](chatgpt.md): upload a ZIP this repo builds, then fill in a short form. About 45 minutes, mostly the video.
- The Claude Code plugin is a separate listing: see the end of the Claude sheet. It waits for a license.

**Do these first, once, for both:**

1. **A private support address** such as `support@` your domain, forwarding to you. Put it in `SUPPORT_EMAIL` in `src/legal.ts` and
   deploy, so /support, /privacy and /terms show it.
2. **The reviewers' test account:** `node scripts/review-account.mjs https://swish.vibe-research.net`. It makes one real account with
   sample data and messages nobody. Keep the key it prints in your password manager. **Never commit it.** Leave the account in place:
   reviewers come back for updates.
