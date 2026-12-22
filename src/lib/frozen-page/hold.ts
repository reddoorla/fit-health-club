// A link opened straight to a section lands on it.
//
// The browser jumps to a `#section` address once, early. The page above can
// still change height after that: the web fonts rewrap its text, and the page's
// own script pins the bar and measures the sliders. Chromium keeps the section
// in place through that. WebKit and Firefox do not always (Locations
// rested 55px high in Firefox, under the bar). So the page is
// aimed once more when it is in, and only for a visitor who has not moved it.
//
// The same guard as glide.ts on the Pinnacle, the Pointe, the Tower and the
// Portfolio (reddoorla/the-pinnacle#26), without the glide: links here jump.

/** What a visitor does to move the page. A scroll event can't tell: the
 *  browser's own jump fires it too. */
const VISITOR_INPUT = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** How far the page rests from where `section`'s scroll margin puts it, or from
 *  the page's end where that comes first. */
function offAim(section: Element): number {
  const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
  const wanted = window.scrollY + section.getBoundingClientRect().top - margin;
  const end = document.documentElement.scrollHeight - window.innerHeight;
  return Math.abs(window.scrollY - Math.min(wanted, end));
}

/** How far off the section a page may be when this code starts and still count
 *  as landed. The first fonts can already have moved it 14px (Firefox, the
 *  Pointe's Contact); one notch of a mouse wheel is 100. */
const LANDED_WITHIN = 48;

/** The section the address names, unless the visitor has already left it: a
 *  reload or a step back restores their own place, and a page that is neither
 *  at its top nor on the section was scrolled before this code arrived. */
function sectionToHold(): Element | null {
  const [visit] = performance.getEntriesByType?.("navigation") ?? [];
  if (visit && (visit as PerformanceNavigationTiming).type !== "navigate") return null;
  const section = document.querySelector(":target");
  return section && (window.scrollY === 0 || offAim(section) <= LANDED_WITHIN) ? section : null;
}

/** Whether the page has only slipped off `section`. Some visitors move it with
 *  none of the events above (voice control, a screen reader, an edited
 *  address), so the address must still name the section, and it must be near:
 *  the page's own late changes moved it by up to about 150px. */
function onlySlipped(section: Element): boolean {
  return document.querySelector(":target") === section && offAim(section) < window.innerHeight / 2;
}

/** Once the page has loaded, aim at the address's section a last time. Returns
 *  its undo. */
export function holdSection(): () => void {
  let mounted = true;
  let section = sectionToHold();
  const letGo = () => (section = null);
  for (const type of VISITOR_INPUT) window.addEventListener(type, letGo, { passive: true });
  const stopListening = () => {
    for (const type of VISITOR_INPUT) window.removeEventListener(type, letGo);
  };
  const lastAim = async () => {
    await document.fonts?.ready;
    // The slider and the grids lay out again on the same promise: let them.
    await new Promise(requestAnimationFrame);
    stopListening();
    if (mounted && section && onlySlipped(section)) section.scrollIntoView({ behavior: "instant" });
  };
  if (document.readyState === "complete") void lastAim();
  else window.addEventListener("load", lastAim, { once: true });
  return () => {
    mounted = false;
    stopListening();
    window.removeEventListener("load", lastAim);
  };
}
