// Render-time repairs for the frozen live-page markup, each one a line in the
// matching ledger ("2026-12-14, the frozen home page"). The committed
// artifact stays byte-faithful to the freeze; these run on every render.

/**
 * Decode one Cloudflare email-protection payload: first hex byte is the XOR
 * key, the rest are the address's chars.
 */
export function decodeCfEmail(hex: string): string {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

/**
 * The original site sat behind Cloudflare, whose email obfuscation rewrote
 * mailto links to `/cdn-cgi/l/email-protection#<hex>` hrefs and `[email
 * protected]` placeholder spans carrying `data-cfemail="<hex>"`. The decoding
 * script is gone with the CDN, so restore both from the baked payloads:
 * hrefs become real `mailto:`, placeholder text becomes the address.
 */
export function rewriteCfEmails(html: string): string {
  return html
    .replace(
      /href="\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]+)"/g,
      (_, hex: string) => `href="mailto:${decodeCfEmail(hex)}"`,
    )
    .replace(
      /(<[^>]*data-cfemail="([0-9a-fA-F]+)"[^>]*>)[^<]*(<)/g,
      (_, open: string, hex: string, close: string) => `${open}${decodeCfEmail(hex)}${close}`,
    );
}

/** The name of the footer's portfolio link when its logo is not showing. */
export const PORTFOLIO_LINK_NAME = "The Burbank Portfolio";

/**
 * The footer's last link wraps only the Burbank Portfolio logo
 * (`TBP-Outline-Web.png`), which answers HTTP 500 on live and so is left empty
 * (docs/launch-handoff.md). An image-only link with no image has no name
 * (WCAG 2.4.4, 4.1.2): name it after where it goes. A link that already has a
 * name, from text or its logo's alt, is left alone. LEDGER "[patch] alt text".
 */
export function namePortfolioLink(html: string): string {
  return html.replace(
    /<a class="footer0ullia" href="https:\/\/www\.theburbankportfolio\.com\/">([\s\S]*?)<\/a>/,
    (whole, inner: string) => {
      const hasName = /aria-label="/.test(inner) || inner.replace(/<[^>]*>/g, "").trim() !== "";
      if (hasName) return whole;
      return whole.replace("<a class=", `<a aria-label="${PORTFOLIO_LINK_NAME}" class=`);
    },
  );
}

/**
 * The privacy policy, linked from the footer (the original brief's done-when
 * 3; the GA disclosure check in the launch runbook, step 7). Appended as the
 * last item of the footer's contact column, in that column's own markup.
 * LEDGER "[patch] privacy link".
 */
export function addPrivacyLink(html: string): string {
  return html.replace(
    /<\/ul><\/div><\/div><\/footer>/,
    '<li class="footer0ulli" style="display: block;"><a class="footer0ullia rd-privacy" href="/privacy">Privacy</a></li></ul></div></div></footer>',
  );
}

/** The darkened light end of the slate grounds behind white text:
 *  `--color-stone-deep` (#767470), white on it 4.66:1 (the operator, 12-10:
 *  decisions/2026-12-10-2227-p1-145-tower-contrast-and-deletes.md). */
export const STONE_DEEP = "rgb(118, 116, 112)";

/**
 * The three slate-to-stone grounds (bands 0, 3 and 5) carry white text, and
 * their stone end (#afada8 / #adaba6) gives white 2.24:1 to 2.29:1. Darken only
 * that end, only on the slate grounds (which are the only ones under white
 * text). LEDGER "[a11y] gradient grounds".
 */
export function darkenInkGrounds(html: string): string {
  return html.replace(
    /linear-gradient\((\d+deg), rgb\(82, 102, 126\) 0%, rgb\(17[35], 17[13], 16[68]\) 100%\)/g,
    (_, angle: string) => `linear-gradient(${angle}, rgb(82, 102, 126) 0%, ${STONE_DEEP} 100%)`,
  );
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
 * inline position (`right:90px; top:50%; margin-top:-10px`): 70px left of
 * live's, over the logo at 320, and with the menu open the close X dropped to
 * mid-screen. Live's served markup has `right: 20px` (matching/spec/capture).
 */
export function fixMenuButton(html: string): string {
  return html.replace(
    /(<div id="navigation0-menu" class="navigation0-menu" style=")right: 90px; top: 50%; margin-top: -10px;(")/,
    "$1right: 20px;$2",
  );
}

/** All render-time markup repairs, applied after token substitution, in order. */
const REPAIRS: ReadonlyArray<(html: string) => string> = [
  rewriteCfEmails,
  fixMenuButton,
  nameMenuToggle,
  darkenInkGrounds,
  namePortfolioLink,
  addPrivacyLink,
  markMainLandmark,
];

export function enhanceFrozenHtml(html: string): string {
  return REPAIRS.reduce((out, repair) => repair(out), html);
}

/**
 * Appended AFTER the artifact CSS (same injected <style>), so these win over
 * the freeze's reveal-force block by both order and specificity:
 * - `.rd-fx-wait/.rd-fx-run`: scroll-reveal for below-fold `.block-effects`
 *   elements — FrozenPage's hydration adds `wait` only to elements below the
 *   viewport (above-fold content never flashes) and swaps to `run` on
 *   intersection. No-JS and reduced-motion users keep the force-visible page.
 * - `scroll-margin-top`: anchor targets clear the fixed nav — 100px,
 *   matching the original's measured landing gap exactly.
 * - `scroll-behavior`: smooth native anchor scrolling, motion-gated.
 */
export const FROZEN_ENHANCE_CSS = [
  ".block-effects.rd-fx-wait{opacity:0!important;transform:translateY(18px)!important;transition:none!important}",
  ".block-effects.rd-fx-run{opacity:1!important;transform:none!important;transition:opacity .65s cubic-bezier(.2,.55,.88,.95),transform .65s cubic-bezier(.2,.55,.88,.95)!important}",
  '[id^="page-block-"]{scroll-margin-top:100px}',
  // The starter's base `html` rule reserves a scrollbar gutter and pads anchor
  // jumps by 100px. Live has neither: the gutter narrowed every column by 15px
  // where scrollbars overlay (the matching gate's 834 run wrapped band 9's
  // logos), and the padding stacked on the scroll-margin above, landing every
  // nav anchor 200px down. Tailwind's preflight also sets `line-height:1.5`
  // on html, which every line box with an inline-block in it (the divider
  // rules) inherits: 25px instead of live's 20px, a 5px drift per divider
  // (the gate's band 9 at 900). Unlayered, so it beats `@layer base`.
  "html{scrollbar-gutter:auto;scroll-padding-top:0;line-height:normal}",
  // The skip link's target clears the fixed 100px nav (review round 2).
  "#page-content{scroll-margin-top:100px}",
  // Live's script moves the menu button to the top corner when the menu
  // opens (`top:40px; margin-top:0`); the checkbox's checked state does it
  // here, with or without JS. Otherwise the close X sat mid-screen.
  "#navigation0-menuicon:checked~.navigation0-menu{top:40px;margin-top:0}",
  // Keyboard focus that shows. Above 800px the menu checkbox is hidden with
  // its menu, so it leaves the tab order instead of being an invisible stop;
  // below, its focus rings the menu button. The slider arrows' `outline:none`
  // hid their focus. (Live has the same gaps: review round 1, lens 2.)
  "@media not all and (max-width:800px){#navigation0-menuicon{display:none}}",
  "#navigation0-menuicon:focus-visible~.navigation0-menu .navigation0-menuiconholder{outline:2px solid #1e3c52;outline-offset:6px}",
  "#page-block-4-item-1-left:focus-visible,#page-block-4-item-1-right:focus-visible{outline:2px solid #1e3c52!important;outline-offset:2px;box-shadow:0 0 0 4px #fff}",
  // Live hides the slider arrows when the page loads at 652px or narrower and
  // the slides advance on their own. Here the slides do not advance under
  // reduced motion, so for those visitors the arrows stay: without them
  // slides 2 and 3 would be out of reach.
  "@media (max-width:652px) and (prefers-reduced-motion:no-preference){#page-block-4-item-1-left,#page-block-4-item-1-right{display:none}}",
  // Kept for reduced motion, the arrows must not sit on the slide's text: at
  // 600px and below the slide stacks its photograph (two-thirds of the
  // slider's width tall) over the text, and the arrows' inline `top:50%` put
  // them on the eyebrow rule and the copy (review round 2, lens 2). They are
  // centred on the photograph instead; a margin percentage is of the width.
  "@media (max-width:600px) and (prefers-reduced-motion:reduce){#page-block-4-item-1-left,#page-block-4-item-1-right{top:0!important;margin-top:calc(33.333% - 16px)!important}}",
  // In the open mobile menu live's script swaps the links to their `-m`
  // classes (weight 400, 20px padding, no margin); give the frozen links the
  // same styles at the stylesheet's own mobile breakpoint.
  // The closed mobile bar's logo link: live's runtime gives it the `-m`
  // classes on load (padding 20px, no margin), which the frozen markup lacks,
  // so the logo sat 10px left and 4px low of live's in a 73px bar for live's
  // 64 (review round 2, lens 2).
  ".navigation0h-m .navigation0ullia{padding:20px;margin:0;display:block}.navigation0h-m .navigation0ulli{display:block;white-space:normal;list-style-type:none}",
  "@media (max-width:800px){.navigation0h-d .navigation0ullia{font-weight:400;padding:20px;margin:0;border:0}.navigation0h-d .navigation0ulli{display:block;white-space:normal}}",
  // Tailwind's preflight (`@layer base`) restyles every element the template's
  // CSS leaves to the browser: border-box sizing, a solid zero border, list
  // margins, link underlines, block images. Live has none of it. The order
  // statement puts this layer after Tailwind's four even though this style
  // lands before app.css in the head (layers rank by first mention), so it
  // outranks preflight, and it reverts each
  // property to the browser's default inside the frozen page only; the
  // template's own CSS is unlayered and still wins over it.
  "@layer properties,theme,base,components,utilities,frozen-ua;@layer frozen-ua{.frozen-root,.frozen-root *,.frozen-root ::before,.frozen-root ::after{all:revert}}",
  // The four eyebrow titles (`.text11`) name live's Typekit family `ysxc`,
  // which is Montserrat SemiBold. Without this face they fell back to the
  // system sans-serif. Same self-hosted file as Montserrat (app.css).
  '@font-face{font-family:ysxc;font-style:normal;font-weight:600;font-display:swap;src:url("/fonts/montserrat-latin.woff2") format("woff2")}',
  "@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}",
  // Map legend plus/minus glyph: the live CSS centers the horizontal bar at
  // 50% of the chip but hardcodes the vertical bar at top:10px (and the active
  // collapse at 17px) — correct only for a 34px chip, so the cross sits
  // off-center under our font metrics. Center both bars relatively; the
  // original .25s transition still animates the plus→minus collapse.
  ".map_icon_plusm:before{top:calc(50% - 7px);height:14px}",
  '.map_icon[data-clicked="1"] .map_icon_plusm:before{top:50%;height:0}',
  // P1-90: two places the page was wider than the screen. Both are faithful to
  // the original site, which overflows the same way.
  // 1. The desktop nav (above 800px) splits its row into equal thirds, and the
  //    right third's four nowrap links need 363px, so the last link runs past
  //    the edge in a band of widths (the Tower's live page, 12-14: up to 14px
  //    from 810 to 990px; matching/LEDGER.md "[patch] headlines").
  //    Let that third keep its content's width; the empty centre third gives
  //    way. The links move left by up to 25px in that band (2px at 1100);
  //    from about 1110px, where a third is wide enough, nothing moves.
  ".navigation0row>.navigation0right{min-width:max-content}",
  // 2. Above 700px `.text2` is 70px, and the third line, "beautiful" (5.94em,
  //    416px), starts about 55% of the way across the screen, so from 701 to
  //    about 930px it ran past the edge (838px at 768). 7.2vw keeps the word
  //    on screen with room for a 15px scrollbar, and is 70px from 973px up, so
  //    wider screens are untouched. Sized for "beautiful": a longer word put in
  //    this Prismic slot would need a smaller factor. Limited to the range where
  //    `.text2` is 70px, so the 40px phone size is never enlarged.
  "@media not all and (max-width:700px){#page-block-5-item-1 .text2{font-size:min(70px,7.2vw)}}",
  // 3. The same 70px `.text2` in the amenities band's left column ("CREATIVE.
  //    / MODERN. / INNOVATIVE"): "INNOVATIVE" (452px at 70px) ran past its
  //    column and under the panel beside it from 701 to 980px, up to 126px at
  //    710, as on live (review round 1, lens 2). The column is about 0.46 of
  //    the screen, so the largest size that fits at every width is 7.12vw;
  //    7vw leaves room for the fixed letter-spacing and is 70px from 1000px.
  "@media not all and (max-width:700px){#page-block-4-item-0-item-0 .text2{font-size:min(70px,7vw)}}",
  // The map's inactive legend chips: live is white on #919fad, 2.70:1, under AA
  // for 14px text. The band set's slate (#52667e, 5.90:1), as the native build
  // had it. The active chip keeps live's #4b4b6e on white. LEDGER "[a11y]".
  '.map_icon:not([data-clicked="1"]){background-color:#52667e}',
].join("");
