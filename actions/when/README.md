# `/when`: find a time, right in a GitHub issue

Comment on an issue or pull request:

```
/when contributor call fri 5pm, mon 6pm
```

You get a link where everyone taps the times they can make. No account, for you or for them. For community calls, triage
sessions, study groups, hack nights and anything else a group plans in an issue.

- `/when` shows who can make each time.
- `/when confirm 2` settles it, and the thread's followers are notified as usual.
- `/when standup tue 9am, wed 9am Europe/Berlin` uses another time zone.
- With no title, the issue's title is used.

Times are a day and a time, up to 5: `fri 5pm`, `tomorrow 18:30`, `2027-01-09 19:00`, separated by commas.

## Set it up

Add `.github/workflows/when.yml` to your default branch:

```yaml
name: /when
on:
  issue_comment:
    types: [created]
permissions: {}
jobs:
  when:
    if: startsWith(github.event.comment.body, '/when')
    runs-on: ubuntu-latest
    permissions:
      issues: write
      pull-requests: write
    steps:
      - uses: Clamepending/swish/actions/when@main
        with:
          timezone: America/New_York
```

To pin it, replace `main` with a commit.

| Input | Default | |
|---|---|---|
| `timezone` | `UTC` | The zone times are typed in |
| `minutes` | `60` | How long each option is |
| `who` | `contributors` | Who can use it. Contributors, members and collaborators, or `everyone` |
| `key` | none | Optional, see below |

**Who can settle a time:** whoever started the poll, and the repository's owner, members and collaborators.

**The optional key.** Issues are public, so the bot can't post the private link that controls a poll. Without a key,
`/when confirm` settles the time in the thread, and the link's page keeps showing the poll. With a key, the private link is
kept encrypted in the bot's comment, and confirming updates the page too, with a calendar file:

```
gh secret set SWISH_WHEN_KEY --body "$(openssl rand -hex 32)"
```

Then add `key: ${{ secrets.SWISH_WHEN_KEY }}` under `with:`. It applies to polls started afterwards.

## What it sends

To [Swish](https://swish.vibe-research.net), which hosts the link: your GitHub display name (or login), the title, and the
times. **In a private repository, that includes the issue's title if you don't type one.** Anyone with the link can see the
plan and who answered, and the bot repeats those names in the thread. Links are deleted after 14 days with no answer, or
30 days after the last time. [Privacy](https://swish.vibe-research.net/privacy).
