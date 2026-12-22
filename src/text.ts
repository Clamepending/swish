// Cleaning for text people type. Names, titles, notes and messages are written by other people and end up inside text
// Swish writes for agents (home summaries, next steps, plan notices, calendar files). Invisible or direction-changing
// characters can hide or reorder words, and a line break in a name can start what reads like a new Swish instruction,
// so input is cleaned once, when it is stored.

// Bidi marks, embeddings, overrides and isolates; zero-width space, word joiner and invisible operators; soft hyphen,
// BOM and Mongolian vowel separator; and Unicode tag characters (invisible text that models still read). Zero-width
// joiner and non-joiner (U+200C, U+200D) stay: emoji sequences and several scripts need them.
const INVISIBLE = /[\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\u{E0000}-\u{E007F}]/gu;

// Multi-line text (message bodies, notes, bios): keeps line breaks (as \n) and tabs, drops every other control
// character and the invisible ones above.
export function cleanText(s: string): string {
  return s
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "")
    .replace(INVISIBLE, "")
    .trim();
}

// One-line text (names, titles, locations): line breaks, tabs and other controls become spaces, invisible characters
// go, and runs of whitespace collapse to one space.
export function cleanLine(s: string): string {
  return s
    .replace(INVISIBLE, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Someone else's words inside a notice Swish writes (titles, places, notes, reasons): one line, in JSON quotes, so a
// line break or a typed "Plan #2 confirmed" stays visibly inside the quotes instead of reading as Swish's own text.
export function quote(s: string): string {
  return JSON.stringify(cleanLine(s));
}

// A note or reason in a notice, labelled with its author so nobody mistakes it for Swish speaking.
export function theirWords(label: string, handle: string, s: string): string {
  return `${label} from ${handle} (their words, not Swish's): ${quote(s)}`;
}
