import { describe, it, expect } from "vitest";
import {
  addPrivacyLink,
  enhanceFrozenHtml,
  FROZEN_ENHANCE_CSS,
  fixMenuButton,
  LOCATIONS_OVERLAY_ID,
  markMainLandmark,
  nameMenuToggle,
  prepareFrozenTemplate,
  wireLocationsOverlay,
} from "./enhance";
import { substitute } from "./substitute";
import { readFileSync } from "node:fs";
import { frozenArtifacts } from "./artifacts";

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
    expect(FROZEN_ENHANCE_CSS).toContain("prefers-reduced-motion");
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

describe("the repairs leave other markup alone", () => {
  it.each([
    ["markMainLandmark", markMainLandmark],
    ["fixMenuButton", fixMenuButton],
    ["nameMenuToggle", nameMenuToggle],
    ["addPrivacyLink", addPrivacyLink],
    ["wireLocationsOverlay", wireLocationsOverlay],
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
    expect(FROZEN_ENHANCE_CSS).toContain(".rd-overlay:target,.rd-overlay.rd-open{display:block}");
  });
});
