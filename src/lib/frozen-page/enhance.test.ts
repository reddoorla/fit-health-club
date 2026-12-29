import { describe, it, expect } from "vitest";
import {
  addPrivacyLink,
  darkenInlineOrange,
  darkenOrangeText,
  TEXT_ORANGE,
  TEXT_ORANGE_ON_SLATE,
  enhanceFrozenHtml,
  FROZEN_ENHANCE_CSS,
  fixMenuButton,
  LOCATIONS_OVERLAY_ID,
  markMainLandmark,
  nameMenuToggle,
  placeStickyOverNav,
  pointAnchorsHome,
  prepareFrozenTemplate,
  wireLocationsOverlay,
  linkFooterLocations,
  nameSectionAnchors,
  useKitSerif,
} from "./enhance";
import { substitute } from "./substitute";
import { readFileSync } from "node:fs";
import { frozenArtifacts } from "./artifacts";
import { NAV_IN_FLOW } from "./nav";
import { frozenSlotsFromDoc, type FrozenDocSlot } from "./from-doc";
import docs from "../../../matching/spec/frozen-docs.json";

type Doc = { slots: FrozenDocSlot[] };

// Rendered as production renders it: substitution, then the repairs. With no
// slot values every text and image is empty; the repairs key on markup only.
const render = (uid: string) =>
  new DOMParser().parseFromString(
    enhanceFrozenHtml(substitute(prepareFrozenTemplate(frozenArtifacts[uid]!.template), new Map())),
    "text/html",
  );

const UIDS = ["home", "the-pointe", "the-tower", "media-studios", "pinnacle"];

describe("the committed templates", () => {
  it("are the five live pages", () => {
    expect(Object.keys(frozenArtifacts).sort()).toEqual([...UIDS].sort());
  });

  // What must not reach a visitor is out of the files themselves
  // (scripts/frozen/clean-template.mjs): a template's raw text is the page's
  // data, so it ships to the browser as it is.
  it.each(UIDS)("%s carries no builder, CDN, Cloudflare or Google Fonts string", (uid) => {
    // Read from disk: a `?raw` stylesheet import is empty under vitest.
    const styleCss = readFileSync(`src/lib/frozen-page/frozen/${uid}.style.css`, "utf8");
    expect(styleCss.length).toBeGreaterThan(1000);
    for (const text of [frozenArtifacts[uid]!.template, styleCss]) {
      expect(text).not.toMatch(/blux/i);
      expect(text).not.toMatch(/cloudfront\.net/);
      expect(text).not.toMatch(/cdn-cgi|data-cfemail|__cf_email__/);
      expect(text).not.toMatch(/fonts\.googleapis\.com|typekit/);
    }
  });
});

describe("enhanceFrozenHtml + css", () => {
  it("ships the reveal + anchor css", () => {
    expect(FROZEN_ENHANCE_CSS).toContain(".rd-fx-wait");
    expect(FROZEN_ENHANCE_CSS).toContain(".rd-fx-run");
    expect(FROZEN_ENHANCE_CSS).toContain("scroll-margin-top");
    expect(FROZEN_ENHANCE_CSS).toContain("html{scroll-behavior:auto}");
  });

  it("puts the frozen page's browser defaults back over Tailwind's preflight", () => {
    expect(FROZEN_ENHANCE_CSS).toContain(
      "@layer properties,theme,base,components,utilities,frozen-ua;",
    );
    expect(FROZEN_ENHANCE_CSS).toContain(
      "html{scrollbar-gutter:auto;scroll-padding-top:0;line-height:normal}",
    );
  });
});

