// Home's "Four Locations" tabs. On live a custom script makes the four links
// in the band (`.buttons2` is the current one, `.buttons3` the others) choose
// the slide of the slider in the band after it: a click moves the underline
// and slides that location in (500ms, left to right as the tabs run). The
// slider has no arrows, dots or autoplay of its own, so carousel.ts leaves it
// alone. LEDGER "[patch] location tabs".

/** Live's slider transition, "Slide" at speed 500. */
export const SLIDE_MS = 500;

/** The marker the freeze kept where live's script ran. */
const EXEC_SELECTOR = '[data-exec^="custom_bdc3cdd4"]';

/**
 * Wire every tab row the page has (home has one). Returns a cleanup; a page
 * without one gets a no-op.
 */
export function hydrateLocationTabs(root: Document = document): () => void {
  const cleanups: (() => void)[] = [];
  for (const marker of root.querySelectorAll(EXEC_SELECTOR)) {
    const band = marker.closest<HTMLElement>("[id^='page-block-']");
    const n = Number(band?.id.replace("page-block-", ""));
    const sliderBand = root.getElementById(`page-block-${n + 1}`);
    const track = sliderBand?.querySelector<HTMLElement>(".caslider");
    if (!band || !track) continue;
    const tabs = [...band.querySelectorAll<HTMLAnchorElement>("a.buttons2, a.buttons3")];
    const slides = [...track.children].filter((el): el is HTMLElement =>
      el.classList.contains("cagriditem"),
    );
    if (tabs.length < 2 || tabs.length !== slides.length) continue;

    const reduced =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let at = Math.max(
      0,
      slides.findIndex((el) => el.style.display !== "none"),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The cleanup of a slide still moving. A click inside the 500ms runs it at
    // once: cancelling it instead left the outgoing slide absolute, and choosing
    // that slide later emptied the track to 1px (review round 2).
    let settle: (() => void) | undefined;
    const finish = () => {
      clearTimeout(timer);
      const fn = settle;
      settle = undefined;
      fn?.();
    };
    track.style.position = "relative";
    track.style.overflow = "hidden";

    const mark = (i: number) =>
      tabs.forEach((tab, j) => {
        tab.classList.toggle("buttons2", j === i);
        tab.classList.toggle("buttons3", j !== i);
        tab.setAttribute("aria-pressed", String(j === i));
      });

    const show = (i: number) => {
      if (i === at) return;
      finish();
      const from = slides[at]!;
      const to = slides[i]!;
      const dir = i > at ? 1 : -1;
      for (const el of slides) if (el !== from && el !== to) el.style.display = "none";
      at = i;
      mark(i);
      if (reduced) {
        from.style.display = "none";
        to.style.cssText += ";display:block;transform:translateX(0%);opacity:1";
        return;
      }
      // The outgoing slide leaves over the incoming one's place; both move.
      from.style.cssText += `;position:absolute;top:0;left:0;transition:transform ${SLIDE_MS}ms ease-in-out`;
      to.style.cssText += `;display:block;opacity:1;transition:none;transform:translateX(${dir * 100}%)`;
      void to.offsetWidth;
      to.style.transition = `transform ${SLIDE_MS}ms ease-in-out`;
      to.style.transform = "translateX(0%)";
      from.style.transform = `translateX(${-dir * 100}%)`;
      settle = () => {
        from.style.display = "none";
        from.style.position = "";
        from.style.top = "";
        from.style.left = "";
        from.style.transition = "";
        from.style.transform = "translateX(0%)";
        to.style.transition = "";
      };
      timer = setTimeout(finish, SLIDE_MS);
    };

    tabs.forEach((tab, i) => {
      // A link with no href is not a control: it becomes a button.
      tab.setAttribute("role", "button");
      tab.tabIndex = 0;
      const onClick = (e: Event) => {
        e.preventDefault();
        show(i);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") onClick(e);
      };
      tab.addEventListener("click", onClick);
      tab.addEventListener("keydown", onKey);
      cleanups.push(() => {
        tab.removeEventListener("click", onClick);
        tab.removeEventListener("keydown", onKey);
      });
    });
    mark(at);
    cleanups.push(finish);
  }
  return () => {
    for (const fn of cleanups) fn();
  };
}
