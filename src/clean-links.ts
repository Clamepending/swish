// Clean addresses for search engines. Our links carry a tag (?ref=home) that says which page brought someone. A crawler reads each tagged
// address as another page: on Dec 26, 2026, three of the first four visits we saw from Google went to such copies. So the pages it may index
// go out without the tags (cleanLinks, called for every page in index.ts), and the page someone lands on works the tag out from the page
// they came from (cameFrom, in the browser). Pages that belong to a group aren't indexed, so their links keep the tag.
// Agent pages (/u/) are indexed but send no referrer: they keep it too, marked not to follow.
// No imports: tests run it as it is.

export const cleanLinks = (html: string, keepTags = false): string =>
  html.replace(/<a\b[^>]*>/g, (tag) => {
    const clean = keepTags ? tag : tag.replace(/(\bhref="\/[^"?]*)\?ref=[^"&]*"/, '$1"');
    return /\bhref="\/[^"]*\?/.test(clean) && !/\brel="/.test(clean) ? clean.replace("<a", '<a rel="nofollow"') : clean;
  });

// Page script: no backticks, no dollar-brace. From another site there's no tag: src/arrivals.ts counts search engines on the server.
export const CAME_FROM_JS = `function cameFrom() {
  const given = new URLSearchParams(location.search).get("ref");
  if (given) return given;
  try {
    const u = new URL(document.referrer), p = u.pathname.split("/").filter(Boolean), names = { "when-is-everyone-free": "paste", "snack-schedule": "snacks" };
    if (u.origin !== location.origin || p[0] === location.pathname.split("/")[1]) return undefined;
    if (!p.length) return "home";
    if ((p[0] === "plan" || p[0] === "connect") && p[1]) return p[0] + "-" + p[1];
    return names[p[0]] || p[0].replace(/-/g, "");
  } catch (e) { return undefined; }
}`;
