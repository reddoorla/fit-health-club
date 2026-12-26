// How wide a frozen page paints each Prismic photograph. The measure
// (measure-image-widths.mjs) and the smoke check that holds its result to the
// page (tests/smoke/frozen-images.spec.ts) read it the same way.

/**
 * @typedef {{ media: string | null, bgFile?: string | undefined, swapFile?: string | undefined, painted?: string | undefined, size: string, W: number, H: number, top: number }} Probed
 */

/**
 * The last path segment of a Prismic image URL: one file per upload.
 * @param {string | null | undefined} url
 */
export const fileOf = (url) => (url ? new URL(url).pathname.split("/").pop() : undefined);

/**
 * In the page: every element whose inline style names a Prismic image, in
 * document order. Playwright sends its source to the browser, so it can use
 * nothing from outside itself.
 * @returns {Probed[]}
 */
export function probe() {
  /** @param {string | null | undefined} s */
  const file = (s) => /images\.prismic\.io\/[^/]+\/([^?'")]+)/.exec(s ?? "")?.[1];
  const out = [];
  for (const el of document.querySelectorAll('[style*="images.prismic.io"]')) {
    const style = el.getAttribute("style") ?? "";
    const cs = getComputedStyle(el);
    /** @type {Element | null} */
    let box = el;
    if (!el.getClientRects().length) {
      const slide = el.closest(".block-subcontent");
      const shown =
        slide?.parentElement &&
        [...slide.parentElement.children].find((c) => c.getClientRects().length);
      box = shown?.querySelector(`.${el.classList[0]}`) ?? null;
    }
    const r = box?.getClientRects().length ? box.getBoundingClientRect() : null;
    out.push({
      media: el.getAttribute("data-media"),
      bgFile: file(/background-image:url\(([^)]*)\)/.exec(style)?.[1]),
      swapFile: file(/--rd-swap-600:url\(([^)]*)\)/.exec(style)?.[1]),
      painted: file(cs.backgroundImage),
      size: cs.backgroundSize.split(",")[0].trim(),
      W: r?.width ?? 0,
      H: r?.height ?? 0,
      top: r ? r.top + window.scrollY : 0,
    });
  }
  return out;
}

/**
 * The width a background is drawn at, in CSS px.
 * @param {{ size: string, W: number, H: number }} box
 * @param {{ width: number, height: number }} own the photograph's own size
 */
export function drawnWidth({ size, W, H }, own) {
  const ar = own.width / own.height;
  if (size === "cover") return Math.max(W, H * ar);
  if (size === "contain") return Math.min(W, H * ar);
  const [a = "auto", b = "auto"] = size.split(/\s+/);
  /** @param {string} p  @param {number} ref */
  const len = (p, ref) =>
    p.endsWith("%") ? (parseFloat(p) / 100) * ref : p.endsWith("px") ? parseFloat(p) : null;
  const w = len(a, W);
  const h = len(b, H);
  if (w != null) return w;
  if (h != null) return h * ar;
  return own.width;
}
