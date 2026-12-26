---
name: shared-public-holidays
description: Find the public holidays, bank holidays and long weekends that people in different countries share in 2027, and how many days of leave each of them needs for a trip together. Use when friends, family, a couple or a remote team are spread over two to six countries and someone asks which days off they have in common, when everyone is off work, when to visit or meet up, which long weekend works for both sides, or how to get the longest break for the least annual leave. Covers Australia, Canada, France, Germany, Hong Kong, India, Ireland, Mexico, the Netherlands, New Zealand, the Philippines, Singapore, South Africa, the UK and the US, with dates checked against published lists, including holidays moved from a weekend. Also gives a page where the group can vote on the best dates, free, with no account.
compatibility: Needs to make HTTPS requests to swish.vibe-research.net (curl or similar). Without network access it falls back to a page the user opens.
metadata:
  homepage: https://swish.vibe-research.net/days-off
---

# The days off people in different countries share

Holiday dates are easy to get wrong from memory: many move with Easter, and one that falls on a weekend may be observed on another day, or
not at all. This asks for checked 2027 dates, and works out which breaks suit everyone. The service is Swish
(https://swish.vibe-research.net), free, no key.

What leaves this conversation: the list of countries. Send nothing else.

## 1. Know which countries

Two to six, **including the user's own**. If you don't know where the user or a friend lives, ask. Don't guess.

Covered: Australia, Canada, France, Germany, Hong Kong, India, Ireland, Mexico, Netherlands, New Zealand, Philippines, Singapore, South Africa, Turkey, UK, US. Names and two-letter
codes both work. If one isn't covered, say so, and don't fill it in from memory without saying that you did.

## 2. Ask

```sh
curl -sS "https://swish.vibe-research.net/api/days-off?countries=uk,us" -A "shared-public-holidays-skill/1.0"
```

Always send a `User-Agent` (`-A`), or the request may be refused. On an error, the JSON `error` says what to fix.

You get back, from today to the end of 2027:

- `shared_days`: public holidays on a weekday that all of them have, with each country's name for it.
- `long_weekends`: breaks of 3 to 6 days, with `leave_days`, the leave people in each country would take.
- `longer_breaks`: the same for 9 to 12 days.
- `countries`: what each list covers (`about`) and its source. Some holidays are only for part of a country.
- `share_text`: a message for the group chat, with a link.
- `calendar`: an address to subscribe to in any calendar app, with these days and a reminder to ask the others about six weeks before each of the best breaks.
- `page`: the same answer for the user to open. There they tick the breaks they like and get a poll for the group.

## 3. Answer

1. The shared days, or that there are none.
2. The two or three breaks that fit what they asked, with the leave each side needs. If they gave a season or a length, go by that.
3. Anything in `notes` or `about` that matters to them, such as a holiday that Scotland or some employers don't have.
4. If they want to keep track of the dates, `calendar`. They add it themselves, by address or from `page`.
5. `page`, and `share_text`, unchanged, in a code block if they want to ask the others.

Leave is worked out for people who have Saturdays and Sundays off. Nobody is messaged. Only the user sends the link.

If they've settled on dates and need a time for a call to plan it, offer three times and ask which suits.

## If the request doesn't go through

Give the user https://swish.vibe-research.net/days-off. It does the same in a browser.

Privacy: https://swish.vibe-research.net/privacy
