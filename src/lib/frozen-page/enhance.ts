import { NAV_IN_FLOW, STUCK_CLASS } from "./nav";
import { FORM_CSS, wireContactForm, type ContactFormOptions } from "./form";
import { PHONE_MAX_VIEWPORT } from "./image-widths";
import { PHONE_VAR } from "./substitute";
import { DEFER_CSS } from "./defer";

// Render-time repairs for the frozen live-page markup, each one a line in the
// matching ledger (`matching/LEDGER.md`), run on every render after token
// substitution. Cloudflare's protected emails, the builder's form inputs and the Google
// Fonts link are cleaned out of the committed templates themselves
// (scripts/frozen/clean-template.mjs), since a template's raw text ships to the
// browser as the page's data.

/**
 * The privacy policy, linked from the footer (the native brief's done-when 3;
 * the GA disclosure check in the launch runbook, step 7). Live's footer already
 * names "Privacy Policy", as plain text with no page behind it: that item
 * becomes the link, in the footer's own link markup. Its words stay the
 * editor's (`h.t24` on the home page). Run on the template (`prepareFrozenTemplate`).
 * LEDGER "[patch] privacy link".
 */
export function addPrivacyLink(template: string): string {
  // Live's footer column closes on three plain-text items, Terms, Privacy and
  // Disclaimer, whose slot keys differ page to page: the middle one is it.
  const item = '<li class="footer0ulli" style="display: block;">';
  const slot = String.raw`⟦t:h\.t\d+⟧`;
  const plain = `<div class="footer0ullia">${slot}</div>`;
  const re = new RegExp(
    `(${plain}</li>${item})<div class="footer0ullia">(${slot})</div>(</li>${item}${plain}</li></ul>)`,
  );
  return template.replace(re, '$1<a class="footer0ullia rd-privacy" href="/privacy">$2</a>$3');
}

/** Repairs keyed on a slot token, so they run on the template, before
 *  substitution: what they find is the slot, whatever an editor wrote in it. */
export function prepareFrozenTemplate(template: string): string {
  return addPrivacyLink(template);
}

/**
 * The mobile menu's toggle is a bare checkbox whose label holds only the three
 * drawn lines, so it has no accessible name (axe "label"). Name it "Menu".
 * LEDGER "[patch] nav anchors".
 */
export function nameMenuToggle(html: string): string {
  return html.replace(
    /<input id="navigation0-menuicon" type="checkbox"(?![^>]*aria-label)/,
    '<input id="navigation0-menuicon" type="checkbox" aria-label="Menu"',
  );
}

/**
 * The bands' container is the page's main content: live has no `<main>`, so
 * `/` had no main landmark and the layout's skip link had nowhere to go. It
 * gets `role="main"` and is the skip link's target (`+layout.svelte`).
 */
export function markMainLandmark(html: string): string {
  return html.replace(
    /<div id="page-content">/,
    '<div id="page-content" role="main" tabindex="-1">',
  );
}

/**
 * The freeze caught the mobile menu button with the builder's script-set
 * inline position (`right: 85px; top: 50%; margin-top: -10px`), 75px left of
 * where live's served markup puts it (`right: 10px`, matching/spec/capture).
 * The stylesheet's own `top:50%; margin-top:-10px` still centres it.
 */
export function fixMenuButton(html: string): string {
  return html.replace(
    /(<div id="navigation0-menu" class="navigation0-menu" style=")right: 85px; top: 50%; margin-top: -10px;(")/,
    "$1right: 10px;$2",
  );
}

const NAV_RE = /<nav id="navigation0"[^>]*data-type="sticky-over"[^>]*>[\s\S]*?<\/nav>/;
const FIRST_ROW_RE =
  /(<div class="navigation0h navigation0h-d nav-holder"[^>]*><div class="navigation0row">)(<ul class="ibb navigation0section navigation0left">[\s\S]*?<\/ul>)(<ul class="ibb navigation0section navigation0center">[\s\S]*?<\/ul>)(<ul class="ibb navigation0section navigation0right"><\/ul>)<\/div>/;
