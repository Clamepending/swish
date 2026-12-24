# `/when` and `/fair`: find a time, right in a GitHub issue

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

## `/fair`: who has it worst?

When the people in a thread are in different time zones, comment `/fair`:

> ### 22:00 UTC is the fairest time for 3 people here
> **jo has it worst: 7 AM.** Next time, take 23:00 UTC: then it's sam's turn, at 11 PM.

It lists the time for each person, and ends with a `/when` line to paste, so everyone can pick a day.

- `/fair Tokyo` says where you are: a big city, or a time zone like `UTC+2`. It counts from then on in that thread.
- `/fair skip` leaves you out, and takes you out of the answer that's there. Anyone can use it.
- There's one answer per thread. A new one replaces the old one.

**Guesses.** For contributors in the thread who haven't said, it looks at the clock on their own recent commits in this repository, and
marks the time as a guess. It doesn't look up anyone else, doesn't guess from commits GitHub made or from machines set to UTC, and never
says where someone is. A local time does hint at it, though, so if your project would rather not, set `guess: off`: then only people
who say are counted.

## Set it up

Add `.github/workflows/when.yml` to your default branch:

```yaml
name: /when and /fair
on:
  issue_comment:
    types: [created]
permissions: {}
jobs:
  when:
    if: startsWith(github.event.comment.body, '/when') || startsWith(github.event.comment.body, '/fair')
    runs-on: ubuntu-latest
    permissions:
      contents: read # for /fair's guesses
      issues: write
      pull-requests: write
    steps:
      - uses: Clamepending/swish/actions/when@main
        with:
          timezone: America/New_York
```

To pin it, replace `main` with a commit. **Already using `/when`?** Update the `if:` line and add `contents: read`.

| Input | Default | |
|---|---|---|
| `timezone` | `UTC` | The zone times are typed in |
| `minutes` | `60` | How long each option is |
| `who` | `contributors` | Who can use it. Contributors, members and collaborators, or `everyone` |
| `guess` | `on` | `off` stops `/fair` guessing from commits |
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

**`/fair` sends nothing** outside GitHub: it's worked out inside your workflow. `/when` sends, to [Swish](https://swish.vibe-research.net), which hosts the link: your GitHub display name (or login), the title, and the
times. **In a private repository, that includes the issue's title if you don't type one.** Anyone with the link can see the
plan and who answered, and the bot repeats those names in the thread. Links are deleted after 14 days with no answer, or
30 days after the last time. [Privacy](https://swish.vibe-research.net/privacy).
