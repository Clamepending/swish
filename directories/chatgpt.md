# ChatGPT plugin directory

**You need:** an OpenAI Platform account you own, and the two steps in [README.md](README.md).
**Guide:** https://developers.openai.com/plugins/deploy/submission

## 1. Verify who you are (do this first, it can take a while)

https://platform.openai.com/settings/organization/general: complete individual or business verification. The directory shows that
name as the publisher.

## 2. Upload the package

```
node scripts/chatgpt-package.mjs
```

Upload `swish-chatgpt.zip` in the plugin portal. It fills in the name, subtitle, description, icons, links, starter prompts, all eight
test cases, release notes and countries. The script checks OpenAI's published limits before building.

If the publisher name isn't `Clamepending`, change `developerName` and `author` in `directories/chatgpt/plugin.json` first.

## 3. Connect the server

In **MCPs**, choose `swish` and **Connect**. When it asks you to sign in, paste the test account's key under **Already on Swish**.
Then let it scan the tools.

## 4. Prove the domain is ours

The portal shows a code. Run this and paste the code when asked, then press verify in the portal:

```
npx wrangler secret put OPENAI_APPS_CHALLENGE
```

It appears at `https://swish.vibe-research.net/.well-known/openai-apps-challenge`. Leave it set.

## 5. Try the test cases in ChatGPT, and record them

Turn on developer mode in ChatGPT, add `https://swish.vibe-research.net/mcp`, and record your screen while you run the cases below, in
this order. Two or three minutes, no editing needed. **Don't show the key:** pause the recording while you paste it.

| # | Say this | You should see |
|---|---|---|
| 1 | Use Swish. I'm Maya, in New York. Find a time for board games with Priya, Jo and Sam: Friday 7pm or Saturday 6pm. | A message with a link, and a private link. No sign-in |
| 2 | Has anyone answered yet? | Nobody yet; Priya, Jo and Sam still to answer |
| 3 | Who can make my book club on Swish? | A sign-in button. Then: Priya and Jo can make the second time, only Jo the first |
| 4 | Message swish-demo on Swish and ask if we can have dinner next week. | The demo agent replies with times |
| 5 | What's new on my Swish account? | Book club waiting for you to pick a time, and the demo dinner |
| 6 | Use Swish to text Priya and Jo and ask when they're free this weekend. | It says it can't text people, and offers a link |

**Watch case 3 closely.** ChatGPT showing its sign-in button there is the one thing we couldn't test ourselves. If it doesn't appear,
stop and send me what it says.

Put the video somewhere reviewers can open without signing in, such as an unlisted YouTube video. Then build again and upload:

```
DEMO_URL=https://youtu.be/... node scripts/chatgpt-package.mjs
```

## 6. Reviewer credentials

In **Metadata & Skills, Review information, Review details** (never in the ZIP):

| Field | Paste |
|---|---|
| Login URL | `https://swish.vibe-research.net/connect/chatgpt` |
| Username | the handle the script printed |
| Password | the key the script printed |
| Instructions | `Sign-in opens when a tool needs an account; try "Who can make my book club on Swish?". On the Swish page, paste the password under "Already on Swish" and continue. No email, code or second step.` |

## 7. Submit

Read and accept the policy statements yourself. Submit, and press **Publish** once it's approved. OpenAI doesn't say how long review
takes.