describe.each(UIDS)("the render-time repairs on %s", (uid) => {
  it("links the privacy policy from the footer, in place of live's plain text", () => {
    // The slot live fills with "Privacy Policy" (its key differs page to page).
    const manifest = JSON.parse(readFileSync(`matching/spec/freeze/${uid}.slots.json`, "utf8")) as {
      slots: { key: string; text?: string }[];
    };
    const key = manifest.slots.find((s) => s.text === "Privacy Policy")!.key;
    const template = frozenArtifacts[uid]!.template;
    expect(template).toContain(`<div class="footer0ullia">⟦t:${key}⟧</div>`);
    const prepared = prepareFrozenTemplate(template);
    expect(prepared).toContain(`<a class="footer0ullia rd-privacy" href="/privacy">⟦t:${key}⟧</a>`);
    expect(prepared.match(/href="\/privacy"/g)).toHaveLength(1);
    expect(render(uid).querySelector('footer a[href="/privacy"]')).not.toBeNull();
  });

  it("names the menu toggle", () => {
    expect(render(uid).querySelector("#navigation0-menuicon")?.getAttribute("aria-label")).toBe(
      "Menu",
    );
  });

  it("marks the bands' container as the main landmark", () => {
    const main = render(uid).querySelector("#page-content");
    expect(main?.getAttribute("role")).toBe("main");
    expect(main?.getAttribute("tabindex")).toBe("-1");
  });

  it("puts the mobile menu button where live's served markup does", () => {
    expect(frozenArtifacts[uid]!.template).toContain(
      'class="navigation0-menu" style="right: 85px; top: 50%; margin-top: -10px;"',
    );
    expect(render(uid).querySelector("#navigation0-menu")?.getAttribute("style")).toBe(
      "right: 10px;",
    );
  });
});

describe.each(UIDS)("the sticky-over nav on %s", (uid) => {
  it("loads in the flow after the first band, as live's page does", () => {
    // The freeze caught it fixed, first in the document, after a scroll.
    expect(frozenArtifacts[uid]!.template).toMatch(
      /<nav id="navigation0"[^>]*style="position: fixed; left: 0px; top: 0px; right: 0px;"/,
    );
    const nav = render(uid).querySelector("nav#navigation0")!;
    expect(nav.getAttribute("style")).toBe(NAV_IN_FLOW);
    expect(nav.parentElement?.id).toBe("page-content");
    expect(nav.previousElementSibling?.id).toBe("page-block-0");
    expect(nav.nextElementSibling?.id).toBe("page-block-1");
    expect(render(uid).querySelectorAll("nav")).toHaveLength(1);
  });

  it("lays out the open menu as live's script does: logo, locations, two rules", () => {
    const row = render(uid).querySelector(".navigation0h-d .navigation0row")!;
    const kids = [...row.children];
    expect(kids.map((e) => e.className.split(" ").at(-1) || e.tagName)).toEqual([
      "navigation0center",
      "navigation0left",
      "navigation0right",
      "DIV",
      "DIV",
    ]);
    expect(kids[0]!.querySelector(".camediaload")).not.toBeNull();
    expect(kids[1]!.getAttribute("style")).toBe("margin-top: 80px;");
    expect([...kids[1]!.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/the-pointe",
      "/the-tower",
      "/pinnacle",
      "/media-studios",
    ]);
    for (const rule of kids.slice(3))
      expect(rule.getAttribute("style")).toContain("border-bottom: 1px solid rgb(255, 255, 255)");
  });

  it("sends the menu's section links to home's bands, as live's /#8 do", () => {
    const hrefs = [...render(uid).querySelectorAll("nav#navigation0 a")]
      .map((a) => a.getAttribute("href")!)
      .filter((h) => /^\/#[a-z]/.test(h));
    // Named since MarkUp 12-17 (nameSectionAnchors): band 8 is #memberships.
    expect(hrefs).toEqual(["/#memberships", "/#locations", "/#classes", "/#contact"]);
  });
});

describe("the open menu's CSS", () => {
  it("fixes the open nav over the screen and stops the page scrolling", () => {
    expect(FROZEN_ENHANCE_CSS).toContain(
      "#navigation0:has(#navigation0-menuicon:checked){position:fixed!important;inset:0!important;margin-top:0!important}",
    );
    expect(FROZEN_ENHANCE_CSS).toContain(
      "body:has(#navigation0-menuicon:checked){overflow:hidden}",
    );
  });
});

describe("the repairs leave other markup alone", () => {
  it.each([
    ["markMainLandmark", markMainLandmark],
    ["fixMenuButton", fixMenuButton],
    ["nameMenuToggle", nameMenuToggle],
    ["addPrivacyLink", addPrivacyLink],
    ["wireLocationsOverlay", wireLocationsOverlay],
    ["placeStickyOverNav", placeStickyOverNav],
    ["pointAnchorsHome", pointAnchorsHome],
    ["darkenInlineOrange", darkenInlineOrange],
  ] as const)("%s", (_, repair) => {
    expect(repair("<div>x</div>")).toBe("<div>x</div>");
  });
});

describe("the home page's Join Now overlay", () => {
  const doc = () => render("home");

  it("points every Join Now button at the overlay", () => {
    const joins = [...doc().querySelectorAll<HTMLAnchorElement>("a[data-expand-item-ref]")];
    expect(joins).toHaveLength(6);
    for (const a of joins) expect(a.getAttribute("href")).toBe(`#${LOCATIONS_OVERLAY_ID}`);
  });

  it("wraps the hidden Pick A Location section in a labelled dialog with a close link", () => {
    const overlay = doc().getElementById(LOCATIONS_OVERLAY_ID);
    expect(overlay?.getAttribute("role")).toBe("dialog");
    expect(overlay?.getAttribute("aria-labelledby")).toBe("rd-locations-title");
    expect(overlay?.querySelector("#page-block-14 #rd-locations-title")).not.toBeNull();
    const links = [...(overlay?.querySelectorAll<HTMLAnchorElement>("#page-block-14 a") ?? [])];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/the-pointe",
      "/the-tower",
      "/media-studios",
      "/pinnacle",
    ]);
    expect(overlay?.querySelector(".rd-overlay-close")?.getAttribute("aria-label")).toBe("Close");
  });

  it("opens by :target without JavaScript", () => {
    expect(FROZEN_ENHANCE_CSS).toContain(
      ".rd-overlay:target:not(.rd-js),.rd-overlay.rd-open{display:block}",
    );
  });
});