/** The menu's section links: live's are `/#8` (home's band 8) on every page. */
const HASH_LINK_RE = /href="#(page-block-\d+)"/g;
/** The two white rules live's script draws between the open menu's lists. */
const MENU_RULES =
  '<div style="margin: 40px auto 0px; border-bottom: 1px solid rgb(255, 255, 255); max-width: 80%;"></div>' +
  '<div style="margin: 2px auto 40px; border-bottom: 1px solid rgb(255, 255, 255); max-width: 80%;"></div>';

/**
 * Live's sticky-over nav (nav.ts), as live's page loads it: in the flow after
 * the first band, not fixed over it. Its open menu is laid out as live's
 * script lays it out the first time it opens: the logo first, the locations
 * 80px under it, then two white rules before the main links. The open menu is
 * the only place that row shows (the builder treats every width as mobile),
 * so it is laid out once here. Its section links go to home's bands from every
 * page, as live's `/#8` do; the freeze kept them as same-page `#page-block-8`,
 * which on a location page is that page's own band 8. LEDGER "[patch] sticky-over nav".
 */
export function placeStickyOverNav(html: string): string {
  const nav = NAV_RE.exec(html)?.[0];
  const next = '<section id="page-block-1"';
  if (!nav || !html.includes(next)) return html;
  const placed = nav
    .replace(/^(<nav [^>]*style=")[^"]*(")/, `$1${NAV_IN_FLOW}$2`)
    .replace(
      FIRST_ROW_RE,
      (_, open: string, left: string, center: string, right: string) =>
        open +
        center +
        left.replace(/^<ul ([^>]*)>/, '<ul $1 style="margin-top: 80px;">') +
        right +
        MENU_RULES +
        "</div>",
    );
  // Replacer functions throughout: the nav holds editor text, and a `$&` or
  // `$'` in a replacement STRING would be expanded by `replace`.
  const moved = placed.replace(HASH_LINK_RE, 'href="/#$1"');
  return html.replace(nav, () => "").replace(next, () => moved + next);
}

/** The id of the "Pick A Location" overlay. */
export const LOCATIONS_OVERLAY_ID = "rd-locations";

/**
 * Live's "Join Now" buttons (`href="#"`, `data-expand-item-ref`) open, by
 * script, an overlay holding the hidden "Pick A Location" section
 * (`#page-block-14`): white at 85% over the page, the section in a white box
 * 600px wide at most, a close button at its top right. Here the section is
 * wrapped in that overlay's own markup (measured on live, 12-15), and each
 * button links to it, so `:target` opens it without JavaScript; FrozenPage
 * adds the dialog behaviour (focus, Escape, no scroll jump) when it can.
 * LEDGER "[patch] nav anchors".
 */
export function wireLocationsOverlay(html: string): string {
  const section = /<section id="page-block-14" class="blocks0"[\s\S]*?<\/section>/.exec(html);
  if (!section) return html;
  const titled = section[0].replace(
    /<h2 class="block-title text0">/,
    '<h2 class="block-title text0" id="rd-locations-title">',
  );
  const overlay =
    `<div id="${LOCATIONS_OVERLAY_ID}" class="overlay-container rd-overlay" role="dialog" aria-modal="true" aria-labelledby="rd-locations-title">` +
    '<span class="ib middle" style="height: 100%;"></span>' +
    '<div class="ibb middle overlay-content" style="margin: 30px 0px; width: 100%; max-width: 100%; white-space: normal; position: relative;">' +
    titled +
    '<div class="overlay-tr"><a href="#rd-closed" class="ib middle icon click rd-overlay-close" aria-label="Close" style="width: 24px; height: 24px;">' +
    '<svg xmlns="http://www.w3.org/2000/svg" style="width: 24px; height: 24px;" aria-hidden="true"><use xlink:href="#site-icon-close" fill="black"></use></svg></a></div>' +
    "</div></div>";
  return html
    .replace(section[0], () => overlay)
    .replace(/href="#"( data-expand-item-ref="\d+")/g, `href="#${LOCATIONS_OVERLAY_ID}"$1`);
}

/** Live's orange, as text: 2.53:1 on white and 3.15:1 on the slate ground. */
export const LIVE_ORANGE = "#fd802c";
/** The same hue at the lightness that clears 4.5:1 on white (4.53:1). */
export const TEXT_ORANGE = "#c85102";
/** The same hue at the lightness that clears 4.5:1 on slate `#3E526E` (4.54:1). */
export const TEXT_ORANGE_ON_SLATE = "#feb381";

/**
 * Live names its serif `lstb`, the family its Adobe Fonts kit serves. The
 * mirror's kit is Reddoor's (noj4tji), which serves FreightText Pro as
 * "freight-text-pro" (weights 300 to 900; the page's weight is live's, 400 or
 * 500, unchanged). The frozen CSS stays byte-faithful; only its family name is
 * swapped here. Decision: home base decisions/2026-12-17-2318-worthe-freight-licence.md.
 */
export function useKitSerif(css: string): string {
  return css.replace(/font-family:\s*lstb\b/g, 'font-family:"freight-text-pro"');
}

/**
 * Live's orange text (buttons, links, a hover) fails AA wherever it stands:
 * axe's serious `color-contrast` on every page (12-15). Only `color`
 * declarations change, in place, so the stylesheet's cascade is live's; the
 * borders and underlines keep live's orange. On the slate bands (`.blocks1`)
 * the one orange text live has there, `.buttons0` ("Class Schedule"), takes a
 * light orange instead; every other link on slate is white on live
 * (`.buttons1`–`.buttons3`), and stays so (review round 1: a rule on every
 * `.blocks1 a` turned them peach). LEDGER "[a11y] orange text".
 */
export function darkenOrangeText(css: string): string {
  return (
    css.replace(/([{;])color:#fd802c(?=[;}])/gi, `$1color:${TEXT_ORANGE}`) +
    `.blocks1 .buttons0{color:${TEXT_ORANGE_ON_SLATE}}`
  );
}

/**
 * On a location page every in-page link (`#page-block-N`) is live's `/#N`, a
 * link to one of home's bands (the footer's Rates & Packages, Classes,
 * Locations and Contact Us, and the "Locations" button): the freeze kept them
 * as same-page links, which land on the location page's own band N. Only the
 * home page keeps them as they are. LEDGER "[patch] nav anchors".
 */
export function pointAnchorsHome(html: string): string {
  return html.replace(HASH_LINK_RE, 'href="/#$1"');
}

/**
 * The form's required-field asterisks carry live's orange inline
 * (`style="color: rgb(253, 128, 44);"`), which `darkenOrangeText` cannot reach
 * from the stylesheet: the same AA shade. LEDGER "[a11y] orange text".
 */
export function darkenInlineOrange(html: string): string {
  return html.replace(/style="color: rgb\(253, 128, 44\);"/g, `style="color: ${TEXT_ORANGE};"`);
}

/**
 * Home's four linked bands, named (Nicole, MarkUp 12-17: "could you name the
 * blocks so the URL reads like /memberships ? Rn it goes to #page-block-8").
 * The names follow the menu's labels; band 8 takes Nicole's word.
 */
export const SECTION_NAMES: Readonly<Record<string, string>> = {
  "page-block-2": "locations",
  "page-block-8": "memberships",
  "page-block-10": "classes",
  "page-block-12": "contact",
};

/**
 * Every link to one of home's named bands uses its name (`#memberships`, or
 * `/#memberships` from a location page), and on home a zero-height target
 * with that id sits just before the band. The band keeps its own id, so its
 * stylesheet rules still match, and an old `#page-block-8` link still lands.
 * Runs after `pointAnchorsHome`, so both forms are named.
 */
export function nameSectionAnchors(html: string, home: boolean): string {
  const named = html.replace(/href="(\/?)#(page-block-\d+)"/g, (link, root: string, id: string) => {
    const name = SECTION_NAMES[id];
    return name ? `href="${root}#${name}"` : link;
  });
  if (!home) return named;
  return named.replace(/<section id="(page-block-\d+)"/g, (tag, id: string) => {
    const name = SECTION_NAMES[id];
    return name ? `<span id="${name}" class="rd-anchor"></span>${tag}` : tag;
  });
}

/** The footer's location names that live left as plain text. */
const FOOTER_LOCATION_LINKS: ReadonlyArray<[RegExp, string]> = [
  [/^the pinnacle$/i, "/pinnacle"],
  [/^media studios$/i, "/media-studios"],
];

/**
 * The footer lists the four locations, and live links only the Tower's and
 * the Pointe's names, to their pages; the Pinnacle's and Media Studios' are
 * plain underlined text (Nicole, MarkUp 12-17: "links not working for
 * pinnacle or media studios"). Each becomes a link to its page, as the other
 * two are. Matched on the substituted name, so a renamed one is left alone.
 */
export function linkFooterLocations(html: string): string {
  return html.replace(/<div class="footer0ullia"><u>([^<]*)<\/u><\/div>/g, (tag, name: string) => {
    const href = FOOTER_LOCATION_LINKS.find(([re]) => re.test(name.trim()))?.[1];
    return href ? `<a class="footer0ullia" href="${href}"><u>${name}</u></a>` : tag;
  });
}

/** All render-time markup repairs, applied after token substitution, in order. */
const REPAIRS: ReadonlyArray<(html: string) => string> = [
  fixMenuButton,
  placeStickyOverNav,
  nameMenuToggle,
  wireLocationsOverlay,
  markMainLandmark,
  darkenInlineOrange,
  linkFooterLocations,
];

/** All repairs, then the contact form's wiring (form.ts) on the page that has it. */
export function enhanceFrozenHtml(
  html: string,
  form: ContactFormOptions = {},
  page: { home?: boolean } = {},
): string {
  const repaired = REPAIRS.reduce((out, repair) => repair(out), html);
  const home = page.home !== false;
  const anchored = nameSectionAnchors(home ? repaired : pointAnchorsHome(repaired), home);
  return wireContactForm(anchored, form);
}

/**
 * Appended AFTER the artifact CSS (same injected <style>), so these win over
 * the freeze's reveal-force block by both order and specificity. The generic
 * repairs are the Tower's (reddoorla/the-tower-burbank `2cfdd12`); FIT's own
 * follow them, each measured against live.
 */
export const FROZEN_ENHANCE_CSS = [
  // Scroll-reveal for below-fold `.block-effects` elements: FrozenPage adds
  // `wait` only to elements below the viewport and swaps to `run` on
  // intersection. No-JS and reduced-motion visitors keep the force-visible page.
  ".block-effects.rd-fx-wait{opacity:0!important;transform:translateY(18px)!important;transition:none!important}",
  ".block-effects.rd-fx-run{opacity:1!important;transform:none!important;transition:opacity .65s cubic-bezier(.2,.55,.88,.95),transform .65s cubic-bezier(.2,.55,.88,.95)!important}",
  // Anchor targets clear the fixed nav, 56px tall at every width (its logo
  // is 200px wide once fixed). Live's script lands each band 8px under it.
  '[id^="page-block-"],.rd-anchor{scroll-margin-top:56px}',
  // A band's named target (nameSectionAnchors) takes no room.
  ".rd-anchor{display:block;height:0}",
  // A coach's photo is a portrait (Nicole, MarkUp 12-17: "Could we adjust
  // this to be more portrait in proportion? The crop is weird"). Live sets
  // each photo `contain` in a square, so a landscape photo showed as a short
  // strip with white above and below. My reading: 4:5, filled, framed on the
  // upper third where the face is.
  ".feed-container .ib.imgfit{background-size:cover!important;background-position:50% 25%!important}",
  ".feed-container .ib.imgfit>.mediaRatio{padding-bottom:125%!important}",
  // The bio's box is cut at 180px tall until Read More (feeds.ts CLOSED), so
  // a 4:5 frame wider than 144px (144 x 1.25 = 180) is clipped. Cap the frame
  // at 144px so the whole photo shows at every width; the 4:5 ratio stays.
  ".feed-container .ib.imgfit{width:144px!important}",
  // The Read More / Contact row under the feed is frozen at 40% of the feed,
  // which the 144px photo no longer matches: its margin follows the photo cap.
  ".feed-container+div{margin-left:min(40%,144px)!important}",
  // The starter's base `html` rule reserves a scrollbar gutter and pads anchor
  // jumps by 100px, and Tailwind's preflight sets `line-height:1.5` on html,
  // which every line box with an inline-block in it inherits. Live has none of
  // them (the Tower's gate, 12-14). Unlayered, so it beats `@layer base`.
  "html{scrollbar-gutter:auto;scroll-padding-top:0;line-height:normal}",
  // Keyboard focus that shows. Above 800px the menu checkbox is hidden with
  // its menu, so it leaves the tab order instead of being an invisible stop;
  // below, its focus rings the menu button.
  "@media not all and (max-width:800px){#navigation0-menuicon{display:none}}",
  "#navigation0-menuicon:focus-visible~.navigation0-menu .navigation0-menuiconholder{outline:2px solid #c85102;outline-offset:6px}",
  // Open, the menu is slate, where #c85102 is 1.76:1: the ring turns white.
  "#navigation0-menuicon:checked:focus-visible~.navigation0-menu .navigation0-menuiconholder{outline-color:#fff}",
  // The sticky-over nav (nav.ts, placeStickyOverNav). Open, live's script
  // fixes it over the whole screen, stops the page scrolling and moves the
  // close button to the top corner (measured on live 12-15 at 390 and 1280:
  // 27px from the top). Its logo is 300px wide in the flow from 600px, 200px
  // when fixed, open or narrower. Above 1280px live's script centres the
  // button's 1280px row: right = (width - 1270) / 2.
  "#navigation0:has(#navigation0-menuicon:checked){position:fixed!important;inset:0!important;margin-top:0!important}",
  "body:has(#navigation0-menuicon:checked){overflow:hidden}",
  "#navigation0-menuicon:checked~.navigation0-menu{top:27px!important;margin-top:0!important}",
  `@media (min-width:600px){#navigation0:not(.${STUCK_CLASS}):not(:has(#navigation0-menuicon:checked)) .camediaload{width:300px!important}}`,
  "@media (min-width:1280.02px){#navigation0-menu{right:calc(50vw - 635px)!important}}",
  "#page-block-3-left:focus-visible,#page-block-3-right:focus-visible{outline:2px solid #00233f!important;outline-offset:2px;box-shadow:0 0 0 4px #fff}",
  // Tailwind's preflight (`@layer base`) restyles every element the template's
  // CSS leaves to the browser. The order statement puts this layer after
  // Tailwind's four (layers rank by first mention), and it reverts each
  // property to the browser's default inside the frozen page only; the
  // template's own CSS is unlayered and still wins over it.
  "@layer properties,theme,base,components,utilities,frozen-ua;@layer frozen-ua{.frozen-root,.frozen-root *,.frozen-root ::before,.frozen-root ::after{all:revert}}",
  // Live's CSS is `auto` (focus scrolls are instant), though its script glides
  // in-page link clicks over 15 to 17 frames; the starter's base layer is
  // smooth. Smooth focus scrolls were cancelled by nav.ts's flip compensation,
  // which left a Tabbed-to link off-screen at 1280 and 900 (review round 3), so
  // the frozen page takes live's CSS value and link clicks jump. LEDGER
  // "[deviation] `html{scroll-behavior:smooth}`" is cut ("[cut] scroll-behavior").
  "html{scroll-behavior:auto}",
  // The "Pick A Location" overlay (wireLocationsOverlay): live's
  // `.overlay-container` inline style, shown when targeted (no JS) or opened
  // by FrozenPage. The section inside it was `display:none` on the page.
  ".rd-overlay{display:none;position:fixed;inset:0;overflow:hidden auto;z-index:20;text-align:center;white-space:nowrap}",
  // Once the page is hydrated (`rd-js`), the open class alone shows it, so a
  // `:target` the URL no longer names cannot hold it open after Escape.
  ".rd-overlay:target:not(.rd-js),.rd-overlay.rd-open{display:block}",
  ".rd-overlay #page-block-14{display:block}",
  ".rd-overlay-close:focus-visible{outline:2px solid #00233f;outline-offset:4px}",
  // Live's overlay stops the page scrolling under it (body overflow hidden).
  "body:has(.rd-overlay.rd-open),body:has(.rd-overlay:target:not(.rd-js)){overflow:hidden}",
  // The location pages' "Center Features" tiles: live's script adds a slate
  // wash holding the tile's detail lines, faded in on hover (250ms). The wash
  // is in the template at opacity 0; hover shows it, without a script.
  '.cagriditem[data-prototype^="custom_fd73f5f7"] .camediaload>div[style*="opacity: 0"]{transition:opacity .25s ease-in-out}',
  '.cagriditem[data-prototype^="custom_fd73f5f7"] .camediaload:hover>div[style*="opacity: 0"]{opacity:1!important}',
  // Live's script sets the photo box relative, so the wash covers the photo
  // and stops above the caption; without it the wash ran 23px over the caption.
  '.cagriditem[data-prototype^="custom_fd73f5f7"] .camediaload{position:relative}',
  // The decoded "E-mail Us" address was Cloudflare's plain span on live, white
  // on slate with no underline; as a link it keeps that look.
  '.blocks1 a[href^="mailto:"]:not([class]){color:inherit;text-decoration:none}',
  // Live's Submit has no focus style; here it has one.
  '.forms0-form button[type="submit"]:focus-visible{outline:2px solid #00233f;outline-offset:3px}',
  // Each photograph's phone rendition (image-widths.ts), for screens up to
  // 800px. Before the slider's portrait swap below, which must win under 600.
  `@media (max-width:${PHONE_MAX_VIEWPORT}px){[style*="${PHONE_VAR}:"]{background-image:var(${PHONE_VAR})!important}}`,
  // Live's home slider shows a portrait photograph on each slide below 600px
  // (at 600 itself live keeps the landscape one; review round 2);
  // scripts/frozen/mobile-swaps.mjs carries it in this property.
  // LEDGER "[patch] mobile photographs".
  '@media (max-width:599.98px){[style*="--rd-swap-600:"]{background-image:var(--rd-swap-600)!important}}',
  // The location pages' photo strip (`grid-5-140`): live's script sizes its
  // thumbnails at load to as many 140px columns as fit, up to five, so a
  // phone shows two and a small tablet three (measured on live 12-15: 50% to
  // 419px, 33.3% from 420 to 555px, 20% from 560px). The freeze kept the
  // desktop's 20% at every width. LEDGER "[patch] photo strip".
  "@media (max-width:559.98px){.cagriditem.grid-5-140{width:33.3333%!important}}",
  "@media (max-width:419.98px){.cagriditem.grid-5-140{width:50%!important}}",
  FORM_CSS,
  // Photographs well below the fold wait for the page's script (defer.ts).
  DEFER_CSS,
].join("");
