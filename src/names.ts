// A display name from another service (GitHub, Telegram) -> one Swish accepts: letters, spaces and . ' - only. Tries each in
// turn, and skips any that pose as Swish. Used by actions/when too, which runs this file as it is: no imports.
export const typedName = (names: (string | null | undefined)[], fallback: string): string =>
  names.map((n) => String(n ?? "").normalize("NFKC").replace(/[^\p{L}\p{M} .'’-]/gu, " ").replace(/\.(?=\S)/g, " ").replace(/\s+/g, " ").trim().replace(/^[^\p{L}]+/u, "").slice(0, 60))
    .find((n) => n && !/swish/i.test(n)) ?? fallback;
