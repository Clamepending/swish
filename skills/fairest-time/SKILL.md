---
name: fairest-time
description: Find the fairest meeting time across time zones, or the best time to call friends and family abroad. Give each person's name and city, and get the least painful time for a call, meeting, game or hangout, what time it is for everyone, and who has it worst, plus a free link where the group takes turns. Use when friends, family, a remote team or an open source project are in different time zones and someone asks what time works for everyone, when to meet or schedule an international call, how to handle a big time difference, how to be fair about late nights and early mornings, or whose turn it is to stay up. No account or sign-up. Not for converting one time to another zone, and not for reading calendars.
compatibility: Needs to make HTTPS requests to swish.vibe-research.net (curl or similar). Without network access it falls back to a link the user opens.
metadata:
  homepage: https://swish.vibe-research.net/fair
---

# The fairest time across time zones

When friends are far apart, someone gets the bad hour. This finds the time that's least bad for whoever has it worst, says who that is, and gives
the group a link so it's someone else's turn next time. The service is Swish (https://swish.vibe-research.net), free, no key.

What leaves this conversation: first names and time zones. Send nothing else. The link shows names and local times to anyone
who has it, never the time zones.

## 1. Know who and where

First name and city for everyone, **including the user**. Two to 20 people. Turn each city into an IANA time zone yourself:
Osaka is `Asia/Tokyo`, San Francisco is `America/Los_Angeles`. If you don't know where someone is, ask. Don't guess.

Two people with the same name need a last initial.

## 2. Ask

```sh
curl -sS https://swish.vibe-research.net/api/fair \
  -H "Content-Type: application/json" -A "fairest-time-skill/1.0" \
  -d '{"people":[{"name":"Maya","timezone":"America/Los_Angeles"},{"name":"Sam","timezone":"Europe/London"},{"name":"Jo","timezone":"Asia/Tokyo"}]}'
```

Always send a `User-Agent` (`-A`), or the request may be refused. On an error, the JSON `error` says what to fix.

You get back:

- `start`: the next time it comes round, in UTC. The same time of day works on any day.
- `people`: what time that is for each person (`local`, `day`).
- `worst`: who has the hardest hour, or `null` when it's between 8 AM and 11 PM for everyone.
- `next`: whose turn it is after that, and at what time.
- `share_text`: a message with a link, for the group chat.

## 3. Answer

1. The time for each person, in a short list. Say who has it worst, if anyone, and whose turn is next.
2. `share_text`, unchanged, in a code block to paste in the group chat. There, people can add someone, and mark whose turn it
   was, so the next time moves.

Nobody is messaged. Only the user sends the link.

If they then want the group to choose between dates, offer three days at that time.

## If the request doesn't go through

Give the user https://swish.vibe-research.net/fair. It does the same in a browser.

The link is deleted when nobody has used it for 90 days. Privacy: https://swish.vibe-research.net/privacy
