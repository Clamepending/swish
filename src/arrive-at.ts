// Where the code in a leave video, or the address on a picture, leads: the plan for the country the connection is in, with the days of leave the
// video used. Without this they'd meet an empty form right after seeing a finished plan. Undefined means: show the form.

const FROM = new Set(["ytleave", "yt-leave", "picture", "yv-code", "yv-all", "yv-channel"]);
// About what people there have. Anywhere else: 10.
const USUAL: Record<string, number> = { us: 15, uk: 25, "south-africa": 15, australia: 20, france: 25, germany: 20, ireland: 20, netherlands: 20, "new-zealand": 20 };

export function arriveAt(ref: string, slug: string | undefined): string | undefined {
  return slug && FROM.has(ref) ? `/time-off/${slug}?days=${USUAL[slug] ?? 10}&ref=${ref}` : undefined;
}
