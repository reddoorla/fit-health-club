import { describe, it, expect, afterEach } from "vitest";
import { hydrateStrips, isStrip, nextPage, perView } from "./strip";

describe("the photo strip's arithmetic", () => {
  it("tells a row of thumbnails from full-width slides", () => {
    const el = (width: string) => {
      const d = document.createElement("div");
      d.style.width = width;
      return d;
    };
    expect(isStrip([el("20%"), el("20%")])).toBe(true);
    expect(isStrip([el("100%"), el("100%")])).toBe(false);
    expect(isStrip([el(""), el("")])).toBe(false);
  });

  it("counts the thumbnails in a view from the laid-out widths", () => {
    expect(perView(1280, 256)).toBe(5);
    expect(perView(390, 195)).toBe(2);
    expect(perView(500, 166.67)).toBe(3);
    expect(perView(500, 0)).toBe(1);
  });

  it("wraps at both ends", () => {
    expect(nextPage(0, 1, 2)).toBe(1);
    expect(nextPage(1, 1, 2)).toBe(0);
    expect(nextPage(0, -1, 2)).toBe(1);
  });
});

describe("hydrateStrips", () => {
  let cleanup = () => {};
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  const strip = (arrows: boolean) => {
    document.body.innerHTML =
      `<section id="page-block-3"><div class="caslider">` +
      Array.from(
        { length: 7 },
        () => `<div class="cagriditem grid-5-140" style="width: 20%;"></div>`,
      ).join("") +
      `</div>${arrows ? '<button id="page-block-3-left"></button><button id="page-block-3-right"></button>' : ""}</section>`;
    return [...document.querySelectorAll<HTMLElement>(".cagriditem")];
  };

  it("moves every thumbnail by a view on the right arrow, and back on the left", () => {
    const items = strip(true);
    cleanup = hydrateStrips();
    document.getElementById("page-block-3-right")!.click();
    // jsdom lays out nothing, so a view holds one thumbnail here.
    for (const el of items) expect(el.style.transform).toBe("translateX(-100%)");
    document.getElementById("page-block-3-left")!.click();
    for (const el of items) expect(el.style.transform).toBe("translateX(0%)");
  });

  it("leaves a strip with no arrows as the freeze left it", () => {
    const items = strip(false);
    cleanup = hydrateStrips();
    for (const el of items) expect(el.style.transform).toBe("");
  });
});
