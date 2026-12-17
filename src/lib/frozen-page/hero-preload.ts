// Preload the hero's photograph, at high priority, in the one rendition the
// screen will use (P1-145, the hero card).
//
// The LCP on every location page is the hero band's CSS background
// (`#page-block-0`). It is named in the markup, but a background is requested
// only once the stylesheet has loaded and the band has a style, and at the
// default priority. A `<link rel=preload as=image fetchpriority=high>` asks
// for it while the head is still being parsed.
//
// The band carries one rendition per tier (image-widths.ts): the desktop URL
// inline, the phone URL in `--rd-phone` at 800px and narrower, and on home's
// slider a portrait in `--rd-swap-600` under 600px. Each tier gets its own
// link, and the links' media queries are the same ones FROZEN_ENHANCE_CSS
// swaps by, made exclusive, so a screen matches exactly one and fetches only
// the rendition its background then uses. The href is the band's own
// `url('…')` text, so the preload and the background are one request.

import { PHONE_VAR } from "./substitute";
import { PHONE_MAX_VIEWPORT } from "./image-widths";
import { DEFER_ATTR } from "./defer";

/** The id of the hero band on every frozen page. */
export const HERO_ID = "page-block-0";

/** The portrait swap's custom property (scripts/frozen/mobile-swaps.mjs). */
export const SWAP_VAR = "--rd-swap-600";

/** Where the phone rendition applies: FROZEN_ENHANCE_CSS's phone rule. */
export const PHONE_MEDIA = `(max-width:${PHONE_MAX_VIEWPORT}px)`;

/** Where the portrait swap applies (live keeps the landscape photo at 600 itself). */
export const SWAP_MEDIA = "(max-width:599.98px)";

export interface HeroPreload {
  /** Attribute-escaped, exactly as it stands inside the band's `url('…')`. */
  href: string;
  /** Absent when the band has one rendition for every width. */
  media?: string;
}

const HERO_TAG_RE = new RegExp(`<[a-z][\\w-]*\\b[^>]*\\bid="${HERO_ID}"[^>]*>`);
const STYLE_RE = /\bstyle="([^"]*)"/;

/** The `url('…')` value of `prop` in a style attribute's text, or undefined. */
function urlOf(style: string, prop: string): string | undefined {
  const escaped = prop.replace(/[-]/g, "\\-");
  const m = new RegExp(`(?:^|;)\\s*${escaped}:\\s*url\\('([^']*)'\\)`).exec(style);
  return m?.[1] || undefined;
}

/**
 * The preloads for the hero band in substituted frozen markup: one per
 * rendition tier, by exclusive media queries. None when there is no band, it
 * has no background, or it is held back (defer.ts: a held photograph must not
 * be fetched at load).
 */
export function heroPreloads(html: string): HeroPreload[] {
  const tag = HERO_TAG_RE.exec(html)?.[0];
  if (!tag || new RegExp(`\\s${DEFER_ATTR}(?:[\\s=>]|$)`).test(tag)) return [];
  const style = STYLE_RE.exec(tag)?.[1] ?? "";
  const desktop = urlOf(style, "background-image");
  if (!desktop) return [];
  const phone = urlOf(style, PHONE_VAR);
  const swap = urlOf(style, SWAP_VAR);

  const tiers: HeroPreload[] = [];
  if (swap) tiers.push({ href: swap, media: SWAP_MEDIA });
  if (phone)
    tiers.push({
      href: phone,
      media: swap ? `${PHONE_MEDIA} and (not ${SWAP_MEDIA})` : PHONE_MEDIA,
    });
  const narrowest = phone ? PHONE_MEDIA : swap ? SWAP_MEDIA : undefined;
  tiers.push(narrowest ? { href: desktop, media: `not all and ${narrowest}` } : { href: desktop });
  return tiers;
}

/** The `<link>` elements for `heroPreloads`, as markup for `<svelte:head>`. */
export function heroPreloadTags(html: string): string {
  return heroPreloads(html)
    .map(
      (p) =>
        `<link rel="preload" as="image" fetchpriority="high" href="${p.href}"${
          p.media ? ` media="${p.media}"` : ""
        }>`,
    )
    .join("");
}
