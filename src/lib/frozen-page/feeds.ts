// The location pages' coaches. Each bio is cut at 180px; live's script makes
// the coach's "Read More" open it in place (max-height 180px to 2000px, 250ms)
// and become "Read Less", and close it again. Without a script the link stays
// as live's would be without one: a link to `#`. LEDGER "[patch] Read More".

/** Live's open and closed heights, and its animation. */
export const CLOSED = "180px";
export const OPEN = "2000px";
export const EXPAND_MS = 250;
/** Live's script writes this text on the open link. */
export const READ_LESS = "Read Less";

/** Wire every coach's Read More. Returns a cleanup. */
export function hydrateReadMore(root: Document = document): () => void {
  const cleanups: (() => void)[] = [];
  let n = 0;
  for (const link of root.querySelectorAll<HTMLAnchorElement>("a.feed-read-more")) {
    const item = link.closest<HTMLElement>("[data-exec]")?.parentElement ?? link.parentElement;
    const body = item?.querySelector<HTMLElement>(".feed-container");
    if (!body) continue;
    const more = link.textContent ?? "";
    body.id ||= `rd-feed-${++n}`;
    body.style.transition = `max-height ${EXPAND_MS}ms ease-in-out`;
    link.setAttribute("role", "button");
    link.setAttribute("aria-controls", body.id);
    link.setAttribute("aria-expanded", "false");
    const onClick = (e: Event) => {
      e.preventDefault();
      const open = link.getAttribute("aria-expanded") !== "true";
      link.setAttribute("aria-expanded", String(open));
      body.style.maxHeight = open ? OPEN : CLOSED;
      link.textContent = open ? READ_LESS : more;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " ") onClick(e);
    };
    link.addEventListener("click", onClick);
    link.addEventListener("keydown", onKey);
    cleanups.push(() => {
      link.removeEventListener("click", onClick);
      link.removeEventListener("keydown", onKey);
    });
  }
  return () => {
    for (const fn of cleanups) fn();
  };
}