describe("darkenOrangeText", () => {
  it("changes only live's orange `color` declarations, in place", () => {
    const css =
      ".buttons0,a{color:#fd802c}.buttons4{border:.5px solid #fd802c;color:#fd802c;border-top:0}.x{background-color:#fd802c}";
    expect(darkenOrangeText(css)).toBe(
      `.buttons0,a{color:${TEXT_ORANGE}}.buttons4{border:.5px solid #fd802c;color:${TEXT_ORANGE};border-top:0}.x{background-color:#fd802c}` +
        `.blocks1 .buttons0{color:${TEXT_ORANGE_ON_SLATE}}`,
    );
  });

  it.each(UIDS)("leaves no orange text on %s's stylesheet", (uid) => {
    const css = readFileSync(`src/lib/frozen-page/frozen/${uid}.style.css`, "utf8");
    expect(css).toMatch(/[{;]color:#fd802c[;}]/i);
    expect(darkenOrangeText(css)).not.toMatch(/[{;]color:#fd802c[;}]/i);
  });
});

describe("a location page's section links", () => {
  const hrefs = (html: string) =>
    [
      ...html.matchAll(/href="(\/?#(?:page-block-\d+|locations|memberships|classes|contact))"/g),
    ].map((m) => m[1]!);
  const page = (uid: string, home: boolean) =>
    enhanceFrozenHtml(
      substitute(prepareFrozenTemplate(frozenArtifacts[uid]!.template), new Map()),
      {},
      { home },
    );

  // Live's location pages link `/#8`, `/#10`, `/#2`, `/#12` (home's bands) from
  // the nav, the footer and the "Locations" button; the freeze kept them as
  // same-page links (matching/spec/capture/pages/<uid>/index.html).
  it.each(UIDS.filter((u) => u !== "home"))("%s: every one goes to home's band", (uid) => {
    const all = hrefs(page(uid, false));
    expect(all.length).toBeGreaterThanOrEqual(9);
    expect(all.filter((h) => !h.startsWith("/#"))).toEqual([]);
  });

  it("home keeps its footer's links on its own bands", () => {
    expect(hrefs(page("home", true))).toContain("#contact");
  });
});

describe("editor text is inserted as written", () => {
  // `replace` expands `$&`, `$'` and `$$` in a replacement STRING; the repairs
  // that move markup holding editor text use replacer functions.
  it.each(["Save $$ today", "A$'B", "x$&y", "$1 and $`"])("%s", (text) => {
    const values = new Map([
      ["h.t1", { text }],
      ["s8.t0", { text }],
    ]);
    const plain = enhanceFrozenHtml(
      substitute(prepareFrozenTemplate(frozenArtifacts.home!.template), new Map()),
    );
    const out = enhanceFrozenHtml(
      substitute(prepareFrozenTemplate(frozenArtifacts.home!.template), values),
    );
    expect(out.split(text).length - 1).toBe(2);
    expect(out.length).toBe(plain.length + 2 * text.length);
  });
});

describe("the form's inline orange asterisks", () => {
  it("take the AA shade, as the stylesheet's orange text does", () => {
    const html = render("home").body.innerHTML;
    expect(html).not.toContain("rgb(253, 128, 44)");
    expect(html.split(`style="color: ${TEXT_ORANGE};"`).length - 1).toBe(3);
  });
});

describe("home's bands are named in the URL (MarkUp 12-17)", () => {
  const render = (uid: string, home: boolean) =>
    new DOMParser().parseFromString(
      enhanceFrozenHtml(
        substitute(prepareFrozenTemplate(frozenArtifacts[uid]!.template), new Map()),
        {},
        { home },
      ),
      "text/html",
    );

  it("on home, the menu's Rates & Packages link is #memberships and lands on band 8", () => {
    const doc = render("home", true);
    const hrefs = [...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    for (const name of ["#memberships", "#locations", "#classes", "#contact"]) {
      expect(hrefs).toContain(name);
      const target = doc.getElementById(name.slice(1));
      expect(target?.nextElementSibling?.id, name).toMatch(/^page-block-/);
    }
    expect(hrefs).not.toContain("#page-block-8");
    expect(doc.getElementById("memberships")?.nextElementSibling?.id).toBe("page-block-8");
  });

  it("from a location page the same links go to home's named bands", () => {
    const doc = render("the-tower", false);
    const hrefs = [...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/#memberships");
    expect(hrefs).not.toContain("#page-block-8");
    expect(doc.getElementById("memberships")).toBeNull();
  });

  it("leaves a band with no name alone", () => {
    expect(nameSectionAnchors('<a href="#page-block-3">x</a>', true)).toBe(
      '<a href="#page-block-3">x</a>',
    );
  });
});

describe("the footer links every location (MarkUp 12-17)", () => {
  // The committed template with its document's own words in it, so a re-freeze
  // that changes the footer's markup is seen here.
  it.each(UIDS)("%s links the Pinnacle and Media Studios to their pages", (uid) => {
    const slots = frozenSlotsFromDoc((docs as unknown as Record<string, Doc>)[uid]!.slots);
    const html = enhanceFrozenHtml(
      substitute(
        prepareFrozenTemplate(frozenArtifacts[uid]!.template),
        new Map(slots.map((s) => [s.key, s])),
      ),
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const pairs = [...doc.querySelectorAll(".footer0ulli a")].map((a) => [
      a.textContent?.trim(),
      a.getAttribute("href"),
    ]);
    expect(pairs).toContainEqual(["The Pinnacle", "/pinnacle"]);
    expect(pairs).toContainEqual(["Media Studios", "/media-studios"]);
  });

  it("leaves any other plain name alone", () => {
    const html = '<div class="footer0ullia"><u>Somewhere Else</u></div>';
    expect(linkFooterLocations(html)).toBe(html);
  });
});

describe("useKitSerif", () => {
  it("turns live's lstb serif into the kit's FreightText Pro, and leaves other families alone", () => {
    expect(useKitSerif("p{font-family:lstb,serif}")).toBe(
      'p{font-family:"freight-text-pro",serif}',
    );
    expect(useKitSerif("p{font-family:lstb}")).toBe('p{font-family:"freight-text-pro"}');
    expect(useKitSerif("p{font-family: lstb ,serif}")).toBe(
      'p{font-family:"freight-text-pro" ,serif}',
    );
    const other = "h1{font-family:Montserrat,sans-serif}.x{font-family:lstbx,serif}";
    expect(useKitSerif(other)).toBe(other);
  });

  it.each(UIDS)("leaves no lstb family in %s's committed stylesheet", (uid) => {
    const styleCss = readFileSync(`src/lib/frozen-page/frozen/${uid}.style.css`, "utf8");
    expect(styleCss).toMatch(/font-family:lstb/);
    expect(useKitSerif(styleCss)).not.toMatch(/font-family:\s*lstb\b/);
    expect(useKitSerif(styleCss)).toMatch(/font-family:"freight-text-pro"/);
  });
});
