// Photographs well below the fold load as they near the viewport (P1-145,
// continuation 6).
//
// The frozen markup names every background up front, so a location page
// fetched all 21 to 23 of its photographs at load where live's loader fetches
// 11 and the rest as the visitor scrolls. On #8's preview that left
// /the-pointe, /the-tower and /media-studios 1 to 2 Lighthouse points under
// live, the-tower's LCP about 3.0s on every run (home base
// `decisions/2026-12-16-2149-p1-145-fit-health-club-location-lighthouse.md`).
//
// How:
// - The server marks an element `data-rd-defer` when its slot sits at least
//   DEFER_BELOW px down the page at every width from 320 to 1440 (the `top`
//   in `<uid>.widths.json`, scripts/frozen/measure-image-widths.mjs): a 900px
//   screen and one more below it. The hero and everything near it stay eager.
// - DEFER_CSS hides a marked element's background, but only under
//   `@media (scripting: enabled)`. With scripting off the rule never applies
//   and every photograph loads from the markup as before; a browser that does
//   not know the feature does the same. No inline script, so the CSP needs
//   nothing (app.html says why the template avoids one).
// - hydrateDeferredPhotos drops the mark once the element is within a screen
//   of the viewport, and the browser fetches the one URL the cascade then
//   picks: the inline desktop rendition, or `--rd-phone` / `--rd-swap-600`
//   under their media rules (image-widths.ts). Nothing here names a URL, so
//   nothing is fetched twice.
//
// The cost, as on live: if the page's script never runs, a marked photograph
// never shows.

/** The attribute that holds a photograph back until it nears the viewport. */
export const DEFER_ATTR = "data-rd-defer";

/** A slot whose element sits at least this far down the page, in CSS px, at
 *  every measured width, is deferred: a 900px screen and one more. */
export const DEFER_BELOW = 1800;

/** `[style]` lifts it over the phone and portrait swaps (one attribute
 *  selector each), whatever their order in FROZEN_ENHANCE_CSS. */
export const DEFER_CSS = `@media (scripting:enabled){[${DEFER_ATTR}][style]{background-image:none!important}}`;

/** Whether a slot at document `top` (its measured highest) is deferred. A slot
 *  never measured has no top and stays eager. */
export const isDeferred = (top: number | undefined): boolean =>
  typeof top === "number" && top >= DEFER_BELOW;

/** The box to measure: the element, or for one not rendered (a hidden slide)
 *  its nearest rendered ancestor, so its turn comes with its band's. */
function boxOf(el: HTMLElement): Element | null {
  let box: Element | null = el;
  while (box && !box.getClientRects().length) box = box.parentElement;
  return box;
}

/**
 * Release each deferred photograph once it is within a screen of the viewport,
 * above or below, checked at mount and on every scroll and resize (one check a
 * frame). Measured by its vertical place alone: a photo-strip thumbnail parked
 * to the side of its strip comes with the strip, never blank as it slides in.
 * Returns the cleanup; the listeners go once every photograph is released.
 */
export function hydrateDeferredPhotos(): () => void {
  let waiting = [...document.querySelectorAll<HTMLElement>(`[${DEFER_ATTR}]`)];
  let frame = 0;
  const stop = () => {
    removeEventListener("scroll", schedule);
    removeEventListener("resize", schedule);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  const check = () => {
    frame = 0;
    const screen = innerHeight;
    waiting = waiting.filter((el) => {
      const r = boxOf(el)?.getBoundingClientRect();
      if (!r || r.top >= 2 * screen || r.bottom <= -screen) return true;
      el.removeAttribute(DEFER_ATTR);
      return false;
    });
    if (!waiting.length) stop();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(check);
  };
  if (!waiting.length) return () => {};
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  check();
  return stop;
}
