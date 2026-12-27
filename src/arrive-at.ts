// Where the code in a leave video, or the address on a picture, leads: the plan for the country the connection is in, with the days of leave the
// video used. Without this they'd meet an empty form right after seeing a finished plan. Undefined means: show the form.

const FROM = new Set(["ytleave", "yt-leave", "picture", "yv-code", "yv-all", "yv-channel"]);
// About what people there have. Anywhere else: 10.
const USUAL: Record<string, number> = { us: 15, uk: 25, "south-africa": 15, australia: 20, france: 25, germany: 20, ireland: 20, netherlands: 20, "new-zealand": 20 };

export function arriveAt(ref: string, slug: string | undefined): string | undefined {
  return slug && FROM.has(ref) ? `/time-off/${slug}?days=${USUAL[slug] ?? 10}&ref=${ref}` : undefined;
}

// The India videos' codes open India's page, which would show a different plan from the one just seen. These settings give the video's own:
// the ten long weekends, and the two best optional holidays among those still to come.
const TEN_WEEKENDS = "days=10&like=weekends", BEST_TWO = "pick=1&days=10";
const SHOWN: Record<string, string | undefined> = { ytlist: TEN_WEEKENDS, "yt-list": TEN_WEEKENDS, ytindia: BEST_TWO, "yt-india": BEST_TWO };

export function asInVideo(ref: string, slug: string): string | undefined {
  const plan = slug === "india" && Object.hasOwn(SHOWN, ref) ? SHOWN[ref] : undefined;
  return plan && `/time-off/${slug}?${plan}&ref=${ref}`;
}
