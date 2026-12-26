// Size each frozen image by the width it paints (P1-145, continuation 4).
//
// Prismic's image URLs ask imgix for the original (`?auto=format,compress`,
// no `w`), so P5 on #5's preview sent home 672KB of photographs against live's
// 144KB: one 3900px photo was 261KB where live sends a 16KB `w:600`, and
// Lighthouse mobile performance read 89 against live's 96.
//
// Each image slot's painted width was measured on the five pages, every 10px
// from 320 to 1440 (`scripts/frozen/measure-image-widths.mjs`), and committed
// as `frozen/<uid>.widths.json`: the widest the background draws (CSS px,
// after `cover`/`contain`) above 800px, and at or below it. A slot gets two
// renditions from those:
// - desktop: twice its painted width, up to 2200 (what live's own loader sends
//   a 1440 screen at 2x is `w:2200`);
// - phone (800px and narrower): twice its painted width, up to 800 (live sends
//   a 390 phone at 3x `w:800`).
// Each rounded up to 100, and never wider than the image itself: imgix's
// default `fit=clip` scales up. Slots holding the same photograph share a
// rendition where that does not make the first load heavier (`shareWidths`).
//
// The widths hold for photographs of today's shape: a `cover` background is
// drawn as wide as the photograph's aspect makes it, so a wider one swapped in
// needs the measure re-run (docs/launch-handoff.md).
//
// The desktop URL stays in the element's inline `background-image`; a phone
// URL that differs rides beside it in `--rd-phone`, which one media rule in
// FROZEN_ENHANCE_CSS swaps in. Both are in the markup before the first paint,
// so the browser fetches only the one that applies.

import { isDeferred } from "./defer";

/** A slot's widest painted width in CSS px per tier; 0 where it never paints. */
export interface PaintedWidths {
  desktop: number;
  phone: number;
  /** The highest its element sits on the page at any width, in CSS px (defer.ts). */
  top?: number;
}

export const DENSITY = 2;
export const DESKTOP_CAP = 2200;
export const PHONE_CAP = 800;
/** The phone tier's upper bound, in CSS px (the media rule's `max-width`).
 *  `scripts/frozen/measure-image-widths.mjs` keeps its own copy: change both. */
export const PHONE_MAX_VIEWPORT = 800;
const STEP = 100;

/**
 * `widths` with a photograph's slots agreeing on a size where they can, so one
 * placed several times on a page is not fetched once per slot. A slot that
 * waits for the scroll (defer.ts) matches the widest of all its photograph's
 * slots; one that loads at once matches only the others that do, so the first
 * load never grows for a photograph further down. A small slot at the top and a
 * larger one below therefore still fetch two sizes. A tier a slot never paints
 * in stays 0, and a slot with no measurement is left to the caps.
 */
export function shareWidths(
  slots: readonly { key: string; url?: string | undefined }[],
  widths: Readonly<Record<string, PaintedWidths>>,
): Record<string, PaintedWidths> {
  const placed = slots.flatMap(({ key, url }) => {
    const painted = widths[key];
    return url && painted ? [{ key, url, painted, waits: isDeferred(painted.top) }] : [];
  });
  const shared = { ...widths };
  for (const slot of placed) {
    const same = placed.filter((o) => o.url === slot.url && (slot.waits || !o.waits));
    const widest = (tier: "desktop" | "phone") =>
      slot.painted[tier] > 0 ? Math.max(...same.map((o) => o.painted[tier])) : 0;
    shared[slot.key] = { ...slot.painted, desktop: widest("desktop"), phone: widest("phone") };
  }
  return shared;
}

const IMGIX_HOST = "images.prismic.io";

/** The `w` to ask for: `painted` px at DENSITY, rounded up to STEP, capped at
 *  `cap` and at the image's own width when it is known. A painted width that
 *  is not a positive number asks for the cap. */
export function renditionWidth(painted: number, own: number | undefined, cap: number): number {
  const wanted = painted > 0 ? Math.ceil((painted * DENSITY) / STEP) * STEP : cap;
  return Math.min(wanted, cap, own && own > 0 ? own : Infinity);
}

/**
 * `url` asking imgix for `w` px. An existing `w` (Prismic writes one when an
 * editor crops) is replaced and its `h` dropped, so imgix keeps the crop's
 * aspect; every other parameter, `rect` included, is kept. A URL on any other
 * host, or one that does not parse, is returned unchanged.
 */
export function withWidth(url: string, w: number): string {
  const u = imgixUrl(url);
  if (!u) return url;
  u.searchParams.delete("h");
  u.searchParams.set("w", String(w));
  return u.toString();
}

function imgixUrl(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.hostname === IMGIX_HOST ? u : null;
  } catch {
    return null;
  }
}

/**
 * The desktop and phone URLs for one image slot. `entry` is the slot's
 * measured entry; with none (a slot the measure never saw) each tier gets its
 * cap. A tier the slot never paints in takes the other tier's rendition. A URL
 * whose image width is unknown is returned unchanged.
 */
export function sizeImage(
  url: string | undefined,
  own: number | undefined,
  entry: PaintedWidths | undefined,
): { url?: string; phoneUrl?: string } {
  // An entry with no positive width in either tier is no measurement.
  const painted = entry && (entry.desktop > 0 || entry.phone > 0) ? entry : undefined;
  // Without the image's own width nothing stops imgix scaling it up (a
  // `media_url` slot has none), so such a URL is left as it is.
  if (!url || !imgixUrl(url) || !own) return { url };
  const pw0 = renditionWidth(painted ? painted.phone : PHONE_CAP / DENSITY, own, PHONE_CAP);
  const dw0 = renditionWidth(painted ? painted.desktop : DESKTOP_CAP / DENSITY, own, DESKTOP_CAP);
  // A tier the slot never paints in (0) takes the other tier's rendition.
  const dw = painted && !painted.desktop ? pw0 : dw0;
  const pw = painted && !painted.phone ? dw0 : pw0;
  const sized = withWidth(url, dw);
  return pw === dw ? { url: sized } : { url: sized, phoneUrl: withWidth(url, pw) };
}
