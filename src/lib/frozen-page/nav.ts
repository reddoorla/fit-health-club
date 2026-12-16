/**
 * Live's header is the site builder's "sticky-over" nav moved by a custom script on every
 * page (custom_0021441c, read from matching/spec/capture/pages/index.html):
 *
 * - at load it sits in the page's flow, after the first band, 5px below it;
 * - once the page has scrolled 80px past that band it is fixed to the top,
 *   and back in the flow when the scroll returns above the band's height;
 * - its logo is 300px wide in the flow at 600px and wider, 200px otherwise.
 *
 * The freeze caught it after a scroll, already fixed. `placeStickyOverNav`
 * (enhance.ts) puts it back where live's page loads it, and this module flips
 * it as live's script does. LEDGER "[patch] sticky-over nav".
 */

/** Live's inline style for the nav in the flow (its script's own values). */
export const NAV_IN_FLOW = "position: relative; left: 0px; top: 0px; right: 0px; margin-top: 5px;";
/** Live's inline style for the nav once scrolled past the first band. */
export const NAV_STUCK = "position: fixed; left: 0px; top: 0px; right: 0px;";
/** Set on the nav while it is fixed, for the logo's width (enhance.ts CSS). */
export const STUCK_CLASS = "rd-stuck";
/** How far past the first band's bottom live's script waits before fixing it. */
export const STICK_AFTER = 80;

/** How long after an anchor jump a flip re-aims it (the jump is smooth). */
const REAIM_WINDOW_MS = 1500;

/** Whether the nav should be fixed at `scrollY`, given its state now. */
export function shouldStick(stuck: boolean, scrollY: number, bandHeight: number): boolean {
  return stuck ? scrollY >= bandHeight : scrollY > bandHeight + STICK_AFTER;
}

export function hydrateStickyOverNav(): () => void {
  const nav = document.querySelector<HTMLElement>('nav#navigation0[data-type="sticky-over"]');
  const band = document.getElementById("page-block-0");
  if (!nav || !band) return () => {};
  let stuck = false;
  // An anchor jump from the top is aimed with the nav in the flow; when the
  // nav then leaves the flow, everything under it moves up by its height and
  // the jump lands that far past its band. A flip during a jump re-aims it once.
  let jump: { id: string; at: number } | null = null;
  const aim = () => {
    // A malformed fragment (`#%`) must not throw from here: this runs in
    // onMount, and a throw there replaces the page with the error page.
    const raw = location.hash.slice(1);
    let id: string;
    try {
      id = decodeURIComponent(raw);
    } catch {
      id = raw;
    }
    jump = id && document.getElementById(id) ? { id, at: performance.now() } : null;
  };
  const update = () => {
    const next = shouldStick(stuck, window.scrollY, band.offsetHeight);
    if (next === stuck) return;
    stuck = next;
    // The nav leaving the flow moves everything under it up by its height. Live's page holds still (Chrome's scroll anchoring absorbs
    // it there); here the anchor is lost with the nav's position change, so
    // the move is measured on the band under the nav and scrolled back
    // (review round 1: a 61 to 79px jump at the flip). Re-entering the flow,
    // at the top of the page, needs nothing: there is nothing above to hold.
    const under = nav.nextElementSibling;
    const before = under?.getBoundingClientRect().top;
    nav.classList.toggle(STUCK_CLASS, stuck);
    nav.setAttribute("style", stuck ? NAV_STUCK : NAV_IN_FLOW);
    if (jump && performance.now() - jump.at < REAIM_WINDOW_MS) {
      document.getElementById(jump.id)?.scrollIntoView();
    } else if (stuck && under && before !== undefined) {
      const moved = under.getBoundingClientRect().top - before;
      if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
    }
    jump = null;
  };
  aim();
  update();
  window.addEventListener("hashchange", aim);
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  return () => {
    window.removeEventListener("hashchange", aim);
    window.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
  };
}
