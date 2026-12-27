// "touched": somebody really tapped, scrolled or typed on the page. Programs that check the links under a video run its pages too, so a page
// that was only opened may not have been seen by anyone. Needs the page's count(step). No imports: tests run it as it is.
export const TOUCHED_JS = `let touched = false;
for (const e of ["pointerdown", "keydown", "touchmove", "wheel"]) addEventListener(e, (ev) => { if (touched || !ev.isTrusted) return; touched = true; count("touched"); }, { passive: true });`;
