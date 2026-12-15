// The location pages' photo strips: a row of thumbnails (`grid-5-140`) of
// which live shows as many as fit (enhance.ts sizes them), with a left and a
// right arrow when there are more than fit. Live pages them: a click moves the
// whole row by one view's worth, and nothing moves on its own (measured on
// /media-studios, 12-15: seven thumbnails, five in view at 1280, the right
// arrow shifts all seven by 1280px). carousel.ts is the Tower's one-at-a-time
// slider and is not used for these.

/** True for a track whose items share the row rather than taking it whole. */
export function isStrip(items: HTMLElement[]): boolean {
  return items.some((el) => el.style.width !== "" && el.style.width !== "100%");
}

/** How many items one view holds, from the laid-out widths. */
export function perView(trackWidth: number, itemWidth: number): number {
  if (itemWidth <= 0) return 1;
  return Math.max(1, Math.round(trackWidth / itemWidth));
}

/** The page after `page`, wrapping at both ends. */
export function nextPage(page: number, step: 1 | -1, pages: number): number {
  return (((page + step) % pages) + pages) % pages;
}

/**
 * Wire every strip's arrows. A strip with no arrows (all its thumbnails fit
 * at desktop) is left as it is. Returns a cleanup.
 */
export function hydrateStrips(root: ParentNode = document): () => void {
  const cleanups: (() => void)[] = [];
  const reduced =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  for (const track of root.querySelectorAll<HTMLElement>(".caslider")) {
    const items = [...track.children].filter(
      (el): el is HTMLElement => el.classList.contains("cagriditem") && el instanceof HTMLElement,
    );
    if (items.length < 2 || !isStrip(items)) continue;
    const block = track.closest<HTMLElement>("[id^='page-block-']");
    const prev = block ? document.getElementById(`${block.id}-left`) : null;
    const next = block ? document.getElementById(`${block.id}-right`) : null;
    if (!prev && !next) continue;

    let page = 0;
    const pages = () => {
      const per = perView(
        track.getBoundingClientRect().width,
        items[0]!.getBoundingClientRect().width,
      );
      return { per, count: Math.max(1, Math.ceil(items.length / per)) };
    };
    const place = () => {
      const { per, count } = pages();
      page = Math.min(page, count - 1);
      for (const el of items) {
        el.style.transition = reduced ? "" : "transform .5s ease-in-out";
        el.style.transform = `translateX(${-page * per * 100}%)`;
      }
    };
    for (const [el, step] of [
      [prev, -1],
      [next, 1],
    ] as const) {
      if (!el) continue;
      const onClick = () => {
        page = nextPage(page, step, pages().count);
        place();
      };
      el.addEventListener("click", onClick);
      cleanups.push(() => el.removeEventListener("click", onClick));
    }
    // A narrower window holds fewer per view, so the page in view is re-placed.
    window.addEventListener("resize", place);
    cleanups.push(() => window.removeEventListener("resize", place));
    track.setAttribute("role", "region");
    track.setAttribute("aria-roledescription", "carousel");
    track.setAttribute("aria-label", "Gallery");
  }
  return () => {
    for (const fn of cleanups) fn();
  };
}
